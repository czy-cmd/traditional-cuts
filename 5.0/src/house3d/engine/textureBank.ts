/* ==========================================================================
   纹理加载银行（TextureBank）
   --------------------------------------------------------------------------
   - 基础阶段（BASE_TEXTURE_FILES）：底座 + 正房/东厢/回廊/月洞门等主体建筑所需贴图，
     进入「我的房子」后最先解码，解码完成即可渲染基础场景。
   - 细节阶段（DETAIL_TEXTURE_FILES）：室内陈设、锦鲤、竹树、字画等，进入后后台解码。
   - 真·多线程：用 Blob Web Worker 池并行把内联 WebP 解码成 ImageBitmap（file:// 与
     子路径部署均可用）；任何一步失败自动回退主线程 Image 解码，不阻塞、不报错。
   - 同一张贴图只解码一次，多个 THREE.Texture 包装（不同 repeat/wrap）共享同一份图像。
   ========================================================================== */
import * as THREE from 'three';
import { TEXTURE_DATA } from './textures';

/** 基础场景（底图 + 主体建筑 + 基础灯光 + 窗位）用到的贴图 */
export const BASE_TEXTURE_FILES: string[] = [
  'bluestone_albedo', 'bluestone_normal', 'bluestone_roughness', 'bluestone_puddle',
  'brick_albedo', 'brick_normal', 'brick_roughness',
  'plaster_albedo', 'plaster_normal', 'plaster_roughness',
  'ricepaper_albedo',
  'rooftile_albedo', 'rooftile_normal', 'rooftile_roughness',
  'wood_ext_albedo', 'wood_ext_normal', 'wood_ext_roughness',
  'wood_int_albedo', 'wood_int_normal', 'wood_int_roughness',
  'floor_int_albedo', 'floor_int_normal', 'floor_int_roughness',
  'rock_albedo', 'rock_normal', 'rock_roughness',
];

const BASE_SET = new Set(BASE_TEXTURE_FILES);
export const DETAIL_TEXTURE_FILES: string[] = Object.keys(TEXTURE_DATA).filter((n) => !BASE_SET.has(n));

export type WorkerMode = 'worker' | 'main';

export interface TextureBankHooks {
  onBaseProgress?: (done: number, total: number) => void;
  onDetailProgress?: (done: number, total: number) => void;
  /** 调试/测试：禁用 Worker，强制走主线程回退路径 */
  disableWorkers?: boolean;
  onWorkerMode?: (mode: WorkerMode) => void;
}

type Status = 'idle' | 'loading' | 'done' | 'failed';

interface Inflight {
  name: string;
  worker: Worker | null;
  timer: number;
}

interface Waiter {
  files: string[];
  resolve: () => void;
}

/** 在 Worker 中执行的解码代码：base64 -> Blob -> ImageBitmap（带 flipY，与主线程 Image 路径方向一致） */
const WORKER_SRC = [
  'self.onmessage = async function (e) {',
  '  var d = e.data;',
  '  try {',
  "    var bin = atob(d.b64);",
  '    var n = bin.length;',
  '    var bytes = new Uint8Array(n);',
  '    for (var i = 0; i < n; i++) bytes[i] = bin.charCodeAt(i);',
  "    var blob = new Blob([bytes], { type: d.mime || 'image/webp' });",
  "    var bmp = await createImageBitmap(blob, { imageOrientation: 'flipY', premultiplyAlpha: 'none' });",
  '    self.postMessage({ id: d.id, ok: true, bitmap: bmp }, [bmp]);',
  '  } catch (err) {',
  '    self.postMessage({ id: d.id, ok: false, error: String((err && err.message) || err) });',
  '  }',
  '};',
].join('\n');

function mimeFromDataUrl(url: string): string {
  const m = /^data:([^;,]+)/.exec(url);
  return m ? m[1] : 'image/webp';
}

function b64FromDataUrl(url: string): string {
  const i = url.indexOf(',');
  return i >= 0 ? url.slice(i + 1) : '';
}

export class TextureBank {
  private maxAnisotropy: number;
  private hooks: TextureBankHooks;
  private wrappers = new Map<string, THREE.Texture[]>();
  private images = new Map<string, ImageBitmap | HTMLImageElement>();
  private bitmapNames = new Set<string>();
  private status = new Map<string, Status>();
  private waiters: Waiter[] = [];
  private destroyed = false;

  private base = { done: 0, total: 0, started: false };
  private detail = { done: 0, total: 0, started: false };

  private workers: Worker[] = [];
  private idleWorkers: Worker[] = [];
  private queue: string[] = [];
  private inflight = new Map<number, Inflight>();
  private nextId = 1;
  private workerUrl = '';
  private poolTried = false;
  private poolOk = false;
  workerMode: WorkerMode | 'pending' = 'pending';

  constructor(maxAnisotropy = 8, hooks: TextureBankHooks = {}) {
    this.maxAnisotropy = maxAnisotropy;
    this.hooks = hooks || {};
  }

  /* ------------------------------ 纹理包装 ------------------------------ */
  /** 取一个 THREE.Texture（可多次调用，同一文件共享解码结果；图像到位后自动填充） */
  texture(file: string, srgb: boolean, repeatX = 1, repeatY = 1, wrapV: THREE.Wrapping = THREE.RepeatWrapping): THREE.Texture {
    const name = file.replace(/\.(png|webp)$/i, '');
    const tex = new THREE.Texture();
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = wrapV;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = Math.min(this.maxAnisotropy, 8);
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = true;
    tex.flipY = true;
    const list = this.wrappers.get(name);
    if (list) list.push(tex);
    else this.wrappers.set(name, [tex]);
    const img = this.images.get(name);
    if (img) {
      this.applyImage(tex, name, img);
    } else if (!TEXTURE_DATA[name]) {
      console.warn('[PaperBloomHouse3D] 缺少贴图：' + name);
    }
    return tex;
  }

  private applyImage(tex: THREE.Texture, name: string, img: ImageBitmap | HTMLImageElement) {
    tex.image = img;
    // ImageBitmap 已按 flipY 解码（WebGL 对 ImageBitmap 忽略 UNPACK_FLIP_Y），主线程 Image 则走默认 flipY
    tex.flipY = !this.bitmapNames.has(name);
    tex.needsUpdate = true;
  }

  /* ------------------------------ 启动解码 ------------------------------ */
  startBase() {
    if (this.base.started || this.destroyed) return;
    this.base.started = true;
    this.base.total = BASE_TEXTURE_FILES.length;
    this.enqueue(BASE_TEXTURE_FILES);
  }

  startDetails() {
    if (this.detail.started || this.destroyed) return;
    this.detail.started = true;
    this.detail.total = DETAIL_TEXTURE_FILES.length;
    this.enqueue(DETAIL_TEXTURE_FILES);
  }

  private enqueue(files: string[]) {
    const useWorker = this.ensurePool();
    for (const name of files) {
      if (!TEXTURE_DATA[name]) {
        console.warn('[PaperBloomHouse3D] 缺少贴图：' + name);
        this.settle(name, null, 'failed');
        continue;
      }
      const st = this.status.get(name);
      if (st === 'loading' || st === 'done' || st === 'failed') continue;
      this.status.set(name, 'loading');
      if (useWorker) this.queue.push(name);
      else this.fallbackMain(name);
    }
    if (useWorker) this.dispatch();
  }

  private ensurePool(): boolean {
    if (this.poolTried) return this.poolOk;
    this.poolTried = true;
    const disabled = !!this.hooks.disableWorkers;
    const supported =
      typeof Worker !== 'undefined' &&
      typeof Blob !== 'undefined' &&
      typeof URL !== 'undefined' &&
      typeof URL.createObjectURL === 'function' &&
      typeof atob === 'function' &&
      typeof createImageBitmap !== 'undefined';
    if (disabled || !supported) {
      this.poolOk = false;
      this.setWorkerMode('main');
      return false;
    }
    try {
      const count = Math.max(1, Math.min(3, ((typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 4) - 1));
      this.workerUrl = URL.createObjectURL(new Blob([WORKER_SRC], { type: 'text/javascript' }));
      for (let i = 0; i < count; i++) {
        const w = new Worker(this.workerUrl);
        w.onmessage = (ev: MessageEvent) => this.onWorkerMessage(w, ev);
        w.onerror = () => this.onWorkerError(w);
        this.workers.push(w);
        this.idleWorkers.push(w);
      }
      this.poolOk = true;
      this.setWorkerMode('worker');
      return true;
    } catch (err) {
      console.warn('[PaperBloomHouse3D] Worker 池创建失败，回退主线程解码：', (err as Error)?.message || err);
      this.destroyPool();
      this.poolOk = false;
      this.setWorkerMode('main');
      return false;
    }
  }

  private setWorkerMode(mode: WorkerMode) {
    if (this.workerMode === mode) return;
    this.workerMode = mode;
    try {
      this.hooks.onWorkerMode?.(mode);
    } catch {
      /* ignore */
    }
  }

  private dispatch() {
    if (this.destroyed || !this.poolOk) return;
    while (this.queue.length && this.idleWorkers.length) {
      const worker = this.idleWorkers.pop() as Worker;
      const name = this.queue.shift() as string;
      const id = this.nextId++;
      const dataUrl = TEXTURE_DATA[name];
      const timer = window.setTimeout(() => {
        const task = this.inflight.get(id);
        if (!task) return;
        this.inflight.delete(id);
        this.fallbackMain(task.name);
        this.releaseWorker(task.worker);
        this.dispatch();
      }, 7000);
      this.inflight.set(id, { name, worker, timer });
      try {
        worker.postMessage({ id, b64: b64FromDataUrl(dataUrl), mime: mimeFromDataUrl(dataUrl) });
      } catch (err) {
        window.clearTimeout(timer);
        this.inflight.delete(id);
        this.fallbackMain(name);
        this.releaseWorker(worker);
      }
    }
  }

  private releaseWorker(worker: Worker | null) {
    if (!worker) return;
    if (this.workers.includes(worker) && !this.idleWorkers.includes(worker)) this.idleWorkers.push(worker);
  }

  private onWorkerMessage(worker: Worker, ev: MessageEvent) {
    const msg = ev.data || {};
    const task = this.inflight.get(msg.id);
    if (!task) return;
    this.inflight.delete(msg.id);
    window.clearTimeout(task.timer);
    if (msg.ok && msg.bitmap) {
      this.settle(task.name, msg.bitmap, 'bitmap');
    } else {
      this.fallbackMain(task.name);
    }
    this.releaseWorker(worker);
    this.dispatch();
  }

  private onWorkerError(worker: Worker) {
    const idx = this.workers.indexOf(worker);
    if (idx >= 0) this.workers.splice(idx, 1);
    const idleIdx = this.idleWorkers.indexOf(worker);
    if (idleIdx >= 0) this.idleWorkers.splice(idleIdx, 1);
    for (const [id, task] of Array.from(this.inflight.entries())) {
      if (task.worker === worker) {
        this.inflight.delete(id);
        window.clearTimeout(task.timer);
        this.fallbackMain(task.name);
      }
    }
    try {
      worker.terminate();
    } catch {
      /* ignore */
    }
    if (!this.workers.length) {
      // Worker 全部失效：剩余队列全部回退主线程
      this.poolOk = false;
      this.setWorkerMode('main');
      const rest = this.queue.splice(0);
      for (const name of rest) this.fallbackMain(name);
    } else {
      this.dispatch();
    }
  }

  /** 主线程回退：用 Image 解码 data URL（v1 同款路径，稳定兜底） */
  private fallbackMain(name: string) {
    if (this.destroyed) return;
    const url = TEXTURE_DATA[name];
    if (!url || typeof Image === 'undefined') {
      this.settle(name, null, 'failed');
      return;
    }
    try {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => this.settle(name, img, 'image');
      img.onerror = () => {
        console.warn('[PaperBloomHouse3D] 贴图解码失败：' + name);
        this.settle(name, null, 'failed');
      };
      img.src = url;
    } catch {
      this.settle(name, null, 'failed');
    }
  }

  private settle(name: string, payload: ImageBitmap | HTMLImageElement | null, kind: 'bitmap' | 'image' | 'failed') {
    if (this.destroyed) {
      if (kind === 'bitmap' && payload) {
        try {
          (payload as ImageBitmap).close?.();
        } catch {
          /* ignore */
        }
      }
      return;
    }
    const prev = this.status.get(name);
    if (prev === 'done' || prev === 'failed') return;
    if (kind === 'failed' || !payload) {
      this.status.set(name, 'failed');
    } else {
      this.images.set(name, payload);
      if (kind === 'bitmap') this.bitmapNames.add(name);
      this.status.set(name, 'done');
      const list = this.wrappers.get(name);
      if (list) for (const tex of list) this.applyImage(tex, name, payload);
    }
    // 进度
    if (BASE_SET.has(name) && this.base.started) {
      this.base.done++;
      try {
        this.hooks.onBaseProgress?.(this.base.done, this.base.total);
      } catch {
        /* ignore */
      }
    } else if (this.detail.started) {
      this.detail.done++;
      try {
        this.hooks.onDetailProgress?.(this.detail.done, this.detail.total);
      } catch {
        /* ignore */
      }
    }
    // 等待者
    if (this.waiters.length) {
      const remaining: Waiter[] = [];
      for (const w of this.waiters) {
        if (w.files.every((f) => this.isSettled(f))) w.resolve();
        else remaining.push(w);
      }
      this.waiters = remaining;
    }
  }

  isSettled(name: string): boolean {
    const st = this.status.get(name);
    return st === 'done' || st === 'failed';
  }

  /** 等待一组贴图全部解码完成（成功或失败都算完成，绝不 reject） */
  whenSettled(files: string[]): Promise<void> {
    if (!files.length) return Promise.resolve();
    if (files.every((f) => this.isSettled(f))) return Promise.resolve();
    return new Promise<void>((resolve) => {
      this.waiters.push({ files: files.slice(), resolve });
    });
  }

  whenBaseSettled(): Promise<void> {
    return this.whenSettled(BASE_TEXTURE_FILES);
  }

  whenDetailsSettled(): Promise<void> {
    return this.whenSettled(DETAIL_TEXTURE_FILES);
  }

  getBaseProgress(): { done: number; total: number } {
    return { done: this.base.done, total: this.base.total };
  }

  getDetailProgress(): { done: number; total: number } {
    return { done: this.detail.done, total: this.detail.total };
  }

  private destroyPool() {
    for (const w of this.workers) {
      try {
        w.terminate();
      } catch {
        /* ignore */
      }
    }
    this.workers = [];
    this.idleWorkers = [];
    for (const task of this.inflight.values()) window.clearTimeout(task.timer);
    this.inflight.clear();
    if (this.workerUrl) {
      try {
        URL.revokeObjectURL(this.workerUrl);
      } catch {
        /* ignore */
      }
      this.workerUrl = '';
    }
  }

  dispose() {
    this.destroyed = true;
    this.destroyPool();
    this.queue.length = 0;
    for (const img of this.images.values()) {
      const bmp = img as ImageBitmap;
      if (bmp && typeof bmp.close === 'function') {
        try {
          bmp.close();
        } catch {
          /* ignore */
        }
      }
    }
    this.images.clear();
    this.bitmapNames.clear();
    this.wrappers.clear();
    // 唤醒所有等待者，避免销毁时 Promise 悬挂
    const waiters = this.waiters.splice(0);
    for (const w of waiters) w.resolve();
  }
}
