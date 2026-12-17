/* ==========================================================================
   纸上生花 · 雨夜四合院 3D 引擎
   --------------------------------------------------------------------------
   基于原「江南雨夜四合院微缩景观」工程改造，封装为可嵌入单文件 HTML 的离线引擎：
   - 全部纹理为内联 WebP data URL（见 textures.ts / build-house3d.mjs），零网络请求
   - 对外只暴露 window.PaperBloomHouse3D
   - 提供 9 个窗位挂载点、3D 贴花、空位/选中光晕、跟随相机投影的 DOM 窗位标记
   - 支持视角预设、自动旋转、减少动效、容器尺寸自适应、销毁与 WebGL 降级
   ========================================================================== */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

import { createMaterialLibrary } from './materials';
import { buildDioramaBase } from './base';
import { buildCourtyardArchitecture } from './architecture';
import { buildInteriors } from './interior';
import { buildPondAndKoi } from './water';
import { buildCourtyardLandscape } from './landscape';
import { buildAtmosphere } from './atmosphere';
import { buildLighting } from './lighting';
import {
  MOUNT_POINTS,
  MOUNT_POINT_MAP,
  DEFAULT_MOUNT_IDS,
  DEFAULT_VIEW,
  VIEW_PRESETS,
  VIEW_PRESET_MAP,
  type MountPointDef,
  type ViewPreset,
} from './mountPoints';
import {
  WindowMountSystem,
  type House3DSlot,
  type House3DFlower,
  type FlowerSource,
} from './windowMounts';
import { textureCount } from './textures';

export type { House3DSlot, House3DFlower, FlowerSource, MountPointDef, ViewPreset };
export { MOUNT_POINTS, MOUNT_POINT_MAP, DEFAULT_MOUNT_IDS, DEFAULT_VIEW, VIEW_PRESETS };

export interface House3DMountOptions {
  /** 当前窗位（来自 core 的 state.houseSlots）；缺省用默认 6 个空位 */
  slots?: House3DSlot[];
  /** 拥有窗花 { id, name, image }[] 或 Record<id, flower> */
  flowers?: FlowerSource;
  /** 当前选中的窗位 mountId */
  selectedMountId?: string | null;
  /** 初始视角预设 key（默认 'house'） */
  view?: string;
  /** 自动旋转（默认 false；reducedMotion 时强制关闭） */
  autoRotate?: boolean;
  /** 减少动效（默认跟随系统 prefers-reduced-motion） */
  reducedMotion?: boolean;
  /** 设备像素比上限（默认 ≤1.75，小屏 ≤1.5） */
  pixelRatio?: number;
  /** 窗位点击（DOM 标记或 3D 窗位/贴花）→ house.js 决定打开选花面板或操作菜单 */
  onSlotSelect?: (mountId: string, slot: House3DSlot | null) => void;
  /** 点击 3D 场景空白处（未命中窗位）→ house.js 可用来取消选中 */
  onBackgroundClick?: () => void;
  /** 贴图加载进度 0..1 */
  onProgress?: (ratio: number) => void;
  /** 场景与纹理就绪、首帧已渲染 */
  onReady?: () => void;
  /** 错误（WebGL 不可用、上下文丢失、构建失败等） */
  onError?: (error: Error & { code?: string }) => void;
  /** 视角预设变化；用户拖动/缩放后回传 null */
  onViewChange?: (view: string | null) => void;
}

export interface House3DHandle {
  readonly ok: true;
  readonly version: string;
  readonly canvas: HTMLCanvasElement;
  readonly container: HTMLElement;
  isReady(): boolean;
  setSlots(slots: House3DSlot[], flowers?: FlowerSource): void;
  setFlowers(flowers: FlowerSource): void;
  setSelected(mountId: string | null): void;
  getSelected(): string | null;
  setView(view: string, opts?: { immediate?: boolean; duration?: number }): boolean;
  getView(): string | null;
  getViews(): ViewPreset[];
  setAutoRotate(on: boolean): void;
  getAutoRotate(): boolean;
  /** 当前是否真的在自动旋转（设置开启且未减少动效） */
  isAutoRotating(): boolean;
  setReducedMotion(reduced: boolean): void;
  getMountPoints(): MountPointDef[];
  getMarkerScreenPositions(): Array<{ mountId: string; x: number; y: number; visible: boolean; filled: boolean; selected: boolean }>;
  projectMount(mountId: string): { x: number; y: number; visible: boolean } | null;
  /** 调试/测试用：直接设置相机（会清空当前预设） */
  setCamera(pos: [number, number, number], target: [number, number, number]): void;
  getCamera(): { pos: [number, number, number]; target: [number, number, number] };
  /** 调试/测试用：从当前相机向各窗位发射射线，返回首个遮挡物名称（null 表示无遮挡） */
  debugOcclusion(): Array<{ mountId: string; x: number; y: number; visible: boolean; blockedBy: string | null; hits: Array<{ name: string; dist: number; targetDist: number }> }>;
  resize(): void;
  destroy(): void;
}

const VERSION = '1.0.0';
const prefersReduced = () =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;

function makeDefaultSlots(): House3DSlot[] {
  return DEFAULT_MOUNT_IDS.map((mountId, i) => ({
    id: 's' + (i + 1),
    mountId,
    label: MOUNT_POINT_MAP[mountId]?.label || mountId,
    flowerId: null,
  }));
}

function makeError(message: string, code: string): Error & { code: string } {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
}

/** 轻量 WebGL 能力探测（尽量不占用/污染上下文） */
export function isSupported(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  if (typeof window.WebGLRenderingContext === 'undefined' && typeof (window as unknown as { WebGL2RenderingContext?: unknown }).WebGL2RenderingContext === 'undefined') {
    return false;
  }
  try {
    const c = document.createElement('canvas');
    const gl = (c.getContext('webgl2') || c.getContext('webgl') || c.getContext('experimental-webgl')) as WebGLRenderingContext | null;
    if (!gl) return false;
    try {
      (gl.getExtension('WEBGL_lose_context') as { loseContext?: () => void } | null)?.loseContext?.();
    } catch {
      /* ignore */
    }
    return true;
  } catch {
    return false;
  }
}

export function mount(container: HTMLElement, options: House3DMountOptions = {}): House3DHandle | null {
  const opts = options || {};
  const reportError = (err: Error & { code?: string }) => {
    try {
      opts.onError?.(err);
    } catch {
      /* ignore */
    }
  };

  if (!container || typeof container.appendChild !== 'function') {
    reportError(makeError('PaperBloomHouse3D.mount: 无效的容器', 'bad-container'));
    return null;
  }

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', alpha: false });
  } catch (err) {
    reportError(makeError('WebGL 不可用：' + ((err as Error)?.message || err), 'webgl-unavailable'));
    return null;
  }

  // -------------------------------------------------------------------------
  // 容器与尺寸
  // -------------------------------------------------------------------------
  const containerStyle = window.getComputedStyle(container);
  if (containerStyle.position === 'static') container.style.position = 'relative';
  const canvas = renderer.domElement;
  canvas.className = 'house-canvas';
  canvas.setAttribute('aria-label', '江南雨夜四合院 3D 场景');
  canvas.setAttribute('role', 'img');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;outline:none;touch-action:none;';
  container.appendChild(canvas);

  const getSize = () => {
    const rect = container.getBoundingClientRect();
    let w = Math.round(rect.width || container.clientWidth || 0);
    let h = Math.round(rect.height || container.clientHeight || 0);
    if (w < 2 || h < 2) {
      w = window.innerWidth || 2;
      h = window.innerHeight || 2;
    }
    return { w: Math.max(2, w), h: Math.max(2, h) };
  };

  const size = getSize();
  const dpr = window.devicePixelRatio || 1;
  const pixelRatio = Math.max(0.75, Math.min(2, opts.pixelRatio ?? Math.min(dpr, size.w < 700 ? 1.5 : 1.75)));

  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(size.w, size.h, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.14;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x090f18, 1);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#090f18');

  const camera = new THREE.PerspectiveCamera(28, size.w / size.h, 0.2, 220);
  // 窄屏（竖屏手机/平板）时保持与桌面一致的"水平视野"，避免只看到院子中间一条；
  // 同时把垂直 FOV 限制在 88° 以内，防止过度畸变。
  const BASE_FOV = 28;
  const BASE_ASPECT = 1.6;
  const BASE_TAN_H = Math.tan(THREE.MathUtils.degToRad(BASE_FOV / 2)) * BASE_ASPECT;
  const fovForAspect = (aspect: number) => {
    const a = Math.max(0.32, aspect || 1);
    if (a >= BASE_ASPECT) return BASE_FOV;
    return Math.min(88, THREE.MathUtils.radToDeg(2 * Math.atan(BASE_TAN_H / a)));
  };
  camera.fov = fovForAspect(size.w / size.h);
  camera.updateProjectionMatrix();
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.maxPolarAngle = Math.PI * 0.482;
  controls.minPolarAngle = 0.14;
  controls.minDistance = 3.4;
  controls.maxDistance = 46;
  controls.enablePan = false;
  controls.autoRotate = false;
  controls.autoRotateSpeed = 0.55;
  controls.zoomSpeed = 0.8;
  controls.rotateSpeed = 0.72;

  let currentView: string | null = null;
  let selectedMountId: string | null = null;
  let autoRotate = !!opts.autoRotate;
  let reducedMotion = opts.reducedMotion ?? prefersReduced();
  let destroyed = false;
  let ready = false;
  let framesRendered = 0;
  let camAnim: {
    startPos: THREE.Vector3;
    endPos: THREE.Vector3;
    startTarget: THREE.Vector3;
    endTarget: THREE.Vector3;
    progress: number;
    duration: number;
    view: string;
  } | null = null;
  let currentSlots: House3DSlot[] = [];
  const slotByMount = new Map<string, House3DSlot>();
  let raf = 0;
  let resizeObserver: ResizeObserver | null = null;
  let windows: WindowMountSystem | null = null;
  let composer: EffectComposer | null = null;
  let bloomPass: UnrealBloomPass | null = null;
  let water: ReturnType<typeof buildPondAndKoi> | null = null;
  let atmosphere: ReturnType<typeof buildAtmosphere> | null = null;
  let lighting: ReturnType<typeof buildLighting> | null = null;
  let mats: ReturnType<typeof createMaterialLibrary> | null = null;
  let hiddenDuringReflection: THREE.Object3D[] = [];
  let visibilityHandler: (() => void) | null = null;
  let contextLostHandler: ((ev: Event) => void) | null = null;
  let onResizeHandler: (() => void) | null = null;

  const applyAutoRotate = () => {
    controls.autoRotate = autoRotate && !reducedMotion;
  };

  const setInitialView = () => {
    const requested = typeof opts.view === 'string' && VIEW_PRESET_MAP[opts.view] ? opts.view : DEFAULT_VIEW;
    const preset = VIEW_PRESET_MAP[requested] || VIEW_PRESET_MAP[DEFAULT_VIEW];
    camera.position.set(...preset.pos);
    controls.target.set(...preset.target);
    controls.update();
    currentView = preset.key;
  };
  setInitialView();

  const emitSlotSelect = (mountId: string, slot: House3DSlot | null) => {
    const s = slot || slotByMount.get(mountId) || null;
    try {
      opts.onSlotSelect?.(mountId, s);
    } catch (err) {
      console.error('[PaperBloomHouse3D] onSlotSelect 回调出错：', err);
    }
  };

  // -------------------------------------------------------------------------
  // 场景构建
  // -------------------------------------------------------------------------
  try {
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    mats = createMaterialLibrary(maxAniso, (done, total) => {
      try {
        opts.onProgress?.(total > 0 ? Math.min(0.92, done / total) : 0.5);
      } catch {
        /* ignore */
      }
    });

    const dioramaRoot = new THREE.Group();
    dioramaRoot.name = 'JiangnanCourtyardDiorama';
    scene.add(dioramaRoot);

    const baseGroup = buildDioramaBase(mats);
    dioramaRoot.add(baseGroup);
    const arch = buildCourtyardArchitecture(mats);
    dioramaRoot.add(arch.group);
    const interiors = buildInteriors(mats);
    dioramaRoot.add(interiors.group);
    water = buildPondAndKoi(mats);
    dioramaRoot.add(water.group);
    const landscape = buildCourtyardLandscape(mats);
    dioramaRoot.add(landscape);
    atmosphere = buildAtmosphere(mats, arch.lanternHooks, arch.eavesDripLines);
    scene.add(atmosphere.group);
    lighting = buildLighting(renderer, scene, mats, interiors.lights, atmosphere.lanternLights, size.w < 700 ? 1024 : 2048);
    scene.add(lighting.group);

    hiddenDuringReflection = [water.waterMesh];
    const floorObj = baseGroup.getObjectByName('CourtyardBluestoneFloor');
    if (floorObj) hiddenDuringReflection.push(floorObj);

    composer = new EffectComposer(renderer);
    composer.setPixelRatio(pixelRatio);
    composer.setSize(size.w, size.h);
    composer.addPass(new RenderPass(scene, camera));
    bloomPass = new UnrealBloomPass(new THREE.Vector2(size.w, size.h), 0.26, 0.58, 0.86);
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());

    // 窗位：3D 贴花 + 空位/选中光晕 + DOM 标记
    windows = new WindowMountSystem(scene, container, { onSlotClick: emitSlotSelect }, maxAniso);
    windows.setCamera(camera);
    windows.setSize(size.w, size.h);
    windows.setReducedMotion(reducedMotion);
    applySlots(opts.slots, opts.flowers, opts.selectedMountId);
  } catch (err) {
    console.error('[PaperBloomHouse3D] 场景构建失败：', err);
    reportError(makeError('3D 场景构建失败：' + ((err as Error)?.message || err), 'build-failed'));
    try {
      cleanup();
    } catch {
      /* ignore */
    }
    return null;
  }

  // -------------------------------------------------------------------------
  // 窗位状态
  // -------------------------------------------------------------------------
  function applySlots(slots: House3DSlot[] | undefined, flowers?: FlowerSource, selected?: string | null) {
    const list = Array.isArray(slots) && slots.length
      ? slots.filter((s) => s && s.mountId && MOUNT_POINT_MAP[s.mountId]).map((s) => ({ ...s }))
      : slots === undefined || slots === null
        ? makeDefaultSlots()
        : [];
    currentSlots = list;
    slotByMount.clear();
    for (const s of list) slotByMount.set(s.mountId, s);
    if (selected !== undefined) selectedMountId = selected && slotByMount.has(selected) ? selected : null;
    if (selectedMountId && !slotByMount.has(selectedMountId)) selectedMountId = null;
    if (windows) {
      windows.setSlots(list, flowers);
      windows.setSelected(selectedMountId);
    }
  }

  // -------------------------------------------------------------------------
  // 相机预设
  // -------------------------------------------------------------------------
  function setView(view: string, viewOpts: { immediate?: boolean; duration?: number } = {}): boolean {
    const preset = VIEW_PRESET_MAP[view];
    if (!preset) return false;
    const immediate = !!viewOpts.immediate || reducedMotion;
    if (immediate) {
      camAnim = null;
      camera.position.set(...preset.pos);
      controls.target.set(...preset.target);
      controls.update();
      currentView = preset.key;
      try {
        opts.onViewChange?.(currentView);
      } catch {
        /* ignore */
      }
      return true;
    }
    camAnim = {
      startPos: camera.position.clone(),
      endPos: new THREE.Vector3(...preset.pos),
      startTarget: controls.target.clone(),
      endTarget: new THREE.Vector3(...preset.target),
      progress: 0,
      duration: Math.max(0.15, viewOpts.duration ?? 1.05),
      view: preset.key,
    };
    currentView = preset.key;
    try {
      opts.onViewChange?.(currentView);
    } catch {
      /* ignore */
    }
    return true;
  }

  const onControlsStart = () => {
    camAnim = null;
    if (currentView) {
      currentView = null;
      try {
        opts.onViewChange?.(null);
      } catch {
        /* ignore */
      }
    }
  };
  controls.addEventListener('start', onControlsStart as () => void);

  // -------------------------------------------------------------------------
  // 点击 3D 窗位 / 贴花（非拖拽的轻点）
  // -------------------------------------------------------------------------
  let pointerDown: { x: number; y: number; t: number; id: number } | null = null;
  const onPointerDown = (ev: PointerEvent) => {
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    pointerDown = { x: ev.clientX, y: ev.clientY, t: performance.now(), id: ev.pointerId };
  };
  const onPointerUp = (ev: PointerEvent) => {
    const d = pointerDown;
    pointerDown = null;
    if (!d || d.id !== ev.pointerId) return;
    if (Math.hypot(ev.clientX - d.x, ev.clientY - d.y) > 7) return;
    if (performance.now() - d.t > 650) return;
    if (!windows || !ready) return;
    try {
      const rect = canvas.getBoundingClientRect();
      const hit = windows.pickAt(ev.clientX, ev.clientY, camera, rect);
      if (hit) emitSlotSelect(hit, slotByMount.get(hit) || null);
      else {
        try {
          opts.onBackgroundClick?.();
        } catch {
          /* ignore */
        }
      }
    } catch {
      /* ignore */
    }
  };
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', () => { pointerDown = null; });

  // 阻止触屏双击缩放 / 右键菜单干扰
  const onContextMenu = (ev: Event) => ev.preventDefault();
  canvas.addEventListener('contextmenu', onContextMenu);

  // -------------------------------------------------------------------------
  // 尺寸自适应
  // -------------------------------------------------------------------------
  function resize() {
    if (destroyed) return;
    const { w, h } = getSize();
    camera.aspect = w / h;
    camera.fov = fovForAspect(camera.aspect);
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    if (composer) composer.setSize(w, h);
    if (bloomPass) bloomPass.resolution.set(w, h);
    windows?.setSize(w, h);
  }
  onResizeHandler = () => resize();
  window.addEventListener('resize', onResizeHandler);
  window.addEventListener('orientationchange', onResizeHandler);
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => resize());
    resizeObserver.observe(container);
  }

  // -------------------------------------------------------------------------
  // 渲染循环
  // -------------------------------------------------------------------------
  let lastNow = performance.now();
  let simElapsed = 0;
  let frameCount = 0;

  const loop = (now: number) => {
    if (destroyed) return;
    raf = requestAnimationFrame(loop);
    const rawDt = Math.max(0, (now - lastNow) / 1000);
    const realDt = Math.min(0.06, rawDt);
    // 相机预设缓动使用真实时间（上限 0.5s），低帧率设备也能在约 1 秒内完成过渡
    const animDt = Math.min(0.5, rawDt);
    lastNow = now;
    if (document.hidden) return;
    const simDt = realDt * (reducedMotion ? 0.35 : 1);
    simElapsed += simDt;

    if (mats) mats.uniforms.uTime.value = simElapsed;

    // 相机预设缓动
    if (camAnim) {
      camAnim.progress = Math.min(1, camAnim.progress + animDt / camAnim.duration);
      const t = 1 - Math.pow(1 - camAnim.progress, 3);
      camera.position.lerpVectors(camAnim.startPos, camAnim.endPos, t);
      controls.target.lerpVectors(camAnim.startTarget, camAnim.endTarget, t);
      if (camAnim.progress >= 1) {
        camAnim = null;
        controls.update(0);
      }
    }

    controls.update(realDt);
    if (water) water.update(simElapsed);
    if (atmosphere) atmosphere.update(simElapsed, simDt);
    if (lighting) lighting.update(simElapsed);

    // 平面反射每 2 帧更新一次（兼顾清晰与性能）
    if (water && frameCount % 2 === 0) {
      water.updateReflection(renderer, scene, camera, hiddenDuringReflection);
    }
    frameCount++;

    if (composer) composer.render();
    else renderer.render(scene, camera);

    if (windows) windows.update(simElapsed);

    if (!ready) {
      framesRendered++;
      if (framesRendered >= 2) {
        ready = true;
        try {
          opts.onProgress?.(1);
          opts.onReady?.();
        } catch (err) {
          console.error('[PaperBloomHouse3D] onReady 回调出错：', err);
        }
      }
    }
  };

  // 等待纹理解码（带超时兜底：某张图解码异常也照常起场景）
  const readyPromise: Promise<void> = mats
    ? mats.ready
    : Promise.resolve();
  const timeout = new Promise<void>((resolve) => window.setTimeout(resolve, 9000));
  Promise.race([readyPromise, timeout]).then(() => {
    if (destroyed) return;
    if (!raf) {
      lastNow = performance.now();
      raf = requestAnimationFrame(loop);
    }
  });

  // -------------------------------------------------------------------------
  // 上下文丢失 / 页面可见性
  // -------------------------------------------------------------------------
  contextLostHandler = (ev: Event) => {
    ev.preventDefault();
    if (destroyed) return;
    try {
      opts.onError?.(makeError('WebGL 上下文已丢失', 'context-lost'));
    } catch {
      /* ignore */
    }
  };
  canvas.addEventListener('webglcontextlost', contextLostHandler);
  visibilityHandler = () => {
    lastNow = performance.now();
  };
  document.addEventListener('visibilitychange', visibilityHandler);

  // -------------------------------------------------------------------------
  // 销毁
  // -------------------------------------------------------------------------
  function cleanup() {
    destroyed = true;
    if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
    window.removeEventListener('resize', onResizeHandler as () => void);
    window.removeEventListener('orientationchange', onResizeHandler as () => void);
    if (resizeObserver) {
      resizeObserver.disconnect();
      resizeObserver = null;
    }
    if (visibilityHandler) document.removeEventListener('visibilitychange', visibilityHandler);
    if (contextLostHandler) {
      canvas.removeEventListener('webglcontextlost', contextLostHandler);
      contextLostHandler = null;
    }
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointerup', onPointerUp);
    canvas.removeEventListener('contextmenu', onContextMenu);
    controls.removeEventListener('start', onControlsStart as () => void);
    try {
      controls.dispose();
    } catch {
      /* ignore */
    }
    if (windows) {
      try {
        windows.dispose();
      } catch {
        /* ignore */
      }
      windows = null;
    }
    if (water) {
      try {
        water.reflectionTarget.dispose();
      } catch {
        /* ignore */
      }
      water = null;
    }
    try {
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry && typeof mesh.geometry.dispose === 'function') mesh.geometry.dispose();
        const raw = (mesh as unknown as { material?: THREE.Material | THREE.Material[] }).material;
        const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
        for (const m of list) {
          const anyM = m as unknown as Record<string, unknown>;
          for (const key of ['map', 'normalMap', 'roughnessMap', 'alphaMap', 'emissiveMap', 'aoMap', 'envMap']) {
            const t = anyM[key] as THREE.Texture | null | undefined;
            if (t && typeof (t as THREE.Texture).dispose === 'function') {
              try {
                t.dispose();
              } catch {
                /* ignore */
              }
            }
          }
          try {
            m.dispose();
          } catch {
            /* ignore */
          }
        }
      });
    } catch {
      /* ignore */
    }
    try {
      const env = scene.environment as THREE.Texture | null;
      if (env && typeof env.dispose === 'function') env.dispose();
    } catch {
      /* ignore */
    }
    try {
      composer?.dispose?.();
    } catch {
      /* ignore */
    }
    composer = null;
    bloomPass = null;
    mats = null;
    atmosphere = null;
    lighting = null;
    try {
      renderer.dispose();
      renderer.forceContextLoss?.();
    } catch {
      /* ignore */
    }
    try {
      canvas.remove();
    } catch {
      /* ignore */
    }
    // 清空可能残留的标记层
    container.querySelectorAll('[data-house-markers]').forEach((el) => el.remove());
  }

  // -------------------------------------------------------------------------
  // Handle
  // -------------------------------------------------------------------------
  const handle: House3DHandle = {
    ok: true,
    version: VERSION,
    canvas,
    container,
    isReady: () => ready,
    setSlots(slots, flowers) {
      if (destroyed) return;
      applySlots(slots === undefined ? makeDefaultSlots() : slots, flowers);
    },
    setFlowers(flowers) {
      if (destroyed) return;
      windows?.setFlowers(flowers);
    },
    setSelected(mountId) {
      if (destroyed) return;
      selectedMountId = mountId && slotByMount.has(mountId) ? mountId : null;
      windows?.setSelected(selectedMountId);
    },
    getSelected: () => selectedMountId,
    setView,
    getView: () => currentView,
    getViews: () => VIEW_PRESETS.map((v) => ({ ...v, pos: [...v.pos] as [number, number, number], target: [...v.target] as [number, number, number] })),
    setAutoRotate(on) {
      autoRotate = !!on;
      applyAutoRotate();
    },
    getAutoRotate: () => autoRotate,
    isAutoRotating: () => controls.autoRotate,
    setReducedMotion(value) {
      reducedMotion = !!value;
      applyAutoRotate();
      windows?.setReducedMotion(reducedMotion);
      if (reducedMotion && camAnim) {
        const v = camAnim;
        camAnim = null;
        camera.position.set(...VIEW_PRESET_MAP[v.view].pos);
        controls.target.set(...VIEW_PRESET_MAP[v.view].target);
        controls.update(0);
      }
    },
    getMountPoints: () => MOUNT_POINTS.map((m) => ({ ...m, pos: [...m.pos] as [number, number, number], normal: [...m.normal] as [number, number, number] })),
    getMarkerScreenPositions: () => windows?.getMarkerScreenPositions() || [],
    projectMount(mountId) {
      const def = MOUNT_POINT_MAP[mountId];
      if (!def || destroyed) return null;
      camera.updateMatrixWorld();
      const anchor = def.anchor || [def.pos[0] + def.normal[0] * 0.14, def.pos[1] + def.normal[1] * 0.14, def.pos[2] + def.normal[2] * 0.14];
      const v = new THREE.Vector3(anchor[0], anchor[1], anchor[2]);
      const camDir = new THREE.Vector3().copy(camera.position).sub(v);
      const facing = new THREE.Vector3(...def.normal).dot(camDir) > 0.12;
      v.project(camera);
      const { w, h } = getSize();
      const x = (v.x * 0.5 + 0.5) * w;
      const y = (-v.y * 0.5 + 0.5) * h;
      const visible = facing && v.z > -1 && v.z < 1 && x > -36 && x < w + 36 && y > -36 && y < h + 36;
      return { x, y, visible };
    },
    setCamera(pos, target) {
      if (destroyed) return;
      camAnim = null;
      camera.position.set(pos[0], pos[1], pos[2]);
      controls.target.set(target[0], target[1], target[2]);
      controls.update(0);
      camera.updateMatrixWorld();
      currentView = null;
      try {
        opts.onViewChange?.(null);
      } catch {
        /* ignore */
      }
    },
    getCamera: () => ({
      pos: [camera.position.x, camera.position.y, camera.position.z] as [number, number, number],
      target: [controls.target.x, controls.target.y, controls.target.z] as [number, number, number],
    }),
    debugOcclusion() {
      if (destroyed) return [];
      const occluders: THREE.Object3D[] = [];
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        if (/^House(Decal|EmptyHalo|SelectRing)_/.test(o.name)) return;
        if (o.name === 'KoiPondWaterSurface' || o.name === 'CourtyardBluestoneFloor') return;
        const mat = (o as unknown as { material?: THREE.Material }).material;
        if (mat && mat.transparent && !(mat as THREE.MeshStandardMaterial).alphaTest) return;
        occluders.push(o);
      });
      const ray = new THREE.Raycaster();
      const out: Array<{ mountId: string; x: number; y: number; visible: boolean; blockedBy: string | null; hits: Array<{ name: string; dist: number; targetDist: number }> }> = [];
      for (const def of MOUNT_POINTS) {
        const p = new THREE.Vector3(...def.pos).addScaledVector(new THREE.Vector3(...def.normal), 0.14);
        const dir = p.clone().sub(camera.position);
        const targetDist = dir.length();
        ray.set(camera.position, dir.normalize());
        ray.far = targetDist - 0.18;
        const hits = ray.intersectObjects(occluders, false);
        const top = hits.slice(0, 4).map((h) => {
          let name = h.object.name || '';
          let par: THREE.Object3D | null = h.object.parent;
          while (!name && par) {
            name = par.name || '';
            par = par.parent;
          }
          return { name, dist: +h.distance.toFixed(2), targetDist: +targetDist.toFixed(2) };
        });
        const proj = handle.projectMount(def.mountId);
        out.push({
          mountId: def.mountId,
          x: proj ? +proj.x.toFixed(0) : -1,
          y: proj ? +proj.y.toFixed(0) : -1,
          visible: !!(proj && proj.visible),
          blockedBy: top.length ? top[0].name || 'unnamed' : null,
          hits: top,
        });
      }
      return out;
    },
    resize,
    destroy() {
      if (destroyed) return;
      cleanup();
    },
  };

  applyAutoRotate();
  return handle;
}

export const info = {
  version: VERSION,
  textureCount: () => textureCount(),
  mountPoints: MOUNT_POINTS,
  defaultMountIds: DEFAULT_MOUNT_IDS,
  views: VIEW_PRESETS,
  defaultView: DEFAULT_VIEW,
  isSupported,
};

export const PaperBloomHouse3D = {
  version: VERSION,
  mount,
  isSupported,
  info,
  MOUNT_POINTS,
  MOUNT_POINT_MAP,
  DEFAULT_MOUNT_IDS,
  DEFAULT_VIEW,
  VIEW_PRESETS,
};

declare global {
  interface Window {
    PaperBloomHouse3D: typeof PaperBloomHouse3D;
  }
}

if (typeof window !== 'undefined') {
  window.PaperBloomHouse3D = PaperBloomHouse3D;
}
