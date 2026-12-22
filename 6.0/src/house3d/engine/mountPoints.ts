/**
 * 窗位挂载点（world space）与「我的房子」视角预设。
 *
 * 坐标根据 architecture.ts 中的实际几何计算：
 *  - 正房南立面在 z = -4.44（面向 +Z），玻璃窗/门洞中心 y ≈ 1.8~2.0
 *  - 东厢西立面在 x = 4.98（面向 -X），窗/门中心 y ≈ 1.82
 *  - 月洞门影壁在 z = 2.65（正面 z ≈ 2.79，面向 +Z），八角漏窗中心
 *    local (1.82, 1.56) → world (-4.98, 1.56, 2.86)
 *
 * mountId 与 core.js `HOUSE_MOUNTS` / `DEFAULT_MOUNT_IDS` 一一对应。
 */

export interface MountPointDef {
  mountId: string;
  label: string;
  /** 贴花平面中心（world） */
  pos: [number, number, number];
  /** 朝向（贴花法线，指向室外/相机一侧） */
  normal: [number, number, number];
  /** 贴花最大边长（米）；非正方形图片按原比例适配 */
  size: number;
  /** DOM 标记投影锚点（默认 = pos + normal * 0.12）；可单独微调 */
  anchor?: [number, number, number];
  /** 标记相对锚点的屏幕偏移（像素，不随缩放变化） */
  markerOffset?: [number, number];
  area: '正房' | '东厢' | '庭院';
}

export const MOUNT_POINTS: MountPointDef[] = [
  {
    mountId: 'hall_west',
    label: '正房·西书房窗',
    // 西书房大窗的西侧窗格（东侧窗格正好被庭院古树遮挡）
    pos: [-5.72, 1.95, -4.34],
    normal: [0, 0, 1],
    size: 1.18,
    area: '正房',
  },
  {
    mountId: 'hall_center',
    label: '正房·中窗',
    pos: [0.3, 1.95, -4.34],
    normal: [0, 0, 1],
    size: 1.18,
    area: '正房',
  },
  {
    mountId: 'hall_east',
    label: '正房·东暖阁窗',
    // 东暖阁窗最西侧窗格（东侧窗格被东厢屋顶遮挡）；略偏左避开廊柱
    pos: [4.78, 1.9, -4.34],
    normal: [0, 0, 1],
    size: 0.86,
    area: '正房',
  },
  {
    mountId: 'east_north',
    label: '东厢·北窗',
    pos: [4.9, 1.82, -1.1],
    normal: [-1, 0, 0],
    size: 1.18,
    area: '东厢',
  },
  {
    mountId: 'east_middle',
    label: '东厢·茶室窗',
    pos: [4.9, 1.82, 1.75],
    normal: [-1, 0, 0],
    size: 1.2,
    area: '东厢',
  },
  {
    mountId: 'east_south',
    label: '东厢·南窗',
    pos: [4.9, 1.82, 4.6],
    normal: [-1, 0, 0],
    size: 1.18,
    area: '东厢',
  },
  {
    mountId: 'hall_study',
    label: '正房·书房门',
    pos: [-2.4, 1.82, -4.36],
    normal: [0, 0, 1],
    size: 1.22,
    area: '正房',
  },
  {
    mountId: 'hall_living',
    label: '正房·客厅门',
    pos: [3.0, 1.82, -4.36],
    normal: [0, 0, 1],
    size: 1.22,
    area: '正房',
  },
  {
    mountId: 'moon_gate',
    label: '月洞门·影壁',
    pos: [-4.98, 1.56, 2.87],
    normal: [0, 0, 1],
    size: 0.9,
    area: '庭院',
  },
];

export const MOUNT_POINT_MAP: Record<string, MountPointDef> = Object.fromEntries(
  MOUNT_POINTS.map((m) => [m.mountId, m]),
);

/** 默认 6 个窗位（与 core.js DEFAULT_MOUNT_IDS 一致，按默认视角下可见性排序） */
export const DEFAULT_MOUNT_IDS = [
  'hall_study',
  'hall_living',
  'east_north',
  'east_middle',
  'east_south',
  'moon_gate',
];

export interface ViewPreset {
  key: string;
  label: string;
  pos: [number, number, number];
  target: [number, number, number];
}

/**
 * 「我的房子」相机预设。默认视角（house）比原工程的全景更近、略低，
 * 让正房与东厢的窗位在 1440 宽屏上清晰可辨；保留旋转/缩放交互。
 */
export const VIEW_PRESETS: ViewPreset[] = [
  // 默认视角：比原工程全景更近、略低，六处默认窗位（书房门/客厅门/东厢三窗/月洞门影壁）清晰可见
  { key: 'house', label: '全景', pos: [-8.8, 9.4, 15.2], target: [1.4, 1.6, -1.7] },
  // 正房视角：从庭院东侧回望正房，可避开西回廊屋顶与古树，看到西书房窗/中窗/书房门
  { key: 'hall', label: '正房', pos: [3.6, 2.7, 3.0], target: [-1.8, 1.9, -4.4] },
  { key: 'east', label: '东厢', pos: [-4.5, 4.0, 9.0], target: [4.9, 1.8, 1.8] },
  { key: 'moon', label: '月洞门', pos: [-5.8, 3.0, 11.2], target: [-5.7, 1.4, 2.7] },
  { key: 'overview', label: '鸟瞰', pos: [-21.2, 16.8, 22.0], target: [0.25, 1.25, -0.15] },
];

export const VIEW_PRESET_MAP: Record<string, ViewPreset> = Object.fromEntries(
  VIEW_PRESETS.map((v) => [v.key, v]),
);

export const DEFAULT_VIEW = 'house';
