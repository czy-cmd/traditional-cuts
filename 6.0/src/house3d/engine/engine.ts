/* ==========================================================================
   纸上生花 · 雨夜四合院 3D 引擎（v2.0 · 渐进式加载）
   --------------------------------------------------------------------------
   基于原「江南雨夜四合院微缩景观」工程改造，封装为可嵌入单文件 HTML 的离线引擎：
   - 全部纹理为内联 WebP data URL（见 textures.ts / build-house3d.mjs），零网络请求
   - 基础场景先进入：底座 + 主体建筑 + 基础灯光 + 窗位标记/贴花/交互，首帧即回调 onReady
   - 进入后后台分片加载细节（室内陈设 / 水池锦鲤 / 花木山石 / 雨丝灯笼 / 完整灯光+光晕）：
       * 贴图由 Blob Web Worker 池并行解码成 ImageBitmap（失败自动回退主线程）
       * 每个细节阶段的几何在场景外构建，先用 renderer.compileAsync 在后台预编译着色器，
         再挂进场景 —— 不阻塞当前交互，也不在首帧硬等
       * 完整灯光/阴影通过临时代理场景预编译，再一次性切换，避免全场材质重编译卡顿
       * 任一细节阶段失败只 console.warn，基础场景照常可操作
   - 对外只暴露 window.PaperBloomHouse3D
   ========================================================================== */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

import { createMaterialLibrary } from './materials';
import { TextureBank } from './textureBank';
import { buildDioramaBase } from './base';
import { buildCourtyardArchitecture } from './architecture';
import { buildInteriors, getInteriorLightSpecs } from './interior';
import { buildPondAndKoi } from './water';
import { buildCourtyardLandscape } from './landscape';
import { buildAtmosphere } from './atmosphere';
import {
  buildBasicLightingRig,
  buildFullLightingRig,
  buildRainyNightEnvironment,
  lanternSpecsFromHooks,
  type LightingSystem,
} from './lighting';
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
import {
  EYE_HEIGHT,
  IMMERSIVE_START,
  createWalkBody,
  groundYAt,
  stepWalkPhysics,
  type WalkBody,
} from './walk';

export type { House3DSlot, House3DFlower, FlowerSource, MountPointDef, ViewPreset };
export { MOUNT_POINTS, MOUNT_POINT_MAP, DEFAULT_MOUNT_IDS, DEFAULT_VIEW, VIEW_PRESETS };

/* ------------------------------ 类型 ------------------------------ */

export interface House3DStageEvent {
  /** base：基础场景加载阶段；detail：后台细节阶段；done：全部细节结束 */
  phase: 'base' | 'detail' | 'done';
  /** detail 阶段的 key：interiors | water | landscape | atmosphere | lights */
  key?: string;
  label?: string;
  /** 当前第几个细节阶段（1..total） */
  index?: number;
  total?: number;
  /** 已完成的细节阶段数 */
  done?: number;
  status?: 'loading' | 'ok' | 'failed';
  /** base 阶段真实进度 0..1 */
  progress?: number;
  /** done 阶段：失败的细节 key 列表（已容错，基础场景不受影响） */
  failed?: string[];
}

export interface House3DStageTiming {
  start?: number;
  texturesReady?: number;
  built?: number;
  precompiled?: number;
  attached?: number;
  frame?: number;
  /** 挂入场景后那一帧的实际耗时（ms）；接近 0 说明预编译生效、没有卡顿 */
  frameMs?: number;
  /** 挂入后到该帧开始渲染前的等待（含反射等更新，ms） */
  preMs?: number;
  /** 挂入后到该帧 rAF 开始的时间（ms） */
  loopMs?: number;
  /** 该帧平面反射渲染耗时（ms） */
  reflMs?: number;
  failed?: boolean;
}

export interface House3DTimings {
  mountStart?: number;
  materialsCreated?: number;
  baseBuilt?: number;
  archBuilt?: number;
  baseTexturesReady?: number;
  baseFrame1?: number;
  baseFrame1Ms?: number;
  baseFrame2Ms?: number;
  baseReady?: number;
  detailsStart?: number;
  detailsDone?: number;
  stages: Record<string, House3DStageTiming>;
}

export interface House3DStatus {
  version: string;
  /** 基础场景是否已就绪可交互 */
  baseReady: boolean;
  /** 全部细节阶段是否已结束（含个别失败） */
  detailsDone: boolean;
  detailIndex: number;
  detailTotal: number;
  detailDone: number;
  detailKey: string | null;
  failedStages: string[];
  workerMode: 'worker' | 'main' | 'pending';
  /** v3：是否处于沉浸式步行 */
  immersive: boolean;
  /** v3：是否处于新建窗位放置模式 */
  placing: boolean;
  timings: House3DTimings;
}

export interface House3DImmersiveState {
  active: boolean;
  pos: [number, number, number];
  yaw: number;
  pitch: number;
  grounded?: boolean;
  feetY?: number;
}

export interface House3DPlacement {
  pos: [number, number, number];
  normal: [number, number, number];
  size: number;
}

export interface House3DPlacementState {
  active: boolean;
  hit: boolean;
  pos: [number, number, number] | null;
  normal: [number, number, number] | null;
  size: number;
  screen: [number, number] | null;
}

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
  /** 基础场景加载进度 0..1（贴图解码 + 构建 + 首帧） */
  onProgress?: (ratio: number) => void;
  /** 基础场景就绪（首帧已渲染、窗位标记可点、可旋转/缩放）—— 此时即可关闭加载遮罩 */
  onReady?: () => void;
  /** 细节阶段事件：开始/完成/失败/全部结束 */
  onStage?: (event: House3DStageEvent) => void;
  /** 全部细节加载完成（含个别失败） */
  onDetailsDone?: (info: { failed: string[]; timings: House3DTimings }) => void;
  /** 错误（WebGL 不可用、上下文丢失、基础场景构建失败等） */
  onError?: (error: Error & { code?: string }) => void;
  /** 视角预设变化；用户拖动/缩放后回传 null */
  onViewChange?: (view: string | null) => void;
  /** v3：进入/退出沉浸式步行（第一人称）时通知 house.js 显隐界面 */
  onImmersiveChange?: (active: boolean) => void;
  /** 调试/测试：禁用 Worker 池（强制主线程回退解码） */
  debugDisableWorkers?: boolean;
  /** 调试/测试：让指定细节阶段抛错，验证失败隔离（如 ['interiors','lights']） */
  debugFailStages?: string[];
}

export interface House3DHandle {
  readonly ok: true;
  readonly version: string;
  readonly canvas: HTMLCanvasElement;
  readonly container: HTMLElement;
  /** 基础场景是否已就绪（v2：不再等全部细节） */
  isReady(): boolean;
  /** 细节是否全部加载完成 */
  isDetailsDone(): boolean;
  /** 当前阶段/进度/耗时快照（测试与调试用） */
  getStatus(): House3DStatus;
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
  getMarkerScreenPositions(): Array<{ mountId: string; x: number; y: number; visible: boolean; filled: boolean; selected: boolean; custom?: boolean }>;
  projectMount(mountId: string): { x: number; y: number; visible: boolean } | null;
  /** v3：进入沉浸式步行（第一人称）。基础场景就绪后才可进入；返回是否成功 */
  enterImmersive(): boolean;
  /** v3：退出沉浸式步行并恢复进入前的相机/自动旋转 */
  exitImmersive(): void;
  isImmersive(): boolean;
  getImmersiveState(): House3DImmersiveState;
  /** 调试/测试：设置沉浸式相机位置/朝向（yaw/pitch 弧度；pitch 自动限制 ±55°） */
  setImmersiveCamera(pos?: [number, number, number], yaw?: number, pitch?: number): void;
  /** v3：进入「新建窗位」放置模式：场景表面 raycast 预览，单击确认；Esc/右键取消 */
  startSlotPlacement(opts?: { size?: number; onConfirm?: (placement: House3DPlacement) => void; onCancel?: () => void }): boolean;
  cancelSlotPlacement(): void;
  isPlacing(): boolean;
  getPlacementState(): House3DPlacementState;
  /** 调试/测试用：直接设置相机（会清空当前预设） */
  setCamera(pos: [number, number, number], target: [number, number, number]): void;
  getCamera(): { pos: [number, number, number]; target: [number, number, number] };
  /** 调试/测试用：从当前相机向各窗位发射射线，返回首个遮挡物名称（null 表示无遮挡） */
  debugOcclusion(): Array<{ mountId: string; x: number; y: number; visible: boolean; blockedBy: string | null; hits: Array<{ name: string; dist: number; targetDist: number }> }>;
  resize(): void;
  destroy(): void;
}

const VERSION = '3.0.0';

/** 完整灯光组里的 3 盏室内点光是否投射立方体阴影。
 *  v2 默认关闭：保留月光主光阴影；可省约 3~4s 着色器编译与每帧 18 次额外阴影渲染。 */
const POINT_SHADOWS = false;

async function precompileWait(ms: number): Promise<'timeout'> {
  return new Promise((resolve) => window.setTimeout(() => resolve('timeout'), ms));
}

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

/* ------------------------------ 细节阶段定义 ------------------------------ */

type DetailKey = 'interiors' | 'water' | 'landscape' | 'atmosphere' | 'lights';
const DETAIL_KEYS: DetailKey[] = ['interiors', 'water', 'landscape', 'atmosphere', 'lights'];
const DETAIL_LABELS: Record<DetailKey, string> = {
  interiors: '室内陈设',
  water: '水池与锦鲤',
  landscape: '花木山石',
  atmosphere: '雨丝与灯笼',
  lights: '灯光与光晕',
};
/** 每个细节阶段构建前需要等待的细节贴图（基础贴图此时已全部就绪） */
const DETAIL_TEXTURE_REQS: Record<DetailKey, string[]> = {
  interiors: ['porcelain_bw', 'painting_landscape', 'screen_art', 'bark_albedo', 'bark_normal', 'bamboo_albedo', 'bamboo_roughness'],
  water: ['koi_kohaku', 'koi_sanke', 'koi_gold'],
  landscape: ['bark_albedo', 'bark_normal', 'bamboo_albedo', 'bamboo_roughness', 'bamboo_leaf', 'tree_leaf'],
  atmosphere: [],
  lights: [],
};

export function mount(container: HTMLElement, options: House3DMountOptions = {}): House3DHandle | null {
  const opts = options || {};
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const mark = () => Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0);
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
  const shadowMapSize = size.w < 700 ? 1024 : 2048;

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
  const fog = new THREE.FogExp2(0x0b121c, 0.0115);
  scene.fog = fog;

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
  camera.rotation.order = 'YXZ';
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
  const slotByMount = new Map<string, House3DSlot>();
  let raf = 0;
  let resizeObserver: ResizeObserver | null = null;
  let windows: WindowMountSystem | null = null;
  let composer: EffectComposer | null = null;
  let bloomPass: UnrealBloomPass | null = null;
  let water: ReturnType<typeof buildPondAndKoi> | null = null;
  let atmosphere: ReturnType<typeof buildAtmosphere> | null = null;
  let basicLighting: LightingSystem | null = null;
  let fullLighting: LightingSystem | null = null;
  let envTexture: THREE.Texture | null = null;
  let mats: ReturnType<typeof createMaterialLibrary> | null = null;
  let bank: TextureBank | null = null;
  let dioramaRoot: THREE.Group | null = null;
  let archRef: ReturnType<typeof buildCourtyardArchitecture> | null = null;
  let floorObj: THREE.Object3D | null = null;
  let hiddenDuringReflection: THREE.Object3D[] = [];
  let precompileRT: THREE.WebGLRenderTarget | null = null;
  let precompileInFlight = 0;
  let pendingFrame: { key: string; t: number } | null = null;
  // v3：沉浸式步行（第一人称 + 3D 碰撞箱 + 空格跳跃）
  let immersive = false;
  let immBody: WalkBody = createWalkBody(IMMERSIVE_START.x, IMMERSIVE_START.z);
  const immPos = new THREE.Vector3(immBody.x, immBody.y, immBody.z);
  let immYaw = 0;
  let immPitch = 0;
  const immVel = new THREE.Vector2();
  let immSmoothFeetY = immBody.y;
  let immJumpQueued = false;
  let immPointerLocked = false;
  let immBob = 0;
  let immBobPhase = 0;
  const immKeys = new Set<string>();
  let immDrag: { id: number; x: number; y: number } | null = null;
  let immSaved: { pos: THREE.Vector3; target: THREE.Vector3; autoRotate: boolean } | null = null;
  const IMM_PITCH_LIMIT = THREE.MathUtils.degToRad(62);
  // v3：新建窗位放置模式
  let placing = false;
  let placementSize = 1.1;
  let placementHit: { pos: [number, number, number]; normal: [number, number, number]; screen: [number, number] } | null = null;
  let placementCbs: { onConfirm?: (p: House3DPlacement) => void; onCancel?: () => void } | null = null;
  let placementSolids: THREE.Object3D[] = [];
  let placementPreview: THREE.Group | null = null;
  const placementRay = new THREE.Raycaster();
  let visibilityHandler: (() => void) | null = null;
  let contextLostHandler: ((ev: Event) => void) | null = null;
  let onResizeHandler: (() => void) | null = null;
  let loopStarted = false;
  let detailTimer = 0;

  // 进度 / 阶段状态
  let progress = 0;
  const timings: House3DTimings = { mountStart: 0, stages: {} };
  const detailState = {
    started: false,
    done: false,
    index: 0,
    doneCount: 0,
    total: DETAIL_KEYS.length,
    currentKey: null as string | null,
    failed: [] as string[],
  };

  const emitProgress = (ratio: number) => {
    const v = Math.max(progress, Math.min(1, Number(ratio) || 0));
    if (v <= progress + 0.004 && v < 1) return;
    progress = v;
    try {
      opts.onProgress?.(v);
    } catch {
      /* ignore */
    }
  };

  const emitStage = (ev: House3DStageEvent) => {
    try {
      opts.onStage?.(ev);
    } catch (err) {
      console.error('[PaperBloomHouse3D] onStage 回调出错：', err);
    }
  };

  const stageTiming = (key: string): House3DStageTiming => {
    if (!timings.stages[key]) timings.stages[key] = {};
    return timings.stages[key];
  };

  const cloneTimings = (): House3DTimings => {
    const stages: Record<string, House3DStageTiming> = {};
    for (const k of Object.keys(timings.stages)) stages[k] = { ...timings.stages[k] };
    return { ...timings, stages };
  };

  const applyAutoRotate = () => {
    controls.autoRotate = autoRotate && !reducedMotion && !immersive;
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

  // 预先创建预编译用渲染目标（见 precompileWithTarget：让 compileAsync 与 EffectComposer 的
  // outputColorSpace / toneMapping 程序键保持一致）
  try {
    precompileRT = new THREE.WebGLRenderTarget(2, 2, { depthBuffer: false });
  } catch {
    precompileRT = null;
  }

  // -------------------------------------------------------------------------
  // 基础场景构建（同步，很快）：底座 + 主体建筑 + 基础灯光 + 窗位
  // -------------------------------------------------------------------------
  try {
    timings.mountStart = 0;
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    bank = new TextureBank(maxAniso, {
      disableWorkers: !!opts.debugDisableWorkers,
      onBaseProgress: (done, total) => emitProgress(0.06 + 0.54 * (total > 0 ? done / total : 0)),
    });
    // 最早启动基础贴图解码（Worker 池在后台并行，和下面的几何构建重叠）
    bank.startBase();
    emitProgress(0.04);

    mats = createMaterialLibrary(bank, maxAniso);
    timings.materialsCreated = mark();
    emitProgress(0.08);

    dioramaRoot = new THREE.Group();
    dioramaRoot.name = 'JiangnanCourtyardDiorama';
    scene.add(dioramaRoot);

    const baseGroup = buildDioramaBase(mats);
    floorObj = baseGroup.getObjectByName('CourtyardBluestoneFloor') || null;
    dioramaRoot.add(baseGroup);
    timings.baseBuilt = mark();
    emitProgress(0.62);

    const arch = buildCourtyardArchitecture(mats);
    archRef = arch;
    dioramaRoot.add(arch.group);
    timings.archBuilt = mark();
    emitProgress(0.78);

    // 基础灯光（无阴影、无 PMREM 环境贴图 → 着色器编译快）
    basicLighting = buildBasicLightingRig(mats);
    scene.add(basicLighting.group);
    emitProgress(0.84);

    // 后处理管线与 v1 保持一致（ACES + OutputPass），Bloom 先关闭、细节齐了再开
    composer = new EffectComposer(renderer);
    composer.setPixelRatio(pixelRatio);
    composer.setSize(size.w, size.h);
    composer.addPass(new RenderPass(scene, camera));
    bloomPass = new UnrealBloomPass(new THREE.Vector2(size.w, size.h), 0.26, 0.58, 0.86);
    bloomPass.enabled = false;
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());

    // 窗位：3D 贴花 + 空位/选中光晕 + DOM 标记（基础阶段即可交互）
    windows = new WindowMountSystem(scene, container, { onSlotClick: emitSlotSelect }, maxAniso);
    windows.setCamera(camera);
    windows.setSize(size.w, size.h);
    windows.setReducedMotion(reducedMotion);
    applySlots(opts.slots, opts.flowers, opts.selectedMountId);
    emitProgress(0.88);
  } catch (err) {
    console.error('[PaperBloomHouse3D] 基础场景构建失败：', err);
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
    // v3：除 9 个固定窗位外，也接受带 pos/normal/size 的自定义窗位
    const isValidSlot = (s: House3DSlot): boolean => {
      if (!s || !s.mountId) return false;
      if (MOUNT_POINT_MAP[s.mountId]) return true;
      return !!(
        s.custom &&
        Array.isArray(s.pos) &&
        s.pos.length === 3 &&
        s.pos.every((n) => typeof n === 'number' && Number.isFinite(n)) &&
        Array.isArray(s.normal) &&
        s.normal.length === 3 &&
        s.normal.every((n) => typeof n === 'number' && Number.isFinite(n))
      );
    };
    const list = Array.isArray(slots) && slots.length
      ? slots
          .filter(isValidSlot)
          .map((s) => ({ ...s, label: s.label || MOUNT_POINT_MAP[s.mountId]?.label || s.mountId }))
      : slots === undefined || slots === null
        ? makeDefaultSlots()
        : [];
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
    if (immersive) exitImmersive();
    if (placing) cancelSlotPlacement();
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
  // 指针交互：沉浸拖拽环顾 / 放置预览与确认 / 普通模式点选窗位（非拖拽轻点）
  // -------------------------------------------------------------------------
  let pointerDown: { x: number; y: number; t: number; id: number } | null = null;
  const onPointerDown = (ev: PointerEvent) => {
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    pointerDown = { x: ev.clientX, y: ev.clientY, t: performance.now(), id: ev.pointerId };
    if (immersive) {
      immDrag = { id: ev.pointerId, x: ev.clientX, y: ev.clientY };
      return;
    }
    if (placing) updatePlacementPreview(ev.clientX, ev.clientY);
  };
  const onWindowPointerMove = (ev: PointerEvent) => {
    if (destroyed) return;
    if (immersive) {
      if (immDrag && immDrag.id === ev.pointerId) {
        const dx = ev.clientX - immDrag.x;
        const dy = ev.clientY - immDrag.y;
        immDrag.x = ev.clientX;
        immDrag.y = ev.clientY;
        immYaw -= dx * 0.0032;
        immPitch = Math.max(-IMM_PITCH_LIMIT, Math.min(IMM_PITCH_LIMIT, immPitch - dy * 0.0028));
      }
      return;
    }
    if (placing) updatePlacementPreview(ev.clientX, ev.clientY);
  };
  const onWindowPointerUp = (ev: PointerEvent) => {
    if (destroyed) return;
    if (immersive) {
      if (immDrag && immDrag.id === ev.pointerId) immDrag = null;
      pointerDown = null;
      return;
    }
    const d = pointerDown;
    pointerDown = null;
    if (placing) {
      // 单击确认：仅当当前有有效表面命中；拖动旋转视角不触发
      if (d && d.id === ev.pointerId && Math.hypot(ev.clientX - d.x, ev.clientY - d.y) <= 7 && performance.now() - d.t <= 650 && placementHit) {
        confirmPlacement();
      }
      return;
    }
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
  const onPointerCancel = (ev: PointerEvent) => {
    pointerDown = null;
    if (immDrag && immDrag.id === ev.pointerId) immDrag = null;
  };
  const onContextMenu = (ev: Event) => {
    ev.preventDefault();
    if (placing) cancelSlotPlacement();
  };
  const onCanvasDblClick = () => {
    if (!immersive || destroyed) return;
    if (document.pointerLockElement !== canvas && typeof canvas.requestPointerLock === 'function') {
      try {
        canvas.requestPointerLock();
      } catch {
        /* ignore */
      }
    }
  };
  const onPointerLockChange = () => {
    immPointerLocked = document.pointerLockElement === canvas;
  };
  const onWindowMouseMove = (ev: MouseEvent) => {
    if (destroyed || !immersive || !immPointerLocked) return;
    immYaw -= (ev.movementX || 0) * 0.0024;
    immPitch = Math.max(-IMM_PITCH_LIMIT, Math.min(IMM_PITCH_LIMIT, immPitch - (ev.movementY || 0) * 0.0022));
  };
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointerleave', onCanvasPointerLeave);
  canvas.addEventListener('contextmenu', onContextMenu);
  canvas.addEventListener('dblclick', onCanvasDblClick);
  document.addEventListener('pointerlockchange', onPointerLockChange);
  window.addEventListener('mousemove', onWindowMouseMove);
  window.addEventListener('pointermove', onWindowPointerMove);
  window.addEventListener('pointerup', onWindowPointerUp);
  window.addEventListener('pointercancel', onPointerCancel);

  // 键盘：沉浸式 WASD / 方向键 / Shift 加速 / Space 跳跃；Esc 退出沉浸或取消放置
  const IMM_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'Space']);
  const isTypingTarget = (t: EventTarget | null): boolean => {
    const el = t as HTMLElement | null;
    if (!el || !el.tagName) return false;
    const tag = el.tagName.toLowerCase();
    return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable === true;
  };
  const onKeyDown = (ev: KeyboardEvent) => {
    if (destroyed) return;
    if (ev.key === 'Escape' || ev.key === 'Esc' || ev.keyCode === 27) {
      if (placing) {
        ev.preventDefault();
        cancelSlotPlacement();
        return;
      }
      if (immersive) {
        if (immPointerLocked) return; // 首次 Esc 先交由浏览器退出指针锁定，再次 Esc 退出沉浸
        ev.preventDefault();
        exitImmersive();
        return;
      }
      return;
    }
    if (!immersive) return;
    if (isTypingTarget(ev.target)) return;
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (ev.code === 'Space') {
      ev.preventDefault();
      if (!ev.repeat) immJumpQueued = true;
      immKeys.add('Space');
      return;
    }
    if (IMM_KEYS.has(ev.code)) {
      immKeys.add(ev.code);
      if (ev.code !== 'ShiftLeft' && ev.code !== 'ShiftRight') ev.preventDefault();
    }
  };
  const onKeyUp = (ev: KeyboardEvent) => {
    immKeys.delete(ev.code);
  };
  const onWindowBlur = () => {
    immKeys.clear();
    immDrag = null;
  };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onWindowBlur);

  // -------------------------------------------------------------------------
  // 尺寸自适应
  // -------------------------------------------------------------------------
  function resize() {
    if (destroyed) return;
    const { w, h } = getSize();
    camera.aspect = w / h;
    camera.fov = immersive ? immersiveFov() : fovForAspect(camera.aspect);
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
  // 预编译：在后台编译新对象/新灯光组合的着色器（不阻塞渲染循环）
  // -------------------------------------------------------------------------
  function precompileWithTarget(root: THREE.Object3D, targetScene: THREE.Object3D): Promise<void> {
    const anyRenderer = renderer as unknown as { compileAsync?: (s: THREE.Object3D, c: THREE.Camera, t?: THREE.Object3D) => Promise<unknown> };
    if (typeof anyRenderer.compileAsync !== 'function') return Promise.resolve();
    precompileInFlight++;
    try {
      const prevRT = renderer.getRenderTarget();
      if (precompileRT) {
        // 与 EffectComposer 渲染到 RT 时保持一致：Linear 输出 + NoToneMapping，
        // 这样预编译产生的程序缓存键与真实渲染完全一致（否则白编译一次）。
        renderer.setRenderTarget(precompileRT);
      }
      let p: Promise<unknown>;
      try {
        p = anyRenderer.compileAsync(root, camera, targetScene);
      } finally {
        if (precompileRT) renderer.setRenderTarget(prevRT);
      }
      return Promise.resolve(p).then(
        () => undefined,
        (err) => {
          throw err;
        },
      ).finally(() => {
        precompileInFlight = Math.max(0, precompileInFlight - 1);
      });
    } catch (err) {
      precompileInFlight = Math.max(0, precompileInFlight - 1);
      return Promise.reject(err);
    }
  }

  /** 细节阶段：把还没挂进场景的对象先预编译（按当前基础灯光状态），失败只 warn */
  async function precompileGroup(group: THREE.Object3D, key: string) {
    try {
      const t = performance.now();
      await precompileWithTarget(group, scene);
      void t;
    } catch (err) {
      console.warn('[PaperBloomHouse3D] 细节预编译失败（' + key + '，回退为首次渲染时编译）：', (err as Error)?.message || err);
    }
  }

  /** 完整灯光阶段：用「同数量/同阴影标志的假灯 + 代理网格」在临时场景里把完整灯光下的
   *  所有受光材质程序预编译好，然后才真正切换灯光；切换后首帧基本不再编译、不卡顿。 */
  async function precompileFullRig(rig: LightingSystem, env: THREE.Texture): Promise<void> {
    const tmp = new THREE.Scene();
    tmp.name = 'PrecompileFullRig';
    tmp.environment = env;
    tmp.fog = fog;
    let hemi = 0;
    let dirs = 0;
    let dirShadows = 0;
    let points = 0;
    let pointShadows = 0;
    rig.group.traverse((o) => {
      const l = o as THREE.Light;
      if (l.isHemisphereLight) hemi++;
      else if ((l as THREE.DirectionalLight).isDirectionalLight) {
        dirs++;
        if (l.castShadow) dirShadows++;
      } else if ((l as THREE.PointLight).isPointLight) {
        points++;
        if (l.castShadow) pointShadows++;
      }
    });
    const dummyLights: THREE.Light[] = [];
    for (let i = 0; i < hemi; i++) dummyLights.push(new THREE.HemisphereLight());
    for (let i = 0; i < dirs; i++) {
      const d = new THREE.DirectionalLight();
      d.position.set(-14, 21, 13);
      if (i < dirShadows) d.castShadow = true;
      dummyLights.push(d);
    }
    for (let i = 0; i < points; i++) {
      const p = new THREE.PointLight();
      p.position.set(0, 2, 0);
      if (i < pointShadows) p.castShadow = true;
      dummyLights.push(p);
    }
    for (const l of dummyLights) tmp.add(l);

    const proxyGeo = new THREE.BoxGeometry(0.02, 0.02, 0.02);
    const matsAll = new Set<THREE.Material>();
    const instMats = new Set<THREE.Material>();
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.material || /^House(Decal|EmptyHalo|SelectRing)_/.test(o.name)) return;
      const mat = m.material as THREE.Material;
      if (!(mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) return;
      matsAll.add(mat);
      if ((o as THREE.InstancedMesh).isInstancedMesh) instMats.add(mat);
    });
    try {
      for (const mat of matsAll) {
        const mesh = new THREE.Mesh(proxyGeo, mat);
        mesh.frustumCulled = false;
        tmp.add(mesh);
        if (instMats.has(mat)) {
          const im = new THREE.InstancedMesh(proxyGeo, mat, 1);
          im.frustumCulled = false;
          tmp.add(im);
        }
      }
      if (matsAll.size) await precompileWithTarget(tmp, tmp);
    } finally {
      tmp.environment = null;
      tmp.clear();
      proxyGeo.dispose();
    }
  }

  // -------------------------------------------------------------------------
  // 细节阶段（后台分片）
  // -------------------------------------------------------------------------
  function markAttach(key: string) {
    const st = stageTiming(key);
    st.attached = mark();
    pendingFrame = { key, t: performance.now() };
  }

  async function runDetailStage(key: DetailKey) {
    const st = stageTiming(key);
    if (key === 'interiors') {
      const interiors = buildInteriors(mats as ReturnType<typeof createMaterialLibrary>);
      st.built = mark();
      await precompileGroup(interiors.group, key);
      st.precompiled = mark();
      if (destroyed) return;
      (dioramaRoot as THREE.Group).add(interiors.group);
      markAttach(key);
    } else if (key === 'water') {
      water = buildPondAndKoi(mats as ReturnType<typeof createMaterialLibrary>);
      st.built = mark();
      await precompileGroup(water.group, key);
      st.precompiled = mark();
      if (destroyed) return;
      (dioramaRoot as THREE.Group).add(water.group);
      hiddenDuringReflection = [water.waterMesh, floorObj].filter(Boolean) as THREE.Object3D[];
      markAttach(key);
    } else if (key === 'landscape') {
      const landscape = buildCourtyardLandscape(mats as ReturnType<typeof createMaterialLibrary>);
      st.built = mark();
      await precompileGroup(landscape, key);
      st.precompiled = mark();
      if (destroyed) return;
      (dioramaRoot as THREE.Group).add(landscape);
      windows?.invalidateOccluders();
      markAttach(key);
    } else if (key === 'atmosphere') {
      const arch = archRef as ReturnType<typeof buildCourtyardArchitecture>;
      atmosphere = buildAtmosphere(mats as ReturnType<typeof createMaterialLibrary>, arch.lanternHooks, arch.eavesDripLines);
      st.built = mark();
      await precompileGroup(atmosphere.group, key);
      st.precompiled = mark();
      if (destroyed) return;
      scene.add(atmosphere.group);
      windows?.invalidateOccluders();
      markAttach(key);
    } else if (key === 'lights') {
      const arch = archRef as ReturnType<typeof buildCourtyardArchitecture>;
      const env = buildRainyNightEnvironment(renderer);
      envTexture = env;
      const rig = buildFullLightingRig(
        mats as ReturnType<typeof createMaterialLibrary>,
        getInteriorLightSpecs(),
        lanternSpecsFromHooks(arch.lanternHooks),
        shadowMapSize,
        { pointShadows: POINT_SHADOWS },
      );
      st.built = mark();
      try {
        if (!POINT_SHADOWS) {
          // 关闭点光阴影时，临时场景不用编译 3 个立方体阴影变体；只编译「月光方向阴影」版本
        }
        await precompileFullRig(rig, env);
      } catch (err) {
        console.warn('[PaperBloomHouse3D] 完整灯光预编译失败（回退为切换后首次渲染时编译）：', (err as Error)?.message || err);
      }
      st.precompiled = mark();
      if (destroyed) return;
      // 切换真实灯光：基础灯组 → 完整灯组；启用 Bloom
      scene.add(rig.group);
      scene.environment = env;
      fullLighting = rig;
      if (basicLighting) {
        scene.remove(basicLighting.group);
        basicLighting = null;
      }
      if (bloomPass) bloomPass.enabled = true;
      // 阴影贴图只需渲染一次：autoUpdate=false + needsUpdate=true 让切换后的第一次渲染（反射或主画面）
      // 生成月光阴影贴图，之后每帧不再重绘（场景与主光都是静态的，画面与 v1 逐帧阴影一致）。
      renderer.shadowMap.autoUpdate = false;
      renderer.shadowMap.needsUpdate = true;
      markAttach(key);
    }
  }

  function emitDetailStart(key: DetailKey, index: number) {
    emitStage({
      phase: 'detail',
      key,
      label: DETAIL_LABELS[key],
      index,
      total: detailState.total,
      done: detailState.doneCount,
      status: 'loading',
    });
  }

  function finishDetails() {
    if (detailState.done || destroyed) return;
    detailState.done = true;
    detailState.currentKey = null;
    timings.detailsDone = mark();
    const failed = detailState.failed.slice();
    emitStage({ phase: 'done', total: detailState.total, done: detailState.doneCount, failed });
    try {
      opts.onDetailsDone?.({ failed, timings: cloneTimings() });
    } catch (err) {
      console.error('[PaperBloomHouse3D] onDetailsDone 回调出错：', err);
    }
  }

  async function runNextDetail() {
    if (destroyed || detailState.done) return;
    const idx = detailState.doneCount; // 0-based
    if (idx >= detailState.total) {
      finishDetails();
      return;
    }
    const key = DETAIL_KEYS[idx];
    detailState.index = idx + 1;
    detailState.currentKey = key;
    const st = stageTiming(key);
    st.start = mark();
    emitDetailStart(key, idx + 1);
    let ok = true;
    try {
      // 1) 等本阶段所需细节贴图解码完成（Worker 池；失败/超时也继续，不阻塞）
      const reqs = DETAIL_TEXTURE_REQS[key] || [];
      if (reqs.length && bank) {
        await Promise.race([bank.whenSettled(reqs), precompileWait(7000)]);
        if (destroyed) return;
      }
      st.texturesReady = mark();
      // 2) 调试注入失败（验证失败隔离）
      if (opts.debugFailStages && opts.debugFailStages.indexOf(key) >= 0) {
        throw new Error('debug fail stage: ' + key);
      }
      // 3) 构建 → 预编译 → 挂入场景
      await runDetailStage(key);
      if (destroyed) return;
      if (!st.attached) markAttach(key);
    } catch (err) {
      ok = false;
      detailState.failed.push(key);
      st.failed = true;
      console.warn('[PaperBloomHouse3D] 细节加载失败（基础场景继续可用）：' + key, (err as Error)?.message || err);
    }
    if (destroyed) return;
    detailState.doneCount = idx + 1;
    emitStage({
      phase: 'detail',
      key,
      label: DETAIL_LABELS[key],
      index: idx + 1,
      total: detailState.total,
      done: detailState.doneCount,
      status: ok ? 'ok' : 'failed',
    });
    if (detailState.doneCount >= detailState.total) {
      finishDetails();
    } else if (!destroyed) {
      detailTimer = window.setTimeout(() => {
        detailTimer = 0;
        void runNextDetail();
      }, 90);
    }
  }

  function startDetails() {
    if (detailState.started || destroyed) return;
    detailState.started = true;
    timings.detailsStart = mark();
    // 细节贴图立即开始在 Worker 池中解码（此时基础贴图已全部就绪）
    try {
      bank?.startDetails();
    } catch {
      /* ignore */
    }
    detailTimer = window.setTimeout(() => {
      detailTimer = 0;
      void runNextDetail();
    }, 240);
  }

  // -------------------------------------------------------------------------
  // v3：沉浸式步行（第一人称：WASD / 方向键走、Shift 加速、拖拽环顾）
  // -------------------------------------------------------------------------
  function immersiveFov(): number {
    const a = Math.max(0.35, camera.aspect || 1);
    const base = 58;
    if (a >= 1.25) return base;
    // 竖屏时保持较宽的水平视野，避免两堵墙占满画面
    const h = Math.tan(THREE.MathUtils.degToRad(base / 2)) * 1.25;
    return Math.min(88, THREE.MathUtils.radToDeg(2 * Math.atan(h / a)));
  }
  function applyImmersiveCamera() {
    const bob = reducedMotion || !immBody.grounded ? 0 : immBob;
    camera.position.set(immBody.x, immSmoothFeetY + EYE_HEIGHT + bob, immBody.z);
    camera.rotation.order = 'YXZ';
    camera.rotation.set(immPitch, immYaw, 0);
    camera.updateMatrixWorld();
  }
  function updateImmersive(dt: number) {
    let f = 0;
    let r = 0;
    if (immKeys.has('KeyW') || immKeys.has('ArrowUp')) f += 1;
    if (immKeys.has('KeyS') || immKeys.has('ArrowDown')) f -= 1;
    if (immKeys.has('KeyD') || immKeys.has('ArrowRight')) r += 1;
    if (immKeys.has('KeyA') || immKeys.has('ArrowLeft')) r -= 1;
    const sprint = immKeys.has('ShiftLeft') || immKeys.has('ShiftRight');
    const speed = sprint ? 4.05 : 2.5;
    let tx = 0;
    let tz = 0;
    const len = Math.hypot(f, r);
    if (len > 0) {
      f /= len;
      r /= len;
      const sinY = Math.sin(immYaw);
      const cosY = Math.cos(immYaw);
      // yaw=0 时面向 -Z：前 = (-sinY, -cosY)，右 = (cosY, -sinY)
      tx = (-sinY * f + cosY * r) * speed;
      tz = (-cosY * f - sinY * r) * speed;
    }
    const accelRate = immBody.grounded ? (len > 0 ? 11.5 : 13.5) : 5.8;
    const accel = Math.min(1, dt * accelRate);
    immVel.x += (tx - immVel.x) * accel;
    immVel.y += (tz - immVel.y) * accel;

    const wantJump = immJumpQueued;
    immJumpQueued = false;
    const step = stepWalkPhysics(immBody, immVel.x, immVel.y, wantJump, dt);
    if (!step.moved && len > 0 && immBody.grounded) {
      immVel.multiplyScalar(0.5);
    }
    immPos.set(immBody.x, immBody.y, immBody.z);

    // 跳跃腾空时直接跟随真实抛物线高度；地面迈步时柔和过渡台阶高度
    if (!immBody.grounded || Math.abs(immBody.vy) > 0.01) {
      immSmoothFeetY = immBody.y;
    } else {
      immSmoothFeetY += (immBody.y - immSmoothFeetY) * Math.min(1, dt * 14);
    }

    const moveSpeed = Math.hypot(immVel.x, immVel.y);
    if (immBody.grounded && moveSpeed > 0.3 && !reducedMotion) {
      immBobPhase += dt * (sprint ? 11.2 : 8.0);
      immBob += (Math.sin(immBobPhase) * 0.022 - immBob) * Math.min(1, dt * 12);
    } else {
      immBob += (0 - immBob) * Math.min(1, dt * 10);
      if (!immBody.grounded) immBobPhase = 0;
    }
    applyImmersiveCamera();
  }
  function emitImmersive(active: boolean) {
    try {
      opts.onImmersiveChange?.(active);
    } catch (err) {
      console.error('[PaperBloomHouse3D] onImmersiveChange 回调出错：', err);
    }
  }
  function enterImmersive(): boolean {
    if (destroyed || !ready || immersive) return false;
    if (placing) cancelSlotPlacement();
    camAnim = null;
    immSaved = {
      pos: camera.position.clone(),
      target: controls.target.clone(),
      autoRotate: controls.autoRotate,
    };
    immersive = true;
    controls.enabled = false;
    controls.autoRotate = false;
    immKeys.clear();
    immDrag = null;
    immJumpQueued = false;
    immVel.set(0, 0);
    immBody = createWalkBody(IMMERSIVE_START.x, IMMERSIVE_START.z);
    immPos.set(immBody.x, immBody.y, immBody.z);
    immYaw = IMMERSIVE_START.yaw;
    immPitch = IMMERSIVE_START.pitch;
    immSmoothFeetY = immBody.y;
    immBob = 0;
    immBobPhase = 0;
    camera.near = 0.1;
    camera.fov = immersiveFov();
    camera.updateProjectionMatrix();
    applyImmersiveCamera();
    windows?.setUiHidden(true);
    emitImmersive(true);
    return true;
  }
  function exitImmersive(): void {
    if (!immersive) return;
    immersive = false;
    immKeys.clear();
    immDrag = null;
    immJumpQueued = false;
    immVel.set(0, 0);
    immBob = 0;
    if (document.pointerLockElement === canvas && typeof document.exitPointerLock === 'function') {
      try {
        document.exitPointerLock();
      } catch {
        /* ignore */
      }
    }
    immPointerLocked = false;
    controls.enabled = true;
    if (immSaved) {
      camera.position.copy(immSaved.pos);
      controls.target.copy(immSaved.target);
    }
    camAnim = null;
    // 先关掉 autoRotate 再 update(0)，避免退出瞬间 OrbitControls 又自动转一格（保证相机精确回到进入前）
    controls.autoRotate = false;
    camera.near = 0.2;
    camera.fov = fovForAspect(camera.aspect);
    camera.updateProjectionMatrix();
    controls.update(0);
    controls.autoRotate = !!autoRotate && !reducedMotion;
    camera.updateMatrixWorld();
    windows?.setUiHidden(false);
    immSaved = null;
    emitImmersive(false);
  }
  function getImmersiveState(): House3DImmersiveState {
    return {
      active: immersive,
      pos: [immBody.x, camera.position.y, immBody.z],
      yaw: immYaw,
      pitch: immPitch,
      grounded: immBody.grounded,
      feetY: immBody.y,
    };
  }
  function setImmersiveCamera(pos?: [number, number, number], yaw?: number, pitch?: number) {
    if (!immersive) return;
    if (pos) {
      immBody = createWalkBody(pos[0], pos[2]);
      immPos.set(immBody.x, immBody.y, immBody.z);
      immSmoothFeetY = immBody.y;
      immBob = 0;
    }
    if (typeof yaw === 'number' && Number.isFinite(yaw)) immYaw = yaw;
    if (typeof pitch === 'number' && Number.isFinite(pitch)) immPitch = Math.max(-IMM_PITCH_LIMIT, Math.min(IMM_PITCH_LIMIT, pitch));
    applyImmersiveCamera();
  }

  // -------------------------------------------------------------------------
  // v3：新建窗位（场景实体表面 raycast 预览 + 单击确认；Esc / 右键取消）
  // -------------------------------------------------------------------------
  function collectPlacementSolids(): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    const skipAncestors = new Set(['RainyNightAtmosphere', 'KoiPondAndWater', 'BambooGrove', 'CourtyardScholarTree', 'HousePlacementPreview']);
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!(m as THREE.Mesh).isMesh) return;
      if (/^House(Decal|EmptyHalo|SelectRing)_/.test(o.name || '')) return;
      let p: THREE.Object3D | null = o;
      while (p) {
        if (skipAncestors.has(p.name || '')) return;
        p = p.parent;
      }
      const mat = (m as unknown as { material?: THREE.Material }).material;
      if (!mat) return;
      if (mat.transparent) return;
      if ((mat as THREE.MeshStandardMaterial).alphaTest > 0) return;
      out.push(o);
    });
    return out;
  }
  function ensurePlacementPreview() {
    if (placementPreview) return;
    const g = new THREE.Group();
    g.name = 'HousePlacementPreview';
    const barMat = new THREE.MeshBasicMaterial({ color: 0xffd58a, transparent: true, opacity: 0.96, depthTest: false, depthWrite: false, toneMapped: false });
    const fillMat = new THREE.MeshBasicMaterial({ color: 0xffd58a, transparent: true, opacity: 0.13, depthTest: false, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    const t = 0.036;
    for (const [x, y, w, h] of [[0, 0.5, 1 + t, t], [0, -0.5, 1 + t, t], [-0.5, 0, t, 1 + t], [0.5, 0, t, 1 + t]] as Array<[number, number, number, number]>) {
      const bar = new THREE.Mesh(new THREE.PlaneGeometry(w, h), barMat);
      bar.position.set(x, y, 0.005);
      bar.renderOrder = 41;
      g.add(bar);
    }
    for (const [cx, cy] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]] as Array<[number, number]>) {
      const corner = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.12), barMat);
      corner.position.set(cx, cy, 0.006);
      corner.renderOrder = 42;
      g.add(corner);
    }
    const fill = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), fillMat);
    fill.position.z = 0.002;
    fill.renderOrder = 40;
    g.add(fill);
    g.visible = false;
    scene.add(g);
    placementPreview = g;
  }
  function showPlacementPreview(pos: [number, number, number], normal: [number, number, number], size: number) {
    ensurePlacementPreview();
    const g = placementPreview as THREE.Group;
    const p = new THREE.Vector3(pos[0], pos[1], pos[2]);
    const n = new THREE.Vector3(normal[0], normal[1], normal[2]).normalize();
    g.position.copy(p).addScaledVector(n, 0.06);
    g.up.set(0, 1, 0);
    g.lookAt(p.clone().add(n));
    g.scale.setScalar(size);
    g.visible = true;
    g.updateMatrixWorld(true);
  }
  function hidePlacementPreview() {
    placementHit = null;
    if (placementPreview) placementPreview.visible = false;
  }
  function onCanvasPointerLeave() {
    if (placing) hidePlacementPreview();
  }
  function updatePlacementPreview(clientX: number, clientY: number) {
    if (!placing) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height || clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) {
      hidePlacementPreview();
      return;
    }
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    placementRay.setFromCamera(ndc, camera);
    placementRay.near = 0.05;
    placementRay.far = 60;
    let hits: THREE.Intersection[] = [];
    try {
      hits = placementRay.intersectObjects(placementSolids, false);
    } catch {
      hits = [];
    }
    const hit = hits.find((h) => h.distance > 0.3 && !!h.face);
    if (!hit || !hit.face) {
      hidePlacementPreview();
      return;
    }
    const point = hit.point.clone();
    const obj = hit.object as THREE.Mesh;
    const nrmMat = new THREE.Matrix3();
    let normal: THREE.Vector3;
    if ((obj as THREE.InstancedMesh).isInstancedMesh && hit.instanceId != null) {
      const im = obj as THREE.InstancedMesh;
      const inst = new THREE.Matrix4();
      im.getMatrixAt(hit.instanceId, inst);
      const world = new THREE.Matrix4().multiplyMatrices(im.matrixWorld, inst);
      nrmMat.getNormalMatrix(world);
      normal = hit.face.normal.clone().applyMatrix3(nrmMat).normalize();
    } else {
      nrmMat.getNormalMatrix(obj.matrixWorld);
      normal = hit.face.normal.clone().applyMatrix3(nrmMat).normalize();
    }
    // 法线朝相机一侧：正面墙 / 室内 / 背面 / 地面都能贴
    const toCam = camera.position.clone().sub(point);
    if (normal.dot(toCam) < 0) normal.negate();
    const viewDir = toCam.clone().normalize();
    if (normal.dot(viewDir) < 0.06) {
      hidePlacementPreview();
      return;
    }
    placementHit = {
      pos: [point.x, point.y, point.z],
      normal: [normal.x, normal.y, normal.z],
      screen: [Math.round(clientX), Math.round(clientY)],
    };
    showPlacementPreview(placementHit.pos, placementHit.normal, placementSize);
  }
  function startSlotPlacement(placeOpts: { size?: number; onConfirm?: (p: House3DPlacement) => void; onCancel?: () => void } = {}): boolean {
    if (destroyed || !ready || immersive || placing) return false;
    placementSize = Math.min(2.4, Math.max(0.6, Number(placeOpts.size) || 1.1));
    placementCbs = { onConfirm: placeOpts.onConfirm, onCancel: placeOpts.onCancel };
    placementSolids = collectPlacementSolids();
    placementHit = null;
    placing = true;
    pointerDown = null;
    if (placementPreview) placementPreview.visible = false;
    windows?.setUiHidden(true);
    return true;
  }
  function endSlotPlacement(notify: 'confirm' | 'cancel' | 'none', placement?: House3DPlacement) {
    if (!placing) return;
    placing = false;
    hidePlacementPreview();
    const cbs = placementCbs;
    placementCbs = null;
    placementSolids = [];
    pointerDown = null;
    windows?.setUiHidden(false);
    if (notify === 'confirm' && placement) {
      try {
        cbs?.onConfirm?.(placement);
      } catch (err) {
        console.error('[PaperBloomHouse3D] onConfirm 回调出错：', err);
      }
    } else if (notify === 'cancel') {
      try {
        cbs?.onCancel?.();
      } catch (err) {
        console.error('[PaperBloomHouse3D] onCancel 回调出错：', err);
      }
    }
  }
  function confirmPlacement() {
    if (!placing || !placementHit) return;
    const p: House3DPlacement = {
      pos: [Number(placementHit.pos[0].toFixed(4)), Number(placementHit.pos[1].toFixed(4)), Number(placementHit.pos[2].toFixed(4))],
      normal: [Number(placementHit.normal[0].toFixed(4)), Number(placementHit.normal[1].toFixed(4)), Number(placementHit.normal[2].toFixed(4))],
      size: placementSize,
    };
    endSlotPlacement('confirm', p);
  }
  function cancelSlotPlacement() {
    if (!placing) return;
    endSlotPlacement('cancel');
  }
  function getPlacementState(): House3DPlacementState {
    return {
      active: placing,
      hit: !!placementHit,
      pos: placementHit ? [placementHit.pos[0], placementHit.pos[1], placementHit.pos[2]] : null,
      normal: placementHit ? [placementHit.normal[0], placementHit.normal[1], placementHit.normal[2]] : null,
      size: placementSize,
      screen: placementHit ? [placementHit.screen[0], placementHit.screen[1]] : null,
    };
  }

  // -------------------------------------------------------------------------
  // 渲染循环
  // -------------------------------------------------------------------------
  let lastNow = performance.now();
  let simElapsed = 0;
  let frameCount = 0;
  let baseFrames = 0;

  const loop = (now: number) => {
    if (destroyed) return;
    raf = requestAnimationFrame(loop);
    const loopStart = performance.now();
    const rawDt = Math.max(0, (now - lastNow) / 1000);
    const realDt = Math.min(0.06, rawDt);
    // 相机预设缓动使用真实时间（上限 0.5s），低帧率设备也能在约 1 秒内完成过渡
    const animDt = Math.min(0.5, rawDt);
    lastNow = now;
    if (document.hidden) return;
    const simDt = realDt * (reducedMotion ? 0.35 : 1);
    simElapsed += simDt;

    if (mats) mats.uniforms.uTime.value = simElapsed;

    if (immersive) {
      updateImmersive(realDt);
    } else {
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
    }
    if (water) water.update(simElapsed);
    if (atmosphere) atmosphere.update(simElapsed, simDt);
    if (fullLighting) fullLighting.update(simElapsed);
    else if (basicLighting) basicLighting.update(simElapsed);

    // 平面反射每 2 帧更新一次（水面加载后才启用）
    let reflMs = 0;
    if (water && frameCount % 2 === 0) {
      const rt = performance.now();
      water.updateReflection(renderer, scene, camera, hiddenDuringReflection);
      reflMs = Math.round(performance.now() - rt);
    }
    frameCount++;

    const preRenderMs = Math.round(performance.now() - loopStart);
    const frameStart = performance.now();
    if (composer) composer.render();
    else renderer.render(scene, camera);
    const frameDur = Math.round(performance.now() - frameStart);

    if (windows) windows.update(simElapsed);

    if (!ready) {
      baseFrames++;
      if (baseFrames === 1) {
        timings.baseFrame1 = mark();
        timings.baseFrame1Ms = frameDur;
      }
      if (baseFrames >= 2) {
        ready = true;
        timings.baseFrame2Ms = frameDur;
        timings.baseReady = mark();
        emitProgress(1);
        emitStage({ phase: 'base', status: 'ok', progress: 1 });
        try {
          opts.onReady?.();
        } catch (err) {
          console.error('[PaperBloomHouse3D] onReady 回调出错：', err);
        }
        startDetails();
      }
    } else if (pendingFrame) {
      const pf = pendingFrame;
      pendingFrame = null;
      const st = stageTiming(pf.key);
      st.frame = mark();
      st.frameMs = frameDur;
      st.preMs = preRenderMs;
      st.loopMs = Math.round(loopStart - pf.t);
      if (reflMs > 0) st.reflMs = reflMs;
    }
  };

  // 等基础贴图解码完成（最多等 9s；即使个别贴图失败也照常起场景）后启动渲染循环
  const baseWait = Promise.race([
    bank ? bank.whenBaseSettled() : Promise.resolve(),
    precompileWait(9000),
  ]);
  baseWait.then(() => {
    timings.baseTexturesReady = mark();
    if (destroyed || loopStarted) return;
    emitProgress(0.92);
    loopStarted = true;
    lastNow = performance.now();
    raf = requestAnimationFrame(loop);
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
    immersive = false;
    placing = false;
    immKeys.clear();
    immDrag = null;
    placementCbs = null;
    if (detailTimer) {
      window.clearTimeout(detailTimer);
      detailTimer = 0;
    }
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
    canvas.removeEventListener('pointerleave', onCanvasPointerLeave);
    canvas.removeEventListener('contextmenu', onContextMenu);
    canvas.removeEventListener('dblclick', onCanvasDblClick);
    document.removeEventListener('pointerlockchange', onPointerLockChange);
    window.removeEventListener('mousemove', onWindowMouseMove);
    window.removeEventListener('pointermove', onWindowPointerMove);
    window.removeEventListener('pointerup', onWindowPointerUp);
    window.removeEventListener('pointercancel', onPointerCancel);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onWindowBlur);
    controls.removeEventListener('start', onControlsStart as () => void);
    if (placementPreview) {
      try {
        placementPreview.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.geometry) m.geometry.dispose();
          const mt = (m as unknown as { material?: THREE.Material }).material;
          if (mt && typeof mt.dispose === 'function') mt.dispose();
        });
        scene.remove(placementPreview);
      } catch {
        /* ignore */
      }
      placementPreview = null;
    }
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
      if (envTexture && scene.environment !== envTexture) envTexture.dispose();
    } catch {
      /* ignore */
    }
    envTexture = null;
    try {
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry && typeof mesh.geometry.dispose === 'function') mesh.geometry.dispose();
        const raw = (mesh as unknown as { material?: THREE.Material | THREE.Material[] }).material;
        const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
        for (const m of list) {
          const anyM = m as unknown as Record<string, unknown>;
          for (const key of ['map', 'normalMap', 'roughnessMap', 'alphaMap', 'emissiveMap', 'aoMap', 'envMap']) {
            const tex = anyM[key] as THREE.Texture | null | undefined;
            if (tex && typeof (tex as THREE.Texture).dispose === 'function') {
              try {
                tex.dispose();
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
    lightingRefs();
    basicLighting = null;
    fullLighting = null;
    dioramaRoot = null;
    archRef = null;
    floorObj = null;
    // 纹理银行：终止 Worker、关闭 ImageBitmap、唤醒等待者
    try {
      bank?.dispose();
    } catch {
      /* ignore */
    }
    bank = null;
    try {
      precompileRT?.dispose();
    } catch {
      /* ignore */
    }
    precompileRT = null;
    try {
      renderer.dispose();
      // 若后台还有着色器预编译在等 COMPLETION_STATUS，先不强制丢上下文，避免轮询悬挂
      if (precompileInFlight === 0) renderer.forceContextLoss?.();
    } catch {
      /* ignore */
    }
    try {
      canvas.remove();
    } catch {
      /* ignore */
    }
    container.querySelectorAll('[data-house-markers]').forEach((el) => el.remove());
  }
  function lightingRefs() {
    /* 占位：便于将来释放灯光阴影贴图（当前 renderer.dispose 已统一处理） */
  }

  // -------------------------------------------------------------------------
  // Handle
  // -------------------------------------------------------------------------
  function getStatus(): House3DStatus {
    return {
      version: VERSION,
      baseReady: ready,
      detailsDone: detailState.done,
      detailIndex: detailState.index,
      detailTotal: detailState.total,
      detailDone: detailState.doneCount,
      detailKey: detailState.currentKey,
      failedStages: detailState.failed.slice(),
      workerMode: bank ? bank.workerMode : 'pending',
      immersive,
      placing,
      timings: cloneTimings(),
    };
  }

  const handle: House3DHandle = {
    ok: true,
    version: VERSION,
    canvas,
    container,
    isReady: () => ready,
    isDetailsDone: () => detailState.done,
    getStatus,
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
    enterImmersive,
    exitImmersive,
    isImmersive: () => immersive,
    getImmersiveState,
    setImmersiveCamera,
    startSlotPlacement,
    cancelSlotPlacement,
    isPlacing: () => placing,
    getPlacementState,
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
      if (immersive) exitImmersive();
      if (placing) cancelSlotPlacement();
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
