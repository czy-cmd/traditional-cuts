/* ==========================================================================
   纸上生花 · 内容数据（文案与结构由 lead 维护；图片由构建脚本从素材清单注入）
   ========================================================================== */

export const STAGE_DEFS = [
  { key: 'intro', index: 0, label: '开场', short: '序' },
  { key: 'minigames', index: 1, label: '小游戏', short: '玩' },
  { key: 'gallery', index: 2, label: '赏窗花', short: '赏' },
  { key: 'choose', index: 3, label: '选窗花', short: '选' },
  { key: 'trial', index: 4, label: '试贴', short: '贴' },
  { key: 'explain', index: 5, label: '讲解', short: '学' },
  { key: 'cut', index: 6, label: '裁剪', short: '剪' },
  { key: 'end', index: 7, label: '结束', short: '成' },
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
    desc: '圆形团花以一个大“福”字为中心，外圈层层环绕小“福”字，红纸镂空，是春节贴于门窗的典型福字窗花。',
  },
  {
    id: 'f2',
    key: 'f2',
    name: '双喜（囍）',
    meaning: '双喜临门',
    region: '中国民间通用（婚嫁喜花）',
    desc: '大红“囍”字左右对称、笔画方正，是婚嫁时贴于门窗与箱柜的喜花，寓意成双成对、双喜临门。',
  },
  {
    id: 'f3',
    key: 'f3',
    name: '春字团花',
    meaning: '迎春纳福',
    region: '中国民间通用（春节窗花）',
    desc: '圆形团花由内到外层层剪出“春”字，外缘是花瓣形镂空花边，红纸衬金底，是春节应景的“春”字窗花。',
  },
  {
    id: 'f4',
    key: 'f4',
    name: '生肖·猪（福猪）',
    meaning: '诸事顺利',
    region: '中国民间通用（生肖窗花）',
    desc: '红纸剪出的胖猪身上饰以花朵与铜钱纹，憨态可掬；猪在民俗中象征家业兴旺、生活富足。',
  },
  {
    id: 'f5',
    key: 'f5',
    name: '生肖·狗（瑞犬）',
    meaning: '守家旺财',
    region: '中国民间通用（生肖窗花）',
    desc: '瑞犬昂首立于花枝之间，身上饰以花朵与卷草纹，线条流畅；狗在民俗中寓意守家旺财、忠诚吉祥。',
  },
  {
    id: 'f6',
    key: 'f6',
    name: '生肖·马（马到成功）',
    meaning: '马到成功',
    region: '江西九江·瑞昌（瑞昌剪纸）',
    desc: '骏马昂首扬蹄，鬃毛与身躯饰以牡丹、铜钱与花卉纹样，下方衬以盛开的牡丹，寓意马到成功、富贵吉祥。',
  },
  {
    id: 'f7',
    key: 'f7',
    name: '生肖·龙（云龙团花）',
    meaning: '风调雨顺',
    region: '江西九江·瑞昌（瑞昌剪纸）',
    desc: '圆形团花中一条巨龙穿行于祥云之间，龙身鳞片细密，旁有宝珠，是十二生肖中最具气势的龙纹剪纸。',
  },
  {
    id: 'f8',
    key: 'f8',
    name: '花鸟团花',
    meaning: '富贵吉祥',
    region: '江西九江·瑞昌（瑞昌剪纸）',
    desc: '圆形团花中剪出一只冠羽华丽的长尾鸟，立于牡丹花丛之上，花叶层层环绕，是“花鸟”题材的团花窗花。',
  },
  {
    id: 'f9',
    key: 'f9',
    name: '百福图',
    meaning: '百福具臻',
    region: '中国民间通用（福字纹样）',
    desc: '一张红纸上用不同篆体剪出上百个“福”字，排成方阵，上方题“百福图”三字，是福字纹样的集大成之作。',
  },
  {
    id: 'f10',
    key: 'f10',
    name: '榴鱼花果',
    meaning: '多子多福',
    region: '陕西·旬邑（彩贴剪纸）',
    desc: '旬邑彩贴剪纸以多色纸剪贴成形、色彩浓烈；画面中有石榴、鱼、花卉与蝴蝶，寓意多子多福、连年有余。',
  },
];

export const BACKGROUND_META = [
  { key: 'bg1', title: '把窗花贴起来', caption: '刷一层浆糊，把红火贴进窗里' },
  { key: 'bg2', title: '工坊里的剪纸素材', caption: '红纸翻飞，剪刀与花样摆满一桌' },
  { key: 'bg3', title: '剪纸课堂', caption: '非遗进课堂，一把剪刀薪火相传' },
  { key: 'bg4', title: '沈松柏在剪纸', caption: '伏案运剪，指尖自有天地' },
  { key: 'bg5', title: '走进剪纸展厅', caption: '一扇红纸花门，走进剪纸的世界' },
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

export const STORAGE_KEY = 'paperBloom.state.v1';
export const APP_VERSION = '1.0.0';
