/* ==========================================================================
   沉浸式步行（第一人称）行走区域与碰撞
   --------------------------------------------------------------------------
   简单 2D 碰撞模型：可行走矩形（庭院 / 正房前廊 / 正房室内 / 西回廊 / 东厢廊 /
   东厢室内 / 台阶）+ 阻挡矩形（正房南立面除两处门洞外、东厢西立面除茶室门洞外、
   月洞门墙）+ 池塘扩张多边形 + 少量圆形障碍（古树 / 山石 / 石缸 / 芭蕉）。
   靠"点 + 半径"内缩区域实现，不穿墙、不落水、不出院子。
   ========================================================================== */
import { getPondPolygon2D } from './pondShape';

export const EYE_HEIGHT = 1.6;
/** 进沉浸时的初始位置：庭院池塘南侧，正对正房 */
export const IMMERSIVE_START = { x: 1.05, z: 5.45, yaw: 0, pitch: -0.05 };

interface Rect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

const WALK_RECTS: Rect[] = [
  // 庭院北半（正房前廊 / 西回廊 / 东厢之间；月洞门墙以东）
  { x0: -5.85, x1: 3.42, z0: -2.9, z1: 2.42 },
  // 庭院南半（月洞门墙以东、东厢以南的院落）
  { x0: -3.95, x1: 3.42, z0: 2.3, z1: 8.3 },
  // 正房前廊（室内经书房门 / 客厅门两处门洞进出）
  { x0: -6.65, x1: 7.9, z0: -4.5, z1: -2.78 },
  // 正房室内（书房 + 客厅）
  { x0: -5.95, x1: 7.7, z0: -8.55, z1: -4.35 },
  // 西回廊（北端与正房前廊相连；南端止于月洞门墙前）
  { x0: -7.92, x1: -6.35, z0: -2.95, z1: 2.3 },
  // 东厢台阶 + 西侧廊
  { x0: 3.42, x1: 4.78, z0: 1.45, z1: 3.25 },
  { x0: 3.9, x1: 4.78, z0: -2.95, z1: 5.95 },
  // 东厢茶室门洞过渡
  { x0: 4.6, x1: 5.14, z0: 0.72, z1: 2.78 },
  // 东厢室内（茶室 + 雅室）
  { x0: 5.12, x1: 8.55, z0: -2.3, z1: 5.55 },
];

const WALK_BLOCKERS: Rect[] = [
  // 正房南立面（z≈-4.44）：仅书房门洞 x∈(-3.46,-1.24) 与客厅门洞 x∈(1.9,4.12) 可穿过
  { x0: -6.9, x1: -3.46, z0: -4.56, z1: -4.28 },
  { x0: -1.24, x1: 1.9, z0: -4.56, z1: -4.28 },
  { x0: 4.12, x1: 8.2, z0: -4.56, z1: -4.28 },
  // 东厢西立面（x≈4.98）：仅茶室门洞 z∈(0.72,2.78) 可穿过
  { x0: 4.86, x1: 5.08, z0: -2.7, z1: 0.72 },
  { x0: 4.86, x1: 5.08, z0: 2.78, z1: 6.0 },
  // 月洞门墙（z≈2.62）
  { x0: -9.6, x1: -4.12, z0: 2.4, z1: 2.86 },
];

// 圆形障碍：[x, z, 半径（已含玩家半径）]
const OBSTACLES: Array<[number, number, number]> = [
  [-4.25, -1.75, 0.92], // 庭院古树主干
  [-5.05, -2.35, 0.7], // 书房窗外芭蕉
  [-5.05, 3.65, 0.86], // 月洞门旁太湖石
  [0.05, -2.65, 0.66], // 石缸（正房前）
  [3.25, 4.55, 0.58], // 石缸（南侧）
  [-3.75, -0.95, 0.98], // 太湖石（西北池岸）
  [-4.35, 0.45, 0.78],
  [1.95, -1.15, 0.94],
  [2.52, -0.45, 0.66],
  [1.65, 4.15, 0.64],
];

// 池塘多边形按 1.14 倍外扩（含玩家半径），不可落水
const POND_EXPANDED = (() => {
  const poly = getPondPolygon2D(40);
  const cx = -0.85;
  const cz = 1.35;
  return poly.map((p) => ({ x: cx + (p.x - cx) * 1.14, z: cz + (p.y - cz) * 1.14 }));
})();

function inRect(x: number, z: number, r: Rect): boolean {
  return x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;
}

function inPond(x: number, z: number): boolean {
  const pts = POND_EXPANDED;
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i].x;
    const zi = pts[i].z;
    const xj = pts[j].x;
    const zj = pts[j].z;
    const hit = zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi;
    if (hit) inside = !inside;
  }
  return inside;
}

/** 玩家中心点是否可以站立（x,z 为世界坐标） */
export function isWalkable(x: number, z: number): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  let ok = false;
  for (const r of WALK_RECTS) {
    if (inRect(x, z, r)) {
      ok = true;
      break;
    }
  }
  if (!ok) return false;
  for (const r of WALK_BLOCKERS) if (inRect(x, z, r)) return false;
  if (inPond(x, z)) return false;
  for (const [ox, oz, or] of OBSTACLES) {
    const dx = x - ox;
    const dz = z - oz;
    if (dx * dx + dz * dz < or * or) return false;
  }
  return true;
}

/** 当前位置脚下的地面高度（用于相机视线高度 + 轻微台阶过渡） */
export function groundYAt(x: number, z: number): number {
  // 正房室内
  if (x >= -5.95 && x <= 7.7 && z >= -8.55 && z <= -4.35) return 0.4;
  // 东厢室内
  if (x >= 5.12 && x <= 8.55 && z >= -2.3 && z <= 5.55) return 0.4;
  // 正房前廊 / 东厢廊
  if ((x >= -6.65 && x <= 7.9 && z >= -4.5 && z <= -2.78) || (x >= 3.9 && x <= 4.78 && z >= -2.95 && z <= 5.95)) return 0.36;
  // 西回廊
  if (x >= -7.92 && x <= -6.35 && z >= -2.95 && z <= 2.3) return 0.28;
  // 庭院地面
  return 0.06;
}

/** 带滑动的移动：整步不可走时尝试仅 X 或仅 Z 方向滑动 */
export function resolveMove(x: number, z: number, dx: number, dz: number): { x: number; z: number; moved: boolean } {
  const nx = x + dx;
  const nz = z + dz;
  if (isWalkable(nx, nz)) return { x: nx, z: nz, moved: true };
  if (Math.abs(dx) > 1e-6 && isWalkable(nx, z)) return { x: nx, z, moved: true };
  if (Math.abs(dz) > 1e-6 && isWalkable(x, nz)) return { x, z: nz, moved: true };
  return { x, z, moved: false };
}
