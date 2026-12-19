import * as THREE from 'three';
import { MOUNT_POINT_MAP, MOUNT_POINTS, type MountPointDef } from './mountPoints';

export interface House3DSlot {
  id: string;
  mountId: string;
  label?: string;
  flowerId?: string | null;
  /** v3：自定义窗位（任意位置） */
  custom?: boolean;
  pos?: [number, number, number];
  normal?: [number, number, number];
  size?: number;
}

export interface House3DFlower {
  id: string;
  name?: string;
  image?: string;
  /** 可选：专用于 3D 贴花的透明底窗花图（缺省用 image）；标记缩略图仍用 image */
  decalImage?: string;
}

export type FlowerSource = House3DFlower[] | Record<string, House3DFlower> | null | undefined;

export interface WindowMountCallbacks {
  onSlotClick: (mountId: string, slot: House3DSlot | null) => void;
}

interface FlowerTextureEntry {
  url: string;
  loading: boolean;
  loaded: boolean;
  failed: boolean;
  texture: THREE.Texture | null;
  aspect: number;
  listeners: Array<() => void>;
}

interface MountVisual {
  def: MountPointDef;
  custom: boolean;
  geo: THREE.PlaneGeometry;
  normal: THREE.Vector3;
  quat: THREE.Quaternion;
  decal: THREE.Mesh;
  decalMat: THREE.MeshBasicMaterial;
  halo: THREE.Mesh;
  haloMat: THREE.MeshBasicMaterial;
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  /** 当前 decal 对应的 flower 图片 URL */
  imageUrl: string;
  imageAspect: number;
  slot: House3DSlot | null;
  marker: HTMLButtonElement | null;
  markerFilled: boolean;
  markerLabel: string;
  markerAria: string;
  markerVisible: boolean;
  screenX: number;
  screenY: number;
}

const EMPTY_SIZE_FACTOR = 1.34;
const RING_SIZE_FACTOR = 1.46;
const DECAL_OFFSET = 0.05;
const HALO_OFFSET = 0.02;
const RING_OFFSET = 0.09;
const MARKER_OFFSET = 0.14;

function escapeHtml(s: string): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/** 空窗位 / 选中态的金色描边光晕贴图（Canvas 动态生成，不占 bundle 体积） */
function makeIndicatorTexture(kind: 'empty' | 'selected'): THREE.CanvasTexture {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, S, S);

  const selected = kind === 'selected';

  // 中心柔光（加法混合下呈暖金色光晕）
  const glow = ctx.createRadialGradient(S / 2, S / 2, S * 0.08, S / 2, S / 2, S * 0.56);
  glow.addColorStop(0, selected ? 'rgba(255,206,140,0.34)' : 'rgba(255,190,120,0.20)');
  glow.addColorStop(0.62, selected ? 'rgba(255,170,96,0.14)' : 'rgba(255,160,90,0.08)');
  glow.addColorStop(1, 'rgba(255,150,80,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, S, S);

  const inset = selected ? 30 : 42;
  const rr = selected ? 88 : 70;

  // 虚线内框
  ctx.save();
  ctx.shadowColor = selected ? 'rgba(255,196,110,0.95)' : 'rgba(255,176,96,0.75)';
  ctx.shadowBlur = selected ? 26 : 16;
  ctx.strokeStyle = selected ? 'rgba(255,228,178,0.98)' : 'rgba(255,208,148,0.92)';
  ctx.lineWidth = selected ? 15 : 11;
  ctx.setLineDash(selected ? [44, 20] : [28, 22]);
  ctx.lineDashOffset = selected ? 0 : 8;
  roundRectPath(ctx, inset, inset, S - inset * 2, S - inset * 2, rr);
  ctx.stroke();
  ctx.restore();

  // 四角实线包角
  ctx.save();
  ctx.shadowColor = 'rgba(255,206,130,0.9)';
  ctx.shadowBlur = selected ? 22 : 12;
  ctx.strokeStyle = selected ? 'rgba(255,244,214,1)' : 'rgba(255,224,176,0.96)';
  ctx.lineWidth = selected ? 16 : 12;
  ctx.lineCap = 'round';
  const L = selected ? 92 : 66;
  const p = selected ? 46 : 58;
  const corners: Array<[number, number, number, number]> = [
    [p, p + L, p, p, p + L, p],
    [S - p - L, p, S - p, p, S - p, p + L],
    [p, S - p - L, p, S - p, p + L, S - p],
    [S - p - L, S - p, S - p, S - p, S - p, S - p - L],
  ];
  for (const [x1, y1, x2, y2, x3, y3] of corners) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x3, y3);
    ctx.stroke();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** 贴花圆角/柔边遮罩（alphaMap 的 G 通道），让矩形照片也像一张贴在窗上的纸 */
function makeCornerMaskTexture(): THREE.CanvasTexture {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, S, S);
  const g = ctx.createLinearGradient(0, 0, S, S);
  g.addColorStop(0, '#fff');
  g.addColorStop(1, '#fff');
  ctx.fillStyle = g;
  // 圆角矩形 + 轻微羽化边
  roundRectPath(ctx, 10, 10, S - 20, S - 20, 46);
  ctx.fill();
  ctx.filter = 'blur(6px)';
  ctx.fillStyle = '#fff';
  roundRectPath(ctx, 16, 16, S - 32, S - 32, 42);
  ctx.fill();
  ctx.filter = 'none';
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** 把 core 里的自定义窗位（slot.custom + pos/normal/size）转成引擎内部 MountPointDef */
function customDefFromSlot(slot: House3DSlot): MountPointDef | null {
  if (!slot || !slot.custom) return null;
  const pos = slot.pos;
  const nrm = slot.normal;
  if (!Array.isArray(pos) || pos.length !== 3 || !pos.every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
  if (!Array.isArray(nrm) || nrm.length !== 3 || !nrm.every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
  const len = Math.hypot(nrm[0], nrm[1], nrm[2]);
  if (!(len > 1e-4)) return null;
  const size = Math.min(2.6, Math.max(0.5, Number(slot.size) || 1.1));
  const mountId = slot.mountId || 'custom_' + slot.id;
  return {
    mountId,
    label: slot.label || '窗位',
    pos: [pos[0], pos[1], pos[2]],
    normal: [nrm[0] / len, nrm[1] / len, nrm[2] / len],
    size,
    area: '庭院',
  };
}

/**
 * 3D 贴花 + 空位/选中光晕 + DOM 窗位标记（v3：支持任意位置的自定义窗位动态增删）。
 * 标记锚点每帧随相机投影更新，并做背面/屏幕外裁剪。
 */
export class WindowMountSystem {
  private scene: THREE.Scene;
  private container: HTMLElement;
  private callbacks: WindowMountCallbacks;
  private root: HTMLDivElement;
  private visuals = new Map<string, MountVisual>();
  private slots: House3DSlot[] = [];
  private flowers = new Map<string, House3DFlower>();
  private selectedMountId: string | null = null;
  private flowerCache = new Map<string, FlowerTextureEntry>();
  private flowerTexLoader = new THREE.TextureLoader();
  private cornerMask: THREE.CanvasTexture;
  private indicatorEmpty: THREE.CanvasTexture;
  private indicatorSelected: THREE.CanvasTexture;
  private reducedMotion = false;
  private maxAnisotropy = 4;
  private camera: THREE.PerspectiveCamera | null = null;
  private tmpVec = new THREE.Vector3();
  private tmpNormal = new THREE.Vector3();
  private tmpCamDir = new THREE.Vector3();
  private raycaster = new THREE.Raycaster();
  private pickables: THREE.Mesh[] = [];
  private occluders: THREE.Object3D[] | null = null;
  private occluded = new Map<string, boolean>();
  private occlusionRay = new THREE.Raycaster();
  private lastOcclusionAt = -999;
  private lastOcclusionCam = new THREE.Vector3(9999, 9999, 9999);
  private occlusionTmp = new THREE.Vector3();
  private width = 1;
  private height = 1;
  private uiHidden = false;

  constructor(scene: THREE.Scene, container: HTMLElement, callbacks: WindowMountCallbacks, maxAnisotropy = 4) {
    this.scene = scene;
    this.container = container;
    this.callbacks = callbacks;
    this.maxAnisotropy = maxAnisotropy;

    this.cornerMask = makeCornerMaskTexture();
    this.indicatorEmpty = makeIndicatorTexture('empty');
    this.indicatorSelected = makeIndicatorTexture('selected');

    this.root = document.createElement('div');
    this.root.className = 'house-markers';
    this.root.setAttribute('data-house-markers', '');
    this.container.appendChild(this.root);

    this.buildVisuals();
  }

  private buildVisuals() {
    for (const def of MOUNT_POINTS) this.createVisual(def, false);
  }

  /** 创建一个窗位的 3D 视觉对象（贴花 / 空位光晕 / 选中环）；固定与自定义窗位共用 */
  private createVisual(def: MountPointDef, custom: boolean): MountVisual {
    const geo = new THREE.PlaneGeometry(1, 1);
    const normal = new THREE.Vector3(...def.normal).normalize();
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    const pos = new THREE.Vector3(...def.pos);

    // 3D 贴花（默认隐藏，贴花后显示）
    const decalMat = new THREE.MeshBasicMaterial({
      map: null,
      transparent: true,
      opacity: 0.98,
      depthWrite: false,
      toneMapped: true,
      color: new THREE.Color(1, 1, 1),
      side: THREE.FrontSide,
      alphaMap: this.cornerMask,
    });
    const decal = new THREE.Mesh(geo, decalMat);
    decal.name = 'HouseDecal_' + def.mountId;
    decal.position.copy(pos).addScaledVector(normal, DECAL_OFFSET);
    decal.quaternion.copy(quat);
    decal.scale.setScalar(def.size);
    decal.renderOrder = 20;
    decal.visible = false;
    decal.userData.mountId = def.mountId;
    this.scene.add(decal);

    // 空位光晕
    const haloMat = new THREE.MeshBasicMaterial({
      map: this.indicatorEmpty,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      side: THREE.FrontSide,
    });
    const halo = new THREE.Mesh(geo, haloMat);
    halo.name = 'HouseEmptyHalo_' + def.mountId;
    halo.position.copy(pos).addScaledVector(normal, HALO_OFFSET);
    halo.quaternion.copy(quat);
    halo.scale.setScalar(def.size * EMPTY_SIZE_FACTOR);
    halo.renderOrder = 18;
    halo.visible = false;
    halo.userData.mountId = def.mountId;
    this.scene.add(halo);

    // 选中光环
    const ringMat = new THREE.MeshBasicMaterial({
      map: this.indicatorSelected,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      side: THREE.FrontSide,
    });
    const ring = new THREE.Mesh(geo, ringMat);
    ring.name = 'HouseSelectRing_' + def.mountId;
    ring.position.copy(pos).addScaledVector(normal, RING_OFFSET);
    ring.quaternion.copy(quat);
    ring.scale.setScalar(def.size * RING_SIZE_FACTOR);
    ring.renderOrder = 22;
    ring.visible = false;
    ring.userData.mountId = def.mountId;
    this.scene.add(ring);

    const v: MountVisual = {
      def,
      custom,
      geo,
      normal,
      quat,
      decal,
      decalMat,
      halo,
      haloMat,
      ring,
      ringMat,
      imageUrl: '',
      imageAspect: 1,
      slot: null,
      marker: null,
      markerFilled: false,
      markerLabel: '',
      markerAria: '',
      markerVisible: false,
      screenX: 0,
      screenY: 0,
    };
    this.visuals.set(def.mountId, v);
    this.pickables.push(decal, halo, ring);
    return v;
  }

  /** 移除一个自定义窗位的全部 3D 视觉与标记 */
  private removeVisual(mountId: string) {
    const v = this.visuals.get(mountId);
    if (!v) return;
    this.removeMarker(v);
    this.scene.remove(v.decal, v.halo, v.ring);
    v.decalMat.dispose();
    v.haloMat.dispose();
    v.ringMat.dispose();
    v.geo.dispose();
    this.visuals.delete(mountId);
    this.pickables = this.pickables.filter((m) => m !== v.decal && m !== v.halo && m !== v.ring);
    this.occluded.delete(mountId);
  }

  setReducedMotion(value: boolean) {
    this.reducedMotion = !!value;
  }

  setSize(width: number, height: number) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
  }

  private normalizeFlowers(flowers: FlowerSource) {
    this.flowers.clear();
    if (!flowers) return;
    if (Array.isArray(flowers)) {
      for (const f of flowers) if (f && f.id != null) this.flowers.set(String(f.id), f);
    } else {
      for (const key of Object.keys(flowers)) {
        const f = flowers[key];
        if (f && f.id != null) this.flowers.set(String(f.id), f);
      }
    }
  }

  /** 设置窗位（增删/贴花/自定义窗位都走这里）与窗花图片表 */
  setSlots(slots: House3DSlot[], flowers?: FlowerSource) {
    if (flowers !== undefined) this.normalizeFlowers(flowers);
    this.slots = Array.isArray(slots) ? slots.map((s) => ({ ...s })) : [];
    const desired = new Map<string, { def: MountPointDef; slot: House3DSlot; custom: boolean }>();
    for (const s of this.slots) {
      if (!s || !s.mountId) continue;
      if (MOUNT_POINT_MAP[s.mountId]) {
        desired.set(s.mountId, { def: MOUNT_POINT_MAP[s.mountId], slot: s, custom: false });
      } else {
        const def = customDefFromSlot(s);
        if (def && !desired.has(def.mountId)) desired.set(def.mountId, { def, slot: s, custom: true });
      }
    }

    // 移除已不存在的窗位视觉：自定义窗位整体移除；固定窗位保留对象但清空贴花/标记
    for (const [mountId, v] of Array.from(this.visuals.entries())) {
      if (desired.has(mountId)) continue;
      if (v.custom) {
        this.removeVisual(mountId);
      } else {
        v.slot = null;
        this.applyDecal(v, null, '');
        this.removeMarker(v);
      }
    }
    // 新增/更新当前窗位
    for (const [mountId, item] of desired) {
      let v = this.visuals.get(mountId);
      if (!v) v = this.createVisual(item.def, item.custom);
      v.slot = item.slot;
      this.ensureMarker(v);
      const flower = item.slot.flowerId ? this.flowers.get(String(item.slot.flowerId)) : null;
      const image = flower?.decalImage || flower?.image || '';
      this.applyDecal(v, flower || null, image);
      this.syncMarkerContent(v);
    }
    if (this.selectedMountId && !desired.has(this.selectedMountId)) this.selectedMountId = null;
    this.applySelectionState();
  }

  setFlowers(flowers: FlowerSource) {
    this.normalizeFlowers(flowers);
    // 图片可能刚刚更新：重新应用
    for (const v of this.visuals.values()) {
      if (!v.slot) continue;
      const flower = v.slot.flowerId ? this.flowers.get(String(v.slot.flowerId)) : null;
      this.applyDecal(v, flower || null, flower?.decalImage || flower?.image || '');
      this.syncMarkerContent(v);
    }
  }

  setSelected(mountId: string | null) {
    this.selectedMountId = mountId || null;
    this.applySelectionState();
  }

  getSelected(): string | null {
    return this.selectedMountId;
  }

  private applySelectionState() {
    const hidden = this.uiHidden;
    for (const [mountId, v] of this.visuals) {
      const selected = this.selectedMountId === mountId;
      v.ring.visible = !hidden && selected && !!v.slot;
      const hasDecal = v.decal.visible;
      // 空位：显示空位光晕（选中时由更亮的选中环接管，但仍留一点底光）
      v.halo.visible = !hidden && !!v.slot && !hasDecal;
      if (v.marker) {
        v.marker.classList.toggle('is-selected', selected);
        v.marker.setAttribute('aria-pressed', selected ? 'true' : 'false');
      }
    }
  }

  /** 沉浸 / 放置模式下隐藏全部窗位 DOM 标记、空位光晕与选中环；3D 窗花贴花保留 */
  setUiHidden(hidden: boolean) {
    this.uiHidden = !!hidden;
    this.root.style.display = this.uiHidden ? 'none' : '';
    if (this.uiHidden) {
      for (const v of this.visuals.values()) {
        v.ring.visible = false;
        v.halo.visible = false;
        if (v.marker) {
          v.marker.style.display = 'none';
          v.markerVisible = false;
        }
      }
    } else {
      this.applySelectionState();
    }
  }

  /* ---------------- 贴花 ---------------- */

  private applyDecal(v: MountVisual, flower: House3DFlower | null, imageUrl: string) {
    if (!flower || !imageUrl) {
      v.decal.visible = false;
      v.imageUrl = '';
      v.imageAspect = 1;
      this.applySelectionStateFor(v);
      return;
    }
    if (v.imageUrl === imageUrl && v.decalMat.map) {
      v.decal.visible = true;
      this.applySelectionStateFor(v);
      return;
    }
    v.imageUrl = imageUrl;
    const entry = this.getFlowerTexture(imageUrl, () => {
      // 纹理就绪后回调：仅当该窗位仍在使用同一图片时应用
      if (v.imageUrl !== imageUrl || !v.slot) return;
      v.imageAspect = entry.aspect || 1;
      v.decalMat.map = entry.texture;
      v.decalMat.needsUpdate = true;
      this.layoutDecal(v);
      v.decal.visible = true;
      this.applySelectionStateFor(v);
    });
    if (entry.loaded && entry.texture) {
      v.imageAspect = entry.aspect || 1;
      v.decalMat.map = entry.texture;
      v.decalMat.needsUpdate = true;
      this.layoutDecal(v);
      v.decal.visible = true;
    } else {
      // 加载中：先隐藏，避免显示上一张花
      v.decal.visible = false;
    }
    this.applySelectionStateFor(v);
  }

  private applySelectionStateFor(v: MountVisual) {
    const selected = this.selectedMountId === v.def.mountId;
    v.ring.visible = !this.uiHidden && selected && !!v.slot;
    v.halo.visible = !this.uiHidden && !!v.slot && !v.decal.visible;
  }

  private layoutDecal(v: MountVisual) {
    const size = v.def.size;
    const aspect = Math.max(0.35, Math.min(3, v.imageAspect || 1));
    if (aspect >= 1) v.decal.scale.set(size, size / aspect, 1);
    else v.decal.scale.set(size * aspect, size, 1);
  }

  private getFlowerTexture(url: string, onReady: () => void): FlowerTextureEntry {
    let entry = this.flowerCache.get(url);
    if (!entry) {
      entry = {
        url,
        loading: true,
        loaded: false,
        failed: false,
        texture: null,
        aspect: 1,
        listeners: [],
      };
      this.flowerCache.set(url, entry);
      const created = entry;
      this.flowerTexLoader.load(
        url,
        (tex) => {
          // 先把图片栅格化到 Canvas 再上传 WebGL：SVG data URL 直接传给 texImage2D 在部分
          // Chrome/ANGLE 组合下会报 “bad image data”，Canvas 纹理则稳定可靠。
          const img = tex.image as HTMLImageElement | undefined;
          const w = Number(img?.naturalWidth || img?.width) || 512;
          const h = Number(img?.naturalHeight || img?.height) || 512;
          let finalTex: THREE.Texture = tex;
          try {
            const base = Math.min(1024, Math.max(512, Math.max(w, h)));
            const scale = base / Math.max(w, h);
            const cw = Math.max(1, Math.round(w * scale));
            const ch = Math.max(1, Math.round(h * scale));
            const c = document.createElement('canvas');
            c.width = cw;
            c.height = ch;
            const ctx = c.getContext('2d');
            if (ctx && img && w > 0 && h > 0) {
              ctx.clearRect(0, 0, cw, ch);
              ctx.drawImage(img, 0, 0, cw, ch);
              const ct = new THREE.CanvasTexture(c);
              ct.colorSpace = THREE.SRGBColorSpace;
              ct.anisotropy = Math.min(this.maxAnisotropy, 8);
              ct.wrapS = THREE.ClampToEdgeWrapping;
              ct.wrapT = THREE.ClampToEdgeWrapping;
              ct.minFilter = THREE.LinearMipmapLinearFilter;
              ct.magFilter = THREE.LinearFilter;
              ct.needsUpdate = true;
              finalTex = ct;
              try {
                tex.dispose();
              } catch {
                /* ignore */
              }
            }
          } catch {
            finalTex = tex;
          }
          if (finalTex === tex) {
            tex.colorSpace = THREE.SRGBColorSpace;
            tex.anisotropy = Math.min(this.maxAnisotropy, 8);
            tex.wrapS = THREE.ClampToEdgeWrapping;
            tex.wrapT = THREE.ClampToEdgeWrapping;
            tex.minFilter = THREE.LinearMipmapLinearFilter;
            tex.magFilter = THREE.LinearFilter;
            tex.needsUpdate = true;
          }
          created.aspect = w / h;
          created.texture = finalTex;
          created.loading = false;
          created.loaded = true;
          const ls = created.listeners.splice(0);
          for (const fn of ls) {
            try {
              fn();
            } catch {
              /* ignore */
            }
          }
        },
        undefined,
        () => {
          created.loading = false;
          created.failed = true;
          const ls = created.listeners.splice(0);
          for (const fn of ls) {
            try {
              fn();
            } catch {
              /* ignore */
            }
          }
        },
      );
    }
    if (!entry.loaded) entry.listeners.push(onReady);
    return entry;
  }

  /* ---------------- DOM 标记 ---------------- */

  private ensureMarker(v: MountVisual) {
    if (v.marker) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'house-marker';
    btn.dataset.mountId = v.def.mountId;
    btn.setAttribute('aria-pressed', 'false');
    btn.innerHTML = `
      <span class="house-marker__pin" aria-hidden="true"></span>
      <span class="house-marker__label"></span>
    `;
    btn.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      this.callbacks.onSlotClick(v.def.mountId, v.slot ? { ...v.slot } : null);
    });
    // 阻止 OrbitControls / canvas 的指针事件与标记冲突（标记在独立层，双保险）
    btn.addEventListener('pointerdown', (ev) => ev.stopPropagation());
    // 新标记先隐藏，等 update() 投影成功后再显示（避免未定位时闪现在左上角）
    btn.style.display = 'none';
    v.markerVisible = false;
    this.root.appendChild(btn);
    v.marker = btn;
  }

  private removeMarker(v: MountVisual) {
    if (v.marker) {
      v.marker.remove();
      v.marker = null;
    }
    v.markerFilled = false;
    v.markerVisible = false;
  }

  private syncMarkerContent(v: MountVisual) {
    const btn = v.marker;
    if (!btn || !v.slot) return;
    const slot = v.slot;
    const label = slot.label || v.def.label;
    const flower = slot.flowerId ? this.flowers.get(String(slot.flowerId)) : null;
    const filled = !!slot.flowerId;
    const flowerName = flower?.name || '窗花';
    const image = flower?.image || '';
    const pin = btn.querySelector('.house-marker__pin') as HTMLElement | null;
    const labelEl = btn.querySelector('.house-marker__label') as HTMLElement | null;
    if (labelEl) labelEl.textContent = label;
    if (pin) {
      let html = '';
      if (filled) {
        if (image && /^data:image\//i.test(image)) {
          html = `<img class="house-marker__thumb" src="${escapeHtml(image)}" alt="" draggable="false">`;
        } else {
          html = '<span class="house-marker__fallback" aria-hidden="true">花</span>';
        }
      } else {
        html = '<span class="house-marker__plus" aria-hidden="true">+</span>';
      }
      if (pin.dataset.sig !== html) {
        pin.innerHTML = html;
        pin.dataset.sig = html;
      }
    }
    const aria = filled
      ? `${label}，已贴《${flowerName}》，点击更换或删除`
      : `${label}，未贴窗花，点击贴窗花`;
    if (v.markerAria !== aria) {
      btn.setAttribute('aria-label', aria);
      btn.title = filled ? `${label} · ${flowerName}` : label;
      v.markerAria = aria;
    }
    v.markerFilled = filled;
    v.markerLabel = label;
    btn.classList.toggle('is-filled', filled);
    btn.classList.toggle('is-empty', !filled);
    btn.dataset.flowerId = slot.flowerId ? String(slot.flowerId) : '';
  }

  /** 每帧调用：把窗位锚点投影到屏幕坐标，更新标记位置与可见性 */
  update(elapsed: number) {
    const camera = this.camera;
    if (!camera) return;
    if (this.uiHidden) return;
    const W = this.width;
    const H = this.height;
    // 遮挡检测（节流）：被屋檐/树/墙挡住的窗位隐藏标记，避免标记"浮"在遮挡物上
    if (!this.occluders) this.buildOccluders();
    const nowSec = performance.now() / 1000;
    const movedSq = this.lastOcclusionCam.distanceToSquared(camera.position);
    if (movedSq > 0.04 && (nowSec - this.lastOcclusionAt > 0.45 || movedSq > 6.25)) {
      this.recomputeOcclusion(camera, nowSec);
    }
    const pulse = this.reducedMotion ? 0.82 : 0.72 + 0.22 * Math.sin(elapsed * 2.2);
    const ringPulse = this.reducedMotion ? 0.95 : 0.84 + 0.14 * Math.sin(elapsed * 3.0);

    for (const [mountId, v] of this.visuals) {
      // 3D 光晕呼吸
      if (v.halo.visible) v.haloMat.opacity = pulse;
      if (v.ring.visible) v.ringMat.opacity = ringPulse;

      const btn = v.marker;
      if (!btn || !v.slot) continue;
      const def = v.def;
      const anchor = def.anchor || [def.pos[0] + def.normal[0] * MARKER_OFFSET, def.pos[1] + def.normal[1] * MARKER_OFFSET, def.pos[2] + def.normal[2] * MARKER_OFFSET];
      this.tmpVec.set(anchor[0], anchor[1], anchor[2]);

      // 背面裁剪：窗位法线与「相机 → 窗位」方向点积 <= 0 说明相机在墙背面
      this.tmpNormal.set(...def.normal);
      this.tmpCamDir.copy(camera.position).sub(this.tmpVec);
      const facing = this.tmpNormal.dot(this.tmpCamDir) > 0.12;
      // 自定义窗位由用户亲手放在可见表面上：不做遮挡射线裁剪（转到背面时仅由 facing 判定）
      const blocked = !v.custom && !!this.occluded.get(mountId);

      this.tmpVec.project(camera);
      const behind = this.tmpVec.z > 1 || this.tmpVec.z < -1;
      let visible = facing && !behind && !blocked;
      let sx = 0;
      let sy = 0;
      if (visible) {
        sx = (this.tmpVec.x * 0.5 + 0.5) * W;
        sy = (-this.tmpVec.y * 0.5 + 0.5) * H;
        if (sx < -36 || sx > W + 36 || sy < -36 || sy > H + 36) visible = false;
      }
      const off = def.markerOffset || [0, 0];
      if (visible) {
        sx += off[0];
        sy += off[1];
        btn.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%)`;
        btn.style.zIndex = String(Math.max(1, Math.round((1 - this.tmpVec.z) * 1000)));
      }
      if (visible !== v.markerVisible) {
        v.markerVisible = visible;
        btn.style.display = visible ? '' : 'none';
        btn.tabIndex = visible ? 0 : -1;
        btn.setAttribute('aria-hidden', visible ? 'false' : 'true');
      }
      if (!visible && btn.style.display !== 'none') btn.style.display = 'none';
      v.screenX = sx;
      v.screenY = sy;
    }
  }

  /** 供 engine 注入相机 */
  setCamera(camera: THREE.PerspectiveCamera) {
    this.camera = camera;
  }

  /** 场景新增了可能遮挡窗位的物体（树木/竹林/灯笼等）后调用：下一帧重建遮挡物并重算可见性 */
  invalidateOccluders() {
    this.occluders = null;
    this.lastOcclusionCam.set(9999, 9999, 9999);
    this.lastOcclusionAt = -999;
  }

  /* ---------------- 遮挡检测 ---------------- */
  private buildOccluders() {
    const list: THREE.Object3D[] = [];
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      if (/^House(Decal|EmptyHalo|SelectRing)_/.test(o.name)) return;
      if (o.name === 'KoiPondWaterSurface' || o.name === 'CourtyardBluestoneFloor') return;
      const mat = (o as unknown as { material?: THREE.Material }).material;
      if (mat && mat.transparent && !(mat as THREE.MeshStandardMaterial).alphaTest) return;
      list.push(o);
    });
    this.occluders = list;
  }

  private recomputeOcclusion(camera: THREE.PerspectiveCamera, elapsed: number) {
    const occ = this.occluders || [];
    const ray = this.occlusionRay;
    this.occluded.clear();
    for (const [mountId, v] of this.visuals) {
      if (v.custom) {
        this.occluded.set(mountId, false);
        continue;
      }
      const def = v.def;
      const anchor = def.anchor || [
        def.pos[0] + def.normal[0] * MARKER_OFFSET,
        def.pos[1] + def.normal[1] * MARKER_OFFSET,
        def.pos[2] + def.normal[2] * MARKER_OFFSET,
      ];
      this.occlusionTmp.set(anchor[0], anchor[1], anchor[2]);
      const dist = this.occlusionTmp.distanceTo(camera.position);
      if (dist < 0.8) {
        this.occluded.set(def.mountId, false);
        continue;
      }
      const dir = this.occlusionTmp.clone().sub(camera.position).normalize();
      ray.set(camera.position, dir);
      ray.near = 0.1;
      ray.far = dist - 0.45;
      let blocked = false;
      try {
        blocked = ray.intersectObjects(occ, false).length > 0;
      } catch {
        blocked = false;
      }
      this.occluded.set(def.mountId, blocked);
    }
    this.lastOcclusionAt = elapsed;
    this.lastOcclusionCam.copy(camera.position);
  }

  /** 屏幕坐标（相对 container）→ 命中的 mountId（3D 窗位/贴花点击） */
  pickAt(clientX: number, clientY: number, camera: THREE.PerspectiveCamera, rect: DOMRect): string | null {
    if (this.uiHidden) return null;
    if (!rect.width || !rect.height) return null;
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, camera);
    const hits = this.raycaster.intersectObjects(this.pickables, false);
    for (const h of hits) {
      const o = h.object as THREE.Mesh;
      if (!o.visible) continue;
      const mountId = o.userData.mountId as string | undefined;
      if (!mountId) continue;
      const v = this.visuals.get(mountId);
      if (!v || !v.slot) continue;
      return mountId;
    }
    return null;
  }

  /** 供测试/调试：当前各窗位标记的屏幕坐标 */
  getMarkerScreenPositions(): Array<{ mountId: string; x: number; y: number; visible: boolean; filled: boolean; selected: boolean; custom?: boolean }> {
    const out: Array<{ mountId: string; x: number; y: number; visible: boolean; filled: boolean; selected: boolean; custom?: boolean }> = [];
    for (const [mountId, v] of this.visuals) {
      if (!v.slot || !v.marker) continue;
      out.push({
        mountId,
        x: v.screenX,
        y: v.screenY,
        visible: v.markerVisible,
        filled: v.markerFilled,
        selected: this.selectedMountId === mountId,
        custom: v.custom,
      });
    }
    return out;
  }

  dispose() {
    for (const v of this.visuals.values()) {
      this.removeMarker(v);
      this.scene.remove(v.decal, v.halo, v.ring);
      v.decalMat.dispose();
      v.haloMat.dispose();
      v.ringMat.dispose();
      v.geo.dispose();
    }
    for (const [url, entry] of this.flowerCache) {
      if (entry.texture) entry.texture.dispose();
      entry.listeners.length = 0;
      this.flowerCache.delete(url);
    }
    this.indicatorEmpty.dispose();
    this.indicatorSelected.dispose();
    this.cornerMask.dispose();
    this.root.remove();
    this.visuals.clear();
    this.pickables = [];
  }
}

export { MOUNT_POINTS };
