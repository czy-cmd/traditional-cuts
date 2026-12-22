/* ==========================================================================
   纸上生花 · 内容数据（文案与结构由 lead 维护；图片由构建脚本从素材清单注入）
   ========================================================================== */

export const STAGE_DEFS = [
  { key: 'intro', index: 0, label: '初识剪纸', short: '1' },
  { key: 'minigames', index: 1, label: '五关小游戏', short: '2' },
  { key: 'gallery', index: 2, label: '赏窗花', short: '3' },
  { key: 'choose', index: 3, label: '选窗花', short: '4' },
  { key: 'trial', index: 4, label: '试贴窗花', short: '5' },
  { key: 'explain', index: 5, label: '五屏讲解', short: '6' },
  { key: 'cut', index: 6, label: '自己剪一张', short: '7' },
  { key: 'end', index: 7, label: '万家灯火', short: '8' },
];

/**
 * 十个固定窗花。
 * image 在 core.js 中由 FLOWER_ASSETS[key] 注入；此处只描述寓意与文案。
 * 文案里的「常见地区」指该纹样在民间常见的流传区域，不是照片拍摄地。
 */
export const FLOWER_CATALOG = [
  {
    id: 'f1',
    key: 'f1',
    name: '福字团花',
    meaning: '福气盈门',
    region: '江西九江·瑞昌（瑞昌剪纸）',
    desc: '大“福”字在中间，外圈围着一圈小“福”字。过年贴门窗上，图个福气满满。',
  },
  {
    id: 'f2',
    key: 'f2',
    name: '双喜（囍）',
    meaning: '双喜临门',
    region: '中国民间通用（婚嫁喜花）',
    desc: '红纸剪的大“囍”字，左右对称。结婚时贴门窗、柜子上。',
  },
  {
    id: 'f3',
    key: 'f3',
    name: '春字团花',
    meaning: '迎春纳福',
    region: '中国民间通用（春节窗花）',
    desc: '层层剪出的“春”字，外圈是花瓣边，春节应景的窗花。',
  },
  {
    id: 'f4',
    key: 'f4',
    name: '生肖·猪（福猪）',
    meaning: '诸事顺利',
    region: '中国民间通用（生肖窗花）',
    desc: '胖乎乎的小猪，身上藏着花和铜钱，盼着日子富足。',
  },
  {
    id: 'f5',
    key: 'f5',
    name: '生肖·狗（瑞犬）',
    meaning: '守家旺财',
    region: '中国民间通用（生肖窗花）',
    desc: '瑞犬站在花枝里，寓意看家守福。',
  },
  {
    id: 'f6',
    key: 'f6',
    name: '生肖·马（马到成功）',
    meaning: '马到成功',
    region: '江西九江·瑞昌（瑞昌剪纸）',
    desc: '骏马配着牡丹和铜钱，图个马到成功。',
  },
  {
    id: 'f7',
    key: 'f7',
    name: '生肖·龙（云龙团花）',
    meaning: '风调雨顺',
    region: '江西九江·瑞昌（瑞昌剪纸）',
    desc: '一条龙在云里穿行，圆团花里最有气势的一张。',
  },
  {
    id: 'f8',
    key: 'f8',
    name: '花鸟团花',
    meaning: '富贵吉祥',
    region: '江西九江·瑞昌（瑞昌剪纸）',
    desc: '长尾鸟落在牡丹丛上，花叶围成一圈。',
  },
  {
    id: 'f9',
    key: 'f9',
    name: '百福图',
    meaning: '百福具臻',
    region: '中国民间通用（福字纹样）',
    desc: '一张红纸上剪了上百个不同写法的“福”字。',
  },
  {
    id: 'f10',
    key: 'f10',
    name: '榴鱼花果',
    meaning: '多子多福',
    region: '陕西·旬邑（彩贴剪纸）',
    desc: '陕西旬邑的彩贴剪纸，有石榴、鱼、花和蝴蝶，颜色很热闹。',
  },
];

export const BACKGROUND_META = [
  { key: 'bg1', title: '平遥老院门', caption: '老院门，灯笼映着春联' },
  { key: 'bg2', title: '老宅红门春联', caption: '红门春联，福字居中' },
  { key: 'bg3', title: '四世一品·古村老宅', caption: '四世一品，春联映着灰砖老墙' },
  { key: 'bg4', title: '奉政第·古村老宅', caption: '奉政第前，灯笼高挂' },
  { key: 'bg5', title: '木格窗上的剪纸', caption: '木格窗里，剪纸成画' },
];

/**
 * 我的房子 3D 窗位挂载点（与 src/house3d/ 引擎的 mountId 一一对应）。
 * 默认 6 个窗位由 DEFAULT_MOUNT_IDS 决定，其余 3 个可通过「添加窗花位」启用。
 */
export const HOUSE_MOUNTS = [
  { mountId: 'hall_west', label: '正房·西书房窗', area: '正房' },
  { mountId: 'hall_center', label: '正房·中窗', area: '正房' },
  { mountId: 'hall_east', label: '正房·东暖阁窗', area: '正房' },
  { mountId: 'east_north', label: '东厢·北窗', area: '东厢' },
  { mountId: 'east_middle', label: '东厢·茶室窗', area: '东厢' },
  { mountId: 'east_south', label: '东厢·南窗', area: '东厢' },
  { mountId: 'hall_study', label: '正房·书房门', area: '正房' },
  { mountId: 'hall_living', label: '正房·客厅门', area: '正房' },
  { mountId: 'moon_gate', label: '月洞门·影壁', area: '庭院' },
];

export const DEFAULT_MOUNT_IDS = [
  'hall_study',
  'hall_living',
  'east_north',
  'east_middle',
  'east_south',
  'moon_gate',
];

export const STORAGE_KEY = 'paperBloom.state.v5';
export const APP_VERSION = '5.0.0';
