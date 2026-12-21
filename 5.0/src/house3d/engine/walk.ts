/* ==========================================================================
   沉浸式步行（第一人称）全院 3D 碰撞箱 + 跳跃重力物理引擎
   --------------------------------------------------------------------------
   升级要点：
   1. 解除旧版区域限制：全院 360° 自由漫游——包含南侧与东南门楼庭院、西南竹林园、
      穿过圆形月洞门进入西回廊、经西北转角连廊步入正房前廊、书房/客厅/东厢茶室室内，
      以及沿水面 7 块青石汀步（汀步）横跨锦鲤池！
   2. 完整 3D 实体碰撞箱（AABB3D + Cylinder3D）：
      覆盖全部墙体、关窗立面、廊柱、美人靠、太湖石、古树、芭蕉、石钵、落水链盆，
      以及书架、书桌、餐桌、官帽椅、折屏、条案、低茶桌、博古架、木柜、落地灯等全部家具。
   3. 真实跳跃与重力（Space 跳跃 + 阶梯自动踏步 + 顶棚/月洞门拱顶碰头限制）：
      低矮台面（石阶/廊边/汀步/美人靠/石钵/低茶桌等）可跳上站立、走下自然落地，
      高墙与外围边界防止穿墙与跳出微缩底座。
   ========================================================================== */
import { getPondPolygon2D } from './pondShape';

export const PLAYER_RADIUS = 0.25;
export const PLAYER_HEIGHT = 1.72;
export const EYE_HEIGHT = 1.56;
export const MAX_STEP_UP = 0.34;
export const JUMP_SPEED = 5.45;
export const GRAVITY = 15.8;

/** 进沉浸时的初始位置：庭院青石步道上，正对锦鲤池、汀步、正房与东厢 */
export const IMMERSIVE_START = { x: 1.45, z: 5.85, yaw: 0.26, pitch: -0.04 };

export interface AABB3D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY: number;
  maxY: number;
  /** 是否允许跳上去站立（外墙/门框等设为 false） */
  standable?: boolean;
}

export interface Cylinder3D {
  x: number;
  z: number;
  r: number;
  minY: number;
  maxY: number;
  standable?: boolean;
}

export interface WalkBody {
  x: number;
  /** 脚底世界高度 Y */
  y: number;
  z: number;
  vy: number;
  grounded: boolean;
  coyoteTimer: number;
  jumpBuffer: number;
}

interface Segment2D {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  r: number;
}

// ============================================================================
// 1. 全场景 3D 实体碰撞箱（与 architecture.ts / interior.ts / landscape.ts 1:1 精确对齐）
// ============================================================================
const BOXES_3D: AABB3D[] = [
  // --- 正房（北侧主建筑）实体墙与封窗立面 ---
  { minX: -6.95, maxX: 8.55, minZ: -9.25, maxZ: -8.82, minY: 0, maxY: 4.5 }, // 正房北后墙
  { minX: -6.95, maxX: -6.54, minZ: -9.25, maxZ: -4.34, minY: 0, maxY: 6.2 }, // 正房西马头墙实墙段（前廊 z∈[-4.34,-3.02] 已开穿堂门！）
  { minX: -6.95, maxX: -6.54, minZ: -3.22, maxZ: -3.00, minY: 0, maxY: 4.0 }, // 西马头墙穿堂门前侧门柱
  { minX: 8.14, maxX: 8.55, minZ: -9.25, maxZ: -3.02, minY: 0, maxY: 6.2 }, // 正房东马头墙
  { minX: 0.24, maxX: 0.46, minZ: -8.86, maxZ: -7.45, minY: 0.36, maxY: 3.7 }, // 书房/客厅内部隔柱

  // 正房南立面（z≈-4.44）：书房门洞 x∈(-3.67,-1.13) 与客厅门洞 x∈(1.73,4.27) 敞开通行！
  { minX: -6.54, maxX: -3.68, minZ: -4.55, maxZ: -4.33, minY: 0.36, maxY: 3.65 }, // 1 开间：书房玻璃格栅窗
  { minX: -1.12, maxX: 1.72, minZ: -4.55, maxZ: -4.33, minY: 0.36, maxY: 3.65 }, // 3 开间：中厅玻璃格栅窗
  { minX: 4.28, maxX: 8.20, minZ: -4.55, maxZ: -4.33, minY: 0.36, maxY: 3.65 }, // 5 开间：东暖阁宣纸窗

  // --- 东厢茶室（东侧建筑）实体墙与封窗立面 ---
  { minX: 8.86, maxX: 9.28, minZ: -3.10, maxZ: 6.45, minY: 0, maxY: 4.5 }, // 东厢东后墙
  { minX: 3.68, maxX: 9.28, minZ: 6.06, maxZ: 6.46, minY: 0, maxY: 5.5 }, // 东厢南马头墙
  { minX: 4.92, maxX: 9.15, minZ: -4.45, maxZ: -2.50, minY: 0, maxY: 4.2 }, // 东厢北侧封闭墙（新补墙体）

  // 东厢西立面（x≈4.98）：中央茶室门洞 z∈(0.33,3.17) 敞开通行！
  { minX: 4.86, maxX: 5.10, minZ: -2.56, maxZ: 0.32, minY: 0.36, maxY: 3.35 }, // 北侧博古架窗
  { minX: 4.86, maxX: 5.10, minZ: 3.18, maxZ: 6.12, minY: 0.36, maxY: 3.35 }, // 南侧纸灯窗

  // --- 美人靠木凳栏杆（碰撞阻挡 + 可起跳站上木座） ---
  { minX: 3.62, maxX: 4.10, minZ: -2.32, maxZ: 0.12, minY: 0.36, maxY: 0.88, standable: true }, // 东廊美人靠
  { minX: -6.48, maxX: -6.00, minZ: -2.72, maxZ: -0.58, minY: 0.28, maxY: 0.80, standable: true }, // 西回廊北段美人靠
  { minX: -6.48, maxX: -6.00, minZ: -0.26, maxZ: 2.06, minY: 0.28, maxY: 0.80, standable: true }, // 西回廊南段美人靠

  // --- 月洞门影壁白墙（z≈2.65）：圆形月洞门 x∈(-7.68,-5.92) 畅通无阻！ ---
  { minX: -9.55, maxX: -7.68, minZ: 2.47, maxZ: 2.83, minY: 0, maxY: 3.25 }, // 月洞门左实墙
  { minX: -5.92, maxX: -4.12, minZ: 2.47, maxZ: 2.83, minY: 0, maxY: 3.25 }, // 月洞门右实墙与八角漏窗

  // --- 东南小门楼与密植竹林土床 ---
  { minX: 4.05, maxX: 6.65, minZ: 8.88, maxZ: 9.55, minY: 0, maxY: 3.5 }, // 小门楼与半掩木门
  { minX: -9.55, maxX: -8.38, minZ: 2.85, maxZ: 9.55, minY: 0, maxY: 3.5 }, // 西南密竹林边缘
  { minX: 7.75, maxX: 9.55, minZ: 6.52, maxZ: 9.55, minY: 0, maxY: 3.5 }, // 东南竹丛与芭蕉角

  // --- 室内家具 3D 碰撞箱：正房西书房 ---
  { minX: -6.00, maxX: -4.30, minZ: -8.76, maxZ: -8.30, minY: 0.40, maxY: 2.75 }, // 高书架 1
  { minX: -2.20, maxX: -0.50, minZ: -8.76, maxZ: -8.30, minY: 0.40, maxY: 2.75 }, // 高书架 2
  { minX: -3.98, maxX: -1.92, minZ: -7.00, maxZ: -6.10, minY: 0.40, maxY: 1.21, standable: true }, // 黑胡桃宽书桌
  { minX: -3.32, maxX: -2.78, minZ: -7.54, maxZ: -7.02, minY: 0.40, maxY: 0.92, standable: true }, // 书桌官帽椅

  // --- 室内家具 3D 碰撞箱：正房东客厅 ---
  { minX: 1.90, maxX: 4.40, minZ: -8.72, maxZ: -8.18, minY: 0.40, maxY: 1.30, standable: true }, // 明式条案
  { minX: 2.40, maxX: 4.10, minZ: -6.86, maxZ: -5.70, minY: 0.40, maxY: 1.19, standable: true }, // 明式木方桌
  { minX: 2.06, maxX: 2.60, minZ: -6.54, maxZ: -6.02, minY: 0.40, maxY: 0.90, standable: true }, // 餐椅左
  { minX: 3.90, maxX: 4.44, minZ: -6.54, maxZ: -6.02, minY: 0.40, maxY: 0.90, standable: true }, // 餐椅右
  { minX: 2.98, maxX: 3.52, minZ: -7.34, maxZ: -6.84, minY: 0.40, maxY: 0.90, standable: true }, // 餐椅后

  // --- 室内家具 3D 碰撞箱：东厢茶室与雅室 ---
  { minX: 8.32, maxX: 8.80, minZ: -1.84, maxZ: -0.06, minY: 0.40, maxY: 2.48 }, // 博古架（多宝阁）
  { minX: 6.16, maxX: 7.34, minZ: 0.85, maxZ: 2.71, minY: 0.40, maxY: 0.85, standable: true }, // 低矮工夫茶桌（可跳上）
  { minX: 8.30, maxX: 8.82, minZ: 1.26, maxZ: 2.84, minY: 0.40, maxY: 1.34, standable: true }, // 茶室木柜
  { minX: 8.32, maxX: 8.80, minZ: 3.98, maxZ: 5.12, minY: 0.40, maxY: 1.14, standable: true }, // 南侧低木柜
];

const CYLINDERS_3D: Cylinder3D[] = [
  // 正房前廊木柱（z = -3.16）
  { x: -6.45, z: -3.16, r: 0.18, minY: 0.36, maxY: 3.4 },
  { x: -3.75, z: -3.16, r: 0.18, minY: 0.36, maxY: 3.4 },
  { x: -1.05, z: -3.16, r: 0.18, minY: 0.36, maxY: 3.4 },
  { x: 1.65, z: -3.16, r: 0.18, minY: 0.36, maxY: 3.4 },
  { x: 4.35, z: -3.16, r: 0.18, minY: 0.36, maxY: 3.4 },
  { x: 7.95, z: -3.16, r: 0.18, minY: 0.36, maxY: 3.4 },

  // 东厢西廊木柱（x = 3.82）
  { x: 3.82, z: -2.45, r: 0.17, minY: 0.36, maxY: 3.2 },
  { x: 3.82, z: 0.25, r: 0.17, minY: 0.36, maxY: 3.2 },
  { x: 3.82, z: 3.25, r: 0.17, minY: 0.36, maxY: 3.2 },
  { x: 3.82, z: 5.95, r: 0.17, minY: 0.36, maxY: 3.2 },

  // 西回廊木柱
  { x: -6.22, z: -2.85, r: 0.16, minY: 0.28, maxY: 2.95 },
  { x: -6.22, z: -0.45, r: 0.16, minY: 0.28, maxY: 2.95 },
  { x: -6.22, z: 2.25, r: 0.16, minY: 0.28, maxY: 2.95 },
  { x: -8.18, z: -2.85, r: 0.16, minY: 0.28, maxY: 2.95 },
  { x: -8.18, z: -0.45, r: 0.16, minY: 0.28, maxY: 2.95 },
  { x: -8.18, z: 2.25, r: 0.16, minY: 0.28, maxY: 2.95 },

  // 庭院太湖石（高奇石阻挡，矮石座可跳）
  { x: -3.75, z: -0.95, r: 0.78, minY: 0, maxY: 2.1 },
  { x: -4.35, z: 0.45, r: 0.54, minY: 0, maxY: 1.45 },
  { x: 1.95, z: -1.15, r: 0.68, minY: 0, maxY: 1.85 },
  { x: 2.52, z: -0.45, r: 0.46, minY: 0, maxY: 0.92, standable: true },
  { x: -5.05, z: 3.65, r: 0.60, minY: 0, maxY: 1.65 },
  { x: 1.65, z: 4.15, r: 0.50, minY: 0, maxY: 1.15 },
  { x: -7.95, z: 4.95, r: 0.54, minY: 0, maxY: 1.45 },

  // 古树主干、芭蕉丛、石钵荷花缸与铜落水链石盆
  { x: -4.25, z: -1.75, r: 0.42, minY: 0, maxY: 3.0 },
  { x: -5.05, z: -2.35, r: 0.48, minY: 0, maxY: 1.4 },
  { x: 0.05, z: -2.65, r: 0.39, minY: 0, maxY: 0.49, standable: true }, // 古石钵 1（可跳上）
  { x: 3.25, z: 4.55, r: 0.37, minY: 0, maxY: 0.46, standable: true }, // 古石钵 2（可跳上）
  { x: -6.65, z: -2.35, r: 0.28, minY: 0, maxY: 0.24, standable: true }, // 落水盆 1
  { x: 3.45, z: -2.35, r: 0.28, minY: 0, maxY: 0.24, standable: true }, // 落水盆 2
  { x: 3.15, z: 6.00, r: 0.28, minY: 0, maxY: 0.24, standable: true }, // 落水盆 3

  // 月洞门东端竹丛
  { x: -4.15, z: 2.25, r: 0.22, minY: 0, maxY: 3.5 },
  { x: -3.85, z: 1.85, r: 0.20, minY: 0, maxY: 3.2 },

  // 室内细部摆件与四扇折屏
  { x: -4.35, z: -6.45, r: 0.26, minY: 0.40, maxY: 1.25 }, // 青花画缸
  { x: -1.35, z: -5.85, r: 0.30, minY: 0.40, maxY: 0.90, standable: true }, // 书房客椅
  { x: 0.85, z: -6.82, r: 0.30, minY: 0.40, maxY: 2.18 }, // 折屏 1
  { x: 1.25, z: -6.58, r: 0.30, minY: 0.40, maxY: 2.18 }, // 折屏 2
  { x: 1.62, z: -6.32, r: 0.30, minY: 0.40, maxY: 2.18 }, // 折屏 3
  { x: 5.45, z: -7.45, r: 0.24, minY: 0.40, maxY: 2.0 }, // 客厅纸落地灯
  { x: 5.85, z: -5.85, r: 0.26, minY: 0.40, maxY: 1.45 }, // 客厅落地青花瓶
  { x: 7.45, z: 4.68, r: 0.24, minY: 0.40, maxY: 1.85 }, // 茶室纸落地灯
];

// 锦鲤池轮廓（原生精度 64 边）
const POND_POLY = getPondPolygon2D(64);

// 7 块水面青石汀步（汀步）组成的可通行/可跳跃跨池石桥带
const STEPPING_PTS: Array<[number, number]> = [
  [-3.65, 3.65],
  [-3.35, 3.45],
  [-2.42, 3.02],
  [-1.42, 2.75],
  [-0.38, 2.52],
  [0.62, 2.38],
  [1.62, 2.28],
  [2.58, 2.35],
  [3.15, 2.38],
];
const STEPPING_SEGS: Segment2D[] = [];
for (let i = 0; i < STEPPING_PTS.length - 1; i++) {
  STEPPING_SEGS.push({
    ax: STEPPING_PTS[i][0],
    az: STEPPING_PTS[i][1],
    bx: STEPPING_PTS[i + 1][0],
    bz: STEPPING_PTS[i + 1][1],
    r: 0.45,
  });
}

function closestPointOnSegment2D(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): { cx: number; cz: number; distSq: number } {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  const t = lenSq > 1e-8 ? Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq)) : 0;
  const cx = ax + abx * t;
  const cz = az + abz * t;
  const dx = px - cx;
  const dz = pz - cz;
  return { cx, cz, distSq: dx * dx + dz * dz };
}

function pointInPond(px: number, pz: number): boolean {
  let inside = false;
  for (let i = 0, j = POND_POLY.length - 1; i < POND_POLY.length; j = i++) {
    const xi = POND_POLY[i].x;
    const zi = POND_POLY[i].y;
    const xj = POND_POLY[j].x;
    const zj = POND_POLY[j].y;
    const hit = zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-10) + xi;
    if (hit) inside = !inside;
  }
  return inside;
}

export function isOnSteppingBridge(x: number, z: number): boolean {
  for (const seg of STEPPING_SEGS) {
    if (closestPointOnSegment2D(x, z, seg.ax, seg.az, seg.bx, seg.bz).distSq <= seg.r * seg.r) {
      return true;
    }
  }
  return false;
}

/** 建筑基础地坪高度（不含家具顶面，带台阶平滑坡度） */
export function groundYAt(x: number, z: number): number {
  // 正房基座 + 前廊 + 室内（x∈[-6.78, 8.38], z∈[-9.0, -3.02]）
  if (x >= -6.78 && x <= 8.38 && z >= -9.0 && z <= -3.02) {
    return 0.40;
  }
  // 正房南侧石阶缓坡（含书房前、客厅前石阶）
  if (x >= -6.6 && x <= 4.6 && z > -3.02 && z <= -2.42) {
    const t = 1.0 - (z - -3.02) / 0.60;
    return 0.02 + t * 0.38;
  }
  // 东厢基座 + 西廊 + 茶室室内（x∈[3.72, 9.05], z∈[-3.05, 6.20]）
  if (x >= 3.72 && x <= 9.05 && z >= -3.05 && z <= 6.20) {
    return 0.40;
  }
  // 东厢西侧石阶缓坡
  if (x >= 3.12 && x < 3.72 && z >= -2.6 && z <= 6.1) {
    const t = (x - 3.12) / 0.60;
    return 0.02 + t * 0.38;
  }
  // 西回廊木地板（含北端与正房前廊的转角衔接区）
  if (x >= -8.32 && x <= -6.08 && z >= -4.38 && z <= 2.48) {
    if (z < -3.05) {
      // 转角穿堂门处从 0.305 平滑过渡到正房前廊 0.40
      const t = Math.max(0, Math.min(1, (-3.05 - z) / 0.85));
      return 0.305 + t * 0.095;
    }
    return 0.305;
  }
  // 月洞门石门槛平滑过渡
  if (x >= -7.8 && x <= -5.8 && z > 2.48 && z <= 3.02) {
    const t = 1.0 - (z - 2.48) / 0.54;
    return 0.02 + t * 0.285;
  }
  // 水面青石汀步
  if (isOnSteppingBridge(x, z)) {
    return 0.045;
  }
  return 0.02;
}

/** 计算当前位置 (x, z) 在玩家脚底高度 feetY 下可站立的最高支撑面（含可跳上的 3D 家具/美人靠/石钵） */
export function supportYAt(x: number, z: number, feetY: number): number {
  let maxSup = groundYAt(x, z);
  const footMargin = PLAYER_RADIUS * 0.72;
  const climbLimit = feetY + MAX_STEP_UP;

  for (const b of BOXES_3D) {
    if (!b.standable) continue;
    if (b.maxY <= climbLimit && b.maxY > maxSup) {
      if (x >= b.minX - footMargin && x <= b.maxX + footMargin && z >= b.minZ - footMargin && z <= b.maxZ + footMargin) {
        maxSup = b.maxY;
      }
    }
  }
  for (const c of CYLINDERS_3D) {
    if (!c.standable) continue;
    if (c.maxY <= climbLimit && c.maxY > maxSup) {
      const rr = c.r + footMargin;
      const dx = x - c.x;
      const dz = z - c.z;
      if (dx * dx + dz * dz <= rr * rr) {
        maxSup = c.maxY;
      }
    }
  }
  return maxSup;
}

/** 室内天花板、回廊檐顶与圆形月洞门拱顶净高限制（防止跳跃头穿屋顶） */
export function getCeilingY(x: number, z: number): number {
  let ceil = 9.0;
  // 正房室内与前廊天花板
  if (x >= -6.8 && x <= 8.4 && z >= -9.1 && z <= -3.0) {
    ceil = Math.min(ceil, 3.56);
  }
  // 东厢茶室与西廊天花板
  if (x >= 3.65 && x <= 9.1 && z >= -2.9 && z <= 6.2) {
    ceil = Math.min(ceil, 3.26);
  }
  // 西回廊顶棚
  if (x >= -8.35 && x <= -6.0 && z >= -4.4 && z <= 2.48) {
    ceil = Math.min(ceil, 2.86);
  }
  // 正房西马头墙穿堂门门梁高度（x≈-6.75, z∈[-4.34,-3.02]）
  if (x >= -7.08 && x <= -6.42 && z >= -4.40 && z <= -3.00) {
    ceil = Math.min(ceil, 2.66);
  }
  // 圆形月洞门拱顶弧线（圆心 x=-6.80, y=1.24, r=1.04, 墙位于 z=2.65）
  if (z >= 2.28 && z <= 3.02 && x >= -7.85 && x <= -5.75) {
    const dx = x - -6.80;
    const inside = Math.max(0, 1.02 * 1.02 - dx * dx);
    ceil = Math.min(ceil, 1.24 + Math.sqrt(inside));
  }
  return ceil;
}

/**
 * 3D 高度感知水平碰撞解算（3 轮迭代最小推出向量，平滑贴墙滑动不卡角）
 */
function resolveHorizontal3D(
  px: number,
  pz: number,
  feetY: number,
  allowAirOverPond: boolean,
): { x: number; z: number } {
  let x = px;
  let z = pz;
  const bodyBottom = feetY + MAX_STEP_UP;
  const bodyTop = feetY + PLAYER_HEIGHT;

  for (let iter = 0; iter < 3; iter++) {
    // 1. 严密限制在 20m×20m 庭院围墙之内（绝不掉出微缩底座！）
    const wallMax = 9.32 - PLAYER_RADIUS;
    x = Math.max(-wallMax, Math.min(wallMax, x));
    z = Math.max(-8.82 + PLAYER_RADIUS, Math.min(wallMax, z));

    // 2. 圆形月洞门弧形侧壁收束（如果玩家在门洞偏两侧跳得太高会被圆拱推回中央）
    if (z >= 2.42 && z <= 2.88 && x > -7.75 && x < -5.85) {
      const headH = feetY + Math.min(PLAYER_HEIGHT, 1.62) - 1.24;
      if (headH > 0) {
        const maxDx = Math.sqrt(Math.max(0.06, 1.0 * 1.0 - Math.min(0.95, headH * headH)));
        const minOpenX = -6.80 - Math.max(0.32, maxDx - PLAYER_RADIUS * 0.4);
        const maxOpenX = -6.80 + Math.max(0.32, maxDx - PLAYER_RADIUS * 0.4);
        if (x < minOpenX) x = minOpenX;
        if (x > maxOpenX) x = maxOpenX;
      }
    }

    // 3. 胶囊 vs 3D AABB 实体箱（仅与当前竖直区间重叠的箱体发生阻挡！）
    for (const b of BOXES_3D) {
      if (b.maxY <= bodyBottom || b.minY >= bodyTop) continue;
      const cx = Math.max(b.minX, Math.min(x, b.maxX));
      const cz = Math.max(b.minZ, Math.min(z, b.maxZ));
      const dx = x - cx;
      const dz = z - cz;
      const distSq = dx * dx + dz * dz;
      if (distSq < PLAYER_RADIUS * PLAYER_RADIUS) {
        if (distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          const push = PLAYER_RADIUS - dist;
          x += (dx / dist) * push;
          z += (dz / dist) * push;
        } else {
          const dL = Math.abs(x - b.minX);
          const dR = Math.abs(b.maxX - x);
          const dT = Math.abs(z - b.minZ);
          const dB = Math.abs(b.maxZ - z);
          const m = Math.min(dL, dR, dT, dB);
          if (m === dL) x = b.minX - PLAYER_RADIUS;
          else if (m === dR) x = b.maxX + PLAYER_RADIUS;
          else if (m === dT) z = b.minZ - PLAYER_RADIUS;
          else z = b.maxZ + PLAYER_RADIUS;
        }
      }
    }

    // 4. 胶囊 vs 3D 圆柱障碍（廊柱、太湖石、古树、石钵、落地灯等）
    for (const c of CYLINDERS_3D) {
      if (c.maxY <= bodyBottom || c.minY >= bodyTop) continue;
      const dx = x - c.x;
      const dz = z - c.z;
      const minD = c.r + PLAYER_RADIUS;
      const distSq = dx * dx + dz * dz;
      if (distSq < minD * minD) {
        if (distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          const push = minD - dist;
          x += (dx / dist) * push;
          z += (dz / dist) * push;
        } else {
          x += minD;
        }
      }
    }

    // 5. 锦鲤池水域防落水（汀步石桥畅行，跳跃凌空跨石也放行，落水边缘柔和推回岸边/汀步）
    if (!allowAirOverPond && !isOnSteppingBridge(x, z)) {
      const inWater = pointInPond(x, z);
      let bestDistSq = Infinity;
      let bestCx = x;
      let bestCz = z;
      for (let i = 0; i < POND_POLY.length; i++) {
        const a = POND_POLY[i];
        const b = POND_POLY[(i + 1) % POND_POLY.length];
        const res = closestPointOnSegment2D(x, z, a.x, a.y, b.x, b.y);
        if (res.distSq < bestDistSq) {
          bestDistSq = res.distSq;
          bestCx = res.cx;
          bestCz = res.cz;
        }
      }
      const bankBuf = 0.22;
      if (inWater) {
        // 如果离青石汀步很近，柔和拉回汀步边缘
        let stepDistSq = Infinity;
        let scx = x;
        let scz = z;
        for (const seg of STEPPING_SEGS) {
          const res = closestPointOnSegment2D(x, z, seg.ax, seg.az, seg.bx, seg.bz);
          if (res.distSq < stepDistSq) {
            stepDistSq = res.distSq;
            scx = res.cx;
            scz = res.cz;
          }
        }
        if (stepDistSq < bestDistSq && stepDistSq < 0.85 * 0.85) {
          const d = Math.sqrt(stepDistSq) + 1e-6;
          x = scx + ((x - scx) / d) * 0.42;
          z = scz + ((z - scz) / d) * 0.42;
        } else {
          const d = Math.sqrt(bestDistSq) + 1e-6;
          x = bestCx + ((bestCx - x) / d) * bankBuf;
          z = bestCz + ((bestCz - z) / d) * bankBuf;
        }
      } else if (bestDistSq < bankBuf * bankBuf) {
        const d = Math.sqrt(bestDistSq) + 1e-6;
        x = bestCx + ((x - bestCx) / d) * bankBuf;
        z = bestCz + ((z - bestCz) / d) * bankBuf;
      }
    }
  }

  return { x, z };
}

export function createWalkBody(x = IMMERSIVE_START.x, z = IMMERSIVE_START.z): WalkBody {
  const clean = resolveHorizontal3D(x, z, groundYAt(x, z), false);
  const gy = groundYAt(clean.x, clean.z);
  return {
    x: clean.x,
    y: gy,
    z: clean.z,
    vy: 0,
    grounded: true,
    coyoteTimer: 0,
    jumpBuffer: 0,
  };
}

/**
 * 每帧推进 3D 第一人称步行 + 跳跃 + 碰撞物理
 */
export function stepWalkPhysics(
  body: WalkBody,
  vx: number,
  vz: number,
  jumpPressed: boolean,
  dt: number,
): { moved: boolean; jumped: boolean } {
  const clampedDt = Math.min(Math.max(dt, 0.0001), 0.05);
  const startX = body.x;
  const startZ = body.z;

  // 1. 跳跃缓冲 & 土狼时间（让 Space 跳跃手感跟手、不吞键）
  if (jumpPressed) body.jumpBuffer = 0.13;
  else body.jumpBuffer = Math.max(0, body.jumpBuffer - clampedDt);

  if (body.grounded) body.coyoteTimer = 0.11;
  else body.coyoteTimer = Math.max(0, body.coyoteTimer - clampedDt);

  let jumped = false;
  if (body.jumpBuffer > 0 && body.coyoteTimer > 0) {
    body.vy = JUMP_SPEED;
    body.grounded = false;
    body.coyoteTimer = 0;
    body.jumpBuffer = 0;
    jumped = true;
  }

  // 2. 水平分段步进 + 3D 碰撞解算（防止高速穿透薄墙）
  const allowAirOverPond = !body.grounded && body.y > 0.16;
  const moveDist = Math.hypot(vx, vz) * clampedDt;
  if (moveDist > 1e-5) {
    const subSteps = Math.max(1, Math.ceil(moveDist / 0.10));
    const sx = (vx * clampedDt) / subSteps;
    const sz = (vz * clampedDt) / subSteps;
    for (let i = 0; i < subSteps; i++) {
      const res = resolveHorizontal3D(body.x + sx, body.z + sz, body.y, allowAirOverPond);
      body.x = res.x;
      body.z = res.z;
    }
  }

  // 3. 竖直重力、起跳顶棚碰头与着陆支撑面检测
  const supportY = supportYAt(body.x, body.z, body.y);
  const ceilingY = getCeilingY(body.x, body.z);

  if (!body.grounded || body.y > supportY + 0.015 || body.vy > 0) {
    body.vy -= GRAVITY * clampedDt;
    body.y += body.vy * clampedDt;

    // 顶棚/屋檐/月洞门拱顶碰头阻挡
    if (body.y + PLAYER_HEIGHT > ceilingY) {
      body.y = Math.max(supportY, ceilingY - PLAYER_HEIGHT);
      if (body.vy > 0) body.vy = 0;
    }

    // 落地检测
    if (body.y <= supportY) {
      body.y = supportY;
      body.vy = 0;
      body.grounded = true;
    } else {
      body.grounded = false;
    }
  } else {
    // 贴地漫步时平滑跟随石阶/连廊/汀步起伏
    body.y = supportY;
    body.vy = 0;
    body.grounded = true;
  }

  // 4. 落地瞬间的锦鲤池安全兜底（若凌空跳进池水中央，轻柔送回最近汀步或池岸）
  if (body.grounded && !isOnSteppingBridge(body.x, body.z) && pointInPond(body.x, body.z)) {
    const safe = resolveHorizontal3D(body.x, body.z, body.y, false);
    body.x = safe.x;
    body.z = safe.z;
    body.y = supportYAt(body.x, body.z, body.y);
  }

  const moved = Math.hypot(body.x - startX, body.z - startZ) > 1e-4;
  return { moved, jumped };
}

/** 兼容旧接口：判断 (x, z) 在地面高度下是否可站立无穿模 */
export function isWalkable(x: number, z: number): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  const gy = groundYAt(x, z);
  const res = resolveHorizontal3D(x, z, gy, false);
  return Math.hypot(res.x - x, res.z - z) < 0.03;
}

/** 兼容旧接口：水平平滑滑动移动 */
export function resolveMove(x: number, z: number, dx: number, dz: number): { x: number; z: number; moved: boolean } {
  const gy = groundYAt(x, z);
  const res = resolveHorizontal3D(x + dx, z + dz, gy, false);
  return { x: res.x, z: res.z, moved: Math.hypot(res.x - x, res.z - z) > 1e-5 };
}
