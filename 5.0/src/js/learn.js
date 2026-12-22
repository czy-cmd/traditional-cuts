/* ==========================================================================
   纸上生花 · 主游戏流程（阶段 0–5、7 + 阶段 6 裁剪外壳）
   导出：createLearnModule(ctx) → { mount(root, params), unmount() }
   路由：#/learn/intro | minigames | gallery | choose | trial | explain | cut | end
   说明：
   - 所有文案、插画、图标（除 ctx.icon 与目录图片外）均在本地生成，不请求网络。
   - 状态只通过 ctx.update 修改；阶段 4 只写 mainLoop.trialPlacement，不碰 houseSlots。
   - 阶段 6 的裁剪组件来自 ./cut.js 的 createCutter(ctx, options)，本文件只负责外壳。
   ========================================================================== */
import { createCutter, buildFlowerSvg, svgToDataUrl } from './cut.js';
import { LEVEL_REWARDS } from './rewards.js';

const STAGE_KEYS = ['intro', 'minigames', 'gallery', 'choose', 'trial', 'explain', 'cut', 'end'];
const STAGE_FALLBACK = [
  { key: 'intro', index: 0, label: '初识剪纸', short: '1' },
  { key: 'minigames', index: 1, label: '五关小游戏', short: '2' },
  { key: 'gallery', index: 2, label: '赏窗花', short: '3' },
  { key: 'choose', index: 3, label: '选窗花', short: '4' },
  { key: 'trial', index: 4, label: '试贴窗花', short: '5' },
  { key: 'explain', index: 5, label: '五屏讲解', short: '6' },
  { key: 'cut', index: 6, label: '自己剪一张', short: '7' },
  { key: 'end', index: 7, label: '万家灯火', short: '8' },
];

/* 5.12.7 · 8 关关卡：每关导览（比原来多一屏）+ 通关各发 1 枚新窗花 */
const LEVEL_GUIDES = [
  { title: '初识剪纸', lines: ['剪纸不是“剪得细”就好，先看折叠与对称。', '这一关先认三样东西：红纸、剪刀、窗格。', '通关会得到第一枚新窗花：初红·团花。'] },
  { title: '五关小游戏', lines: ['认一认、配对、找对称、选吉祥、排工序，五关连过。', '每题多留一点时间看看纹样，再作答。', '通关奖励：巧手·方胜。'] },
  { title: '赏窗花', lines: ['把十张真实剪纸摄影都看一遍，记下喜欢的纹样。', '想一想：它为什么剪成这样？', '通关奖励：映窗·星辉。'] },
  { title: '选窗花', lines: ['从图鉴里挑 1–5 枚最想贴在窗上的。', '选好的窗花会进入“我的窗花”。', '通关奖励：择吉·祥云。'] },
  { title: '试贴窗花', lines: ['把窗花试贴到窗格上，看看大小与位置。', '试贴不会改动你的房子布置。', '通关奖励：安窗·寒梅。'] },
  { title: '五屏讲解', lines: ['五屏讲解：地区、纹样、寓意、工具与步骤。', '看完再想想自己最喜欢哪一屏。', '通关奖励：明理·清莲。'] },
  { title: '自己剪一张', lines: ['轮到你了：折纸、下剪、完成并保存一张。', '至少剪 3 刀，最多保存 3 张。', '通关奖励：亲剪·蝶影。'] },
  { title: '万家灯火', lines: ['八关走完，把学到的窗花贴进院子。', '万家灯火，总有一盏为你亮着。', '通关奖励：灯火·团圆。'] },
];

const EGG_MOTIFS = ['drop', 'star', 'cloud', 'ingot', 'heart', 'gourd'];

const RED = '#c0392b';
const RED_DEEP = '#9e2a1f';
const PAPER_TONE = '#fbf6ec';

/* ==========================================================================
   一、基础工具
   ========================================================================== */
function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escXml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function clamp(n, min, max) {
  const v = Number(n);
  if (!Number.isFinite(v)) return min;
  return Math.min(max, Math.max(min, v));
}

function svgUri(svg) {
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(String(svg).replace(/\s{2,}/g, ' ').trim());
}

function shuffle(list) {
  const arr = list.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function letterOf(index) {
  return ['A', 'B', 'C', 'D', 'E', 'F'][index] || String(index + 1);
}

/* ==========================================================================
   二、文案（口语、短句；开场故事 80–140 字，结束语 50–90 字）
   ========================================================================== */
const INTRO_COPY = {
  eyebrow: '开场',
  title: '一张红纸，一朵花',
  paragraphs: [
    '老辈人过年，总要往窗上贴点红。一张红纸，折几折，剪几刀，展开就是一朵花。',
    '娶媳妇贴喜花，过寿送寿桃，过年贴窗花，图的就是个吉利、热闹。',
    '小时候我总趴在桌边看奶奶剪，纸屑落在棉袄上，红红的一层。如今轮到自己动手，才知道一朵窗花里有多少讲究。',
  ],
};

const END_COPY = {
  eyebrow: '尾声',
  title: '去贴窗花吧',
  paragraphs: [
    '红纸一折一剪，就成了花。这几天你看了窗花，挑了几枚喜欢的，也亲手剪了自己的那一朵。',
    '去「我的房子」把它们贴上窗吧。灯一亮，屋里就有了年味。',
  ],
  hint: '进度会留着，随时能回来。',
};

const GAME_META = [
  { name: '认一认', short: '认' },
  { name: '配对', short: '配' },
  { name: '找对称', short: '找' },
  { name: '选吉祥', short: '吉' },
  { name: '排工序', short: '序' },
];
const GAME_COUNT = GAME_META.length;
const GALLERY_MIN_VIEWED = 4;

const PAIR_DEFS = [
  { id: 'bat', name: '蝙蝠', meaning: '福', hint: '蝙蝠的「蝠」跟「福」同音。', done: '「蝙蝠」配「福」，对。' },
  { id: 'fish', name: '鱼', meaning: '余', hint: '鱼和「余」同音。', done: '「鱼」配「余」，对。' },
  { id: 'pomegranate', name: '石榴', meaning: '多子', hint: '石榴籽多，配「多子」。', done: '「石榴」配「多子」，对。' },
  { id: 'peach', name: '桃', meaning: '寿', hint: '寿桃配「寿」。', done: '「桃」配「寿」，对。' },
];

/* 第 4 关「选吉祥」：3 道场景题，选项为目录窗花（不显示名字，看照片选） */
const LUCKY_ROUNDS = [
  {
    question: '过年了，想贴一枚带「福」字的窗花。',
    hint: '没选对。找找哪枚上有「福」字。',
    options: ['f1', 'f2', 'f6', 'f10'],
    answer: 'f1',
    success: '对，福字团花。过年贴它。',
  },
  {
    question: '表哥结婚，想贴一枚喜花。',
    hint: '没选对。办喜事，找带「囍」字的。',
    options: ['f2', 'f3', 'f5', 'f8'],
    answer: 'f2',
    success: '对，双喜（囍）。办喜事贴它。',
  },
  {
    question: '家里添了小宝宝，想讨个「多子多福」的彩头。',
    hint: '没选对。找有石榴和鱼的那枚。',
    options: ['f10', 'f7', 'f9', 'f4'],
    answer: 'f10',
    success: '对，榴鱼花果。石榴多子，鱼有余。',
  },
];

/* 第 5 关「排工序」：按 折→画→剪→揭→贴 的顺序点击 */
const ORDER_STEPS = [
  { id: 'fold', name: '折', desc: '折出折痕', mini: 'fold' },
  { id: 'draw', name: '画', desc: '描上花样', mini: 'draw' },
  { id: 'cut', name: '剪', desc: '剪出镂空', mini: 'cut' },
  { id: 'open', name: '揭', desc: '慢慢展开', mini: 'open' },
  { id: 'paste', name: '贴', desc: '贴上窗纸', mini: 'paste' },
];

/* 讲解 5 屏：寓意 / 贴法 / 工序 / 南北 / 纹样 */
const EXPLAIN_SCREENS = [
  {
    id: 'meaning',
    tab: '寓意',
    no: '壹',
    title: '花里有话',
    art: 'motifs',
    paragraphs: [
      '老辈人剪窗花，讲究「图必有意，意必吉祥」。',
      '蝙蝠的「蝠」谐音「福」，鱼跟「余」同音；石榴籽多、寿桃祝寿，铜钱就是「财」。',
    ],
    caption: '谐音 · 象征',
    quiz: {
      question: '鱼在窗花里，通常表示什么？',
      options: ['年年有余', '福气临门', '多子多福', '健康长寿'],
      answer: 0,
      success: '对，鱼和「余」同音，年年有余。',
      hint: '再想想：鱼和「余」同音。',
    },
  },
  {
    id: 'custom',
    tab: '贴法',
    no: '贰',
    title: '贴窗花的讲究',
    art: 'window',
    paragraphs: [
      '窗花多贴在外窗纸上，讲究成双成对、左右对称，取「好事成双」的意思。',
      '腊月扫完尘、糊好新窗纸，年三十前贴上。大红配着白窗纸，屋里立马亮堂。',
    ],
    caption: '成双成对，左右对称',
    quiz: {
      question: '按老讲究，窗花怎么贴合适？',
      options: ['成双成对，左右对称', '只贴一扇窗', '颜色越杂越好', '贴在屋里最暗的角落'],
      answer: 0,
      success: '对，成双成对，左右对称。',
      hint: '再想想：老话讲「好事成双」。',
    },
  },
  {
    id: 'steps',
    tab: '工序',
    no: '叁',
    title: '五步剪出一朵花',
    art: 'steps',
    paragraphs: [
      '剪一张窗花，五步就够：折、画、剪、揭、贴。',
      '折得齐，剪得稳；揭开的时候慢一点，别扯断细处。',
    ],
    caption: '折 · 画 · 剪 · 揭 · 贴',
    quiz: {
      question: '剪完最后一刀，下一步做什么？',
      options: ['轻轻揭开', '直接贴到窗上', '再折回去', '用水泡一泡'],
      answer: 0,
      success: '对，先展开、揭开。慢一点，别扯断。',
      hint: '再想想：剪完要先展开看看。',
    },
  },
  {
    id: 'region',
    tab: '南北',
    no: '肆',
    title: '窗花也分南北',
    art: 'region',
    paragraphs: [
      '北方像陕西、山西、山东一带，窗花造型大、线条粗，红纸一贴，老远就热闹。',
      '南方剪得细，花鸟鱼虫更秀气。各地还有绝活：广东佛山用铜箔衬底，金灿灿的；陕西旬邑把彩纸剪好再拼贴，叫「彩贴剪纸」。',
    ],
    caption: '陕北 · 旬邑 · 佛山',
    quiz: {
      question: '用几种彩纸剪好再拼贴的「彩贴剪纸」，出自哪里？',
      options: ['陕西旬邑', '广东佛山', '江西瑞昌', '江南'],
      answer: 0,
      success: '对，陕西旬邑的彩贴剪纸。',
      hint: '再想想：是陕西的一个县。',
    },
  },
  {
    id: 'pattern',
    tab: '纹样',
    no: '伍',
    title: '怎么看一枚窗花',
    art: 'pattern',
    paragraphs: [
      '先看中间剪的是什么，再看外圈的花边，最后沿中线对折，看看左右是不是一样。',
      '比如「福字团花」，中间一个大「福」，外圈围着一圈小「福」。',
    ],
    caption: '',
    quiz: {
      question: '怎么判断一枚窗花是不是左右对称？',
      options: ['沿中线对折，看两边能否重合', '数一数有几个花瓣', '看颜色多不多', '看它贴得正不正'],
      answer: 0,
      success: '对，沿中线对折，两边能重合就是对称。',
      hint: '再想想：跟折纸的办法一样。',
    },
  },
];

const STEP_DEFS = [
  { no: '壹', name: '折', desc: '对折，折出折痕' },
  { no: '贰', name: '画', desc: '在折好的纸上描样' },
  { no: '叁', name: '剪', desc: '先细后大，剪出镂空' },
  { no: '肆', name: '揭', desc: '慢慢展开，别扯断' },
  { no: '伍', name: '贴', desc: '贴上窗纸，压平' },
];

const MOTIF_DEFS = [
  { icon: 'bat', name: '蝙蝠', mean: '福' },
  { icon: 'fish', name: '鱼', mean: '余' },
  { icon: 'pomegranate', name: '石榴', mean: '多子' },
  { icon: 'peach', name: '桃', mean: '寿' },
  { icon: 'coin', name: '铜钱', mean: '财' },
];

/* ==========================================================================
   三、内联 SVG 插画与纹样（全部本地生成）
   ========================================================================== */

/** 团花：红色圆纸 + 镂空花瓣，围绕 (cx,cy) 半径 r；cut 为镂空处颜色 */
function rosetteMarkup(cx, cy, r, opts = {}) {
  const red = opts.red || RED;
  const cut = opts.cut || PAPER_TONE;
  const petals = Math.max(4, opts.petals || 8);
  const step = 360 / petals;
  const parts = [`<g transform="translate(${cx} ${cy}) scale(${(r / 100).toFixed(4)})">`];
  parts.push(`<circle r="100" fill="${red}"/>`);
  for (let i = 0; i < petals; i++) {
    parts.push(
      `<path d="M0 -95 C 15 -80 17 -58 0 -38 C -17 -58 -15 -80 0 -95 Z" fill="${cut}" transform="rotate(${(i * step).toFixed(2)})"/>`,
    );
  }
  for (let i = 0; i < petals; i++) {
    parts.push(
      `<ellipse cx="0" cy="-27" rx="4.6" ry="7" fill="${cut}" transform="rotate(${(i * step + step / 2).toFixed(2)})"/>`,
    );
  }
  parts.push(`<circle r="13" fill="${cut}"/>`);
  parts.push(`<circle r="6.5" fill="${red}"/>`);
  parts.push('</g>');
  return parts.join('');
}

/** 开场/尾声的淡化剪纸背景（透明底 + 红色团花，由 CSS 降低透明度） */
function paperCutBackdropSvg(seed = 0) {
  const petals = seed % 2 ? 10 : 8;
  const parts = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800">'];
  parts.push(`<circle cx="400" cy="400" r="364" fill="none" stroke="${RED}" stroke-width="7"/>`);
  parts.push(
    `<circle cx="400" cy="400" r="344" fill="none" stroke="${RED}" stroke-width="3" stroke-dasharray="2 15" stroke-linecap="round"/>`,
  );
  for (let i = 0; i < 8; i++) {
    const a = ((i * 45 - 90) * Math.PI) / 180;
    const x = 400 + Math.cos(a) * 372;
    const y = 400 + Math.sin(a) * 372;
    parts.push(rosetteMarkup(x, y, 34, { petals: 6, red: RED, cut: '#f7f3ea' }));
  }
  parts.push(rosetteMarkup(400, 400, 262, { petals, red: RED, cut: '#f7f3ea' }));
  parts.push('</svg>');
  return svgUri(parts.join(''));
}

/** 目录图片的兜底剪纸（透明底团花 + 寓意字），图片加载失败时使用 */
function catalogFallbackSvg(flower, seed = 0) {
  const raw = String((flower && (flower.meaning || flower.name)) || '花').replace(/[「」\s·]/g, '');
  const char = raw.slice(0, 2) || '花';
  const petals = [8, 10, 6, 8, 12][seed % 5];
  const fontSize = char.length > 1 ? 27 : 38;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">` +
    rosetteMarkup(100, 100, 96, { petals, red: RED, cut: PAPER_TONE }) +
    `<circle cx="100" cy="100" r="33" fill="${PAPER_TONE}"/>` +
    `<text x="100" y="101" text-anchor="middle" dominant-baseline="central" font-family="Songti SC, STSong, SimSun, serif" font-weight="700" font-size="${fontSize}" fill="${RED}">${escXml(char)}</text>` +
    `</svg>`;
  return svgUri(svg);
}

/* ---------- 小游戏「认一认」的三张干扰图（水墨 / 水彩 / 蜡笔，均非剪纸） ---------- */
function inkLandscapeSvg() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">
    <defs>
      <linearGradient id="inkSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4efe3"/><stop offset="1" stop-color="#e7dfcd"/></linearGradient>
      <radialGradient id="inkSun" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#dd8a63"/><stop offset="1" stop-color="#c45a3c"/></radialGradient>
    </defs>
    <rect width="400" height="400" fill="url(#inkSky)"/>
    <circle cx="296" cy="102" r="38" fill="url(#inkSun)" opacity=".82"/>
    <path d="M0 258 C 44 212 82 200 116 224 C 148 180 196 168 232 204 C 262 184 300 190 330 220 C 356 208 382 212 400 228 L400 400 L0 400 Z" fill="#9a9286" opacity=".42"/>
    <path d="M0 300 C 46 268 90 262 128 284 C 170 248 220 246 258 274 C 300 258 352 268 400 296 L400 400 L0 400 Z" fill="#6f685f" opacity=".55"/>
    <path d="M0 342 C 60 322 104 330 144 344 C 196 324 250 330 292 346 C 332 334 372 338 400 350 L400 400 L0 400 Z" fill="#4a4540" opacity=".62"/>
    <g fill="#f4efe3" opacity=".55"><ellipse cx="120" cy="272" rx="96" ry="13"/><ellipse cx="300" cy="300" rx="110" ry="12"/><ellipse cx="210" cy="334" rx="150" ry="10"/></g>
    <g stroke="#3c3833" stroke-linecap="round" fill="none"><path d="M66 336 C 68 288 64 250 72 214" stroke-width="7"/><path d="M70 244 C 54 236 42 234 30 238" stroke-width="4"/><path d="M70 274 C 88 264 102 262 116 268" stroke-width="4"/><path d="M68 302 C 50 296 38 298 28 304" stroke-width="4"/></g>
    <g fill="#3c3833" opacity=".78"><ellipse cx="72" cy="204" rx="24" ry="10"/><ellipse cx="42" cy="230" rx="22" ry="9"/><ellipse cx="106" cy="260" rx="24" ry="9"/><ellipse cx="36" cy="298" rx="22" ry="9"/><ellipse cx="84" cy="190" rx="16" ry="7"/></g>
    <g fill="#3c3833"><path d="M232 342 C 250 350 286 350 304 342 C 296 356 244 356 232 342 Z"/><path d="M258 340 C 258 330 262 324 266 322 L 266 340 Z"/><path d="M270 340 C 272 330 278 326 284 326 C 280 332 278 336 278 340 Z"/></g>
    <g stroke="#4a4540" stroke-width="2.4" fill="none" stroke-linecap="round"><path d="M150 116 C 156 110 162 110 166 116 C 170 110 176 110 182 116"/><path d="M196 92 C 201 87 206 87 210 92 C 214 87 219 87 224 92"/><path d="M118 90 C 122 86 126 86 130 90 C 134 86 138 86 142 90"/></g>
    <rect x="330" y="330" width="34" height="34" rx="5" fill="#b5402f" opacity=".88"/>
    <text x="347" y="353" text-anchor="middle" font-family="Songti SC, STSong, SimSun, serif" font-size="19" fill="#f7efe2" font-weight="700">墨</text>
  </svg>`;
  return svgUri(svg);
}

function watercolorSvg() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">
    <defs>
      <filter id="wcBlur" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="8"/></filter>
      <radialGradient id="wcBg" cx="46%" cy="38%" r="78%"><stop offset="0" stop-color="#fdfaf3"/><stop offset="1" stop-color="#f2ecdf"/></radialGradient>
      <radialGradient id="wcPink" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#ee8f90" stop-opacity=".95"/><stop offset=".68" stop-color="#f6b3ac" stop-opacity=".6"/><stop offset="1" stop-color="#f7b9b0" stop-opacity="0"/></radialGradient>
      <radialGradient id="wcYellow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#f4cf74" stop-opacity=".95"/><stop offset="1" stop-color="#f6d47f" stop-opacity="0"/></radialGradient>
      <radialGradient id="wcBlue" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#8fbdd6" stop-opacity=".85"/><stop offset="1" stop-color="#9cc4d8" stop-opacity="0"/></radialGradient>
      <radialGradient id="wcGreen" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#93bd8d" stop-opacity=".9"/><stop offset="1" stop-color="#9fc79a" stop-opacity="0"/></radialGradient>
    </defs>
    <rect width="400" height="400" fill="url(#wcBg)"/>
    <circle cx="112" cy="112" r="104" fill="url(#wcBlue)"/>
    <circle cx="306" cy="126" r="92" fill="url(#wcYellow)"/>
    <circle cx="286" cy="304" r="112" fill="url(#wcGreen)"/>
    <circle cx="104" cy="306" r="98" fill="url(#wcPink)"/>
    <g fill="none" stroke="#7da57c" stroke-width="7" stroke-linecap="round" opacity=".8"><path d="M198 336 C 194 284 200 238 198 190"/><path d="M198 266 C 170 250 146 240 130 216"/><path d="M198 242 C 226 234 250 224 270 206"/></g>
    <g filter="url(#wcBlur)" opacity=".92">
      <circle cx="198" cy="160" r="38" fill="url(#wcPink)"/>
      <circle cx="168" cy="130" r="25" fill="url(#wcYellow)"/>
      <circle cx="230" cy="130" r="25" fill="url(#wcBlue)"/>
    </g>
    <g fill="none" stroke="#e58f8f" stroke-width="5" opacity=".85"><circle cx="198" cy="164" r="19"/></g>
    <circle cx="198" cy="164" r="8" fill="#f4cf74"/>
    <g opacity=".85"><ellipse cx="96" cy="356" rx="14" ry="9" fill="#f2a7a0"/><ellipse cx="332" cy="356" rx="11" ry="7" fill="#f4c3b8"/><ellipse cx="298" cy="96" rx="9" ry="6" fill="#f6d47f"/></g>
    <text x="340" y="376" text-anchor="end" font-family="KaiTi, STKaiti, Songti SC, serif" font-size="21" fill="#8a7a68" opacity=".85">水彩 · 春</text>
  </svg>`;
  return svgUri(svg);
}

function crayonSvg() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">
    <rect width="400" height="400" fill="#fdfaf1"/>
    <g stroke-linecap="round" fill="none">
      <circle cx="92" cy="92" r="38" fill="#f7c948" stroke="#f0a02a" stroke-width="9"/>
      <g stroke="#f0a02a" stroke-width="9"><path d="M92 30V10"/><path d="M92 154V174"/><path d="M30 92H10"/><path d="M154 92H174"/><path d="M48 48 33 33"/><path d="M136 48 151 33"/><path d="M48 136 33 151"/><path d="M136 136 151 151"/></g>
      <path d="M196 300 L 196 200 L 270 148 L 344 200 L 344 300 Z" fill="#f3b98a" stroke="#c56a3d" stroke-width="10"/>
      <path d="M180 214 L 270 144 L 360 214" stroke="#b04a3a" stroke-width="12"/>
      <rect x="240" y="238" width="46" height="62" fill="#a96a4a" stroke="#7c4a30" stroke-width="8"/>
      <rect x="208" y="216" width="30" height="30" fill="#8ec5df" stroke="#4a90b8" stroke-width="7"/>
      <rect x="302" y="216" width="30" height="30" fill="#8ec5df" stroke="#4a90b8" stroke-width="7"/>
      <g stroke="#5fae62" stroke-width="10"><path d="M40 340 C 60 314 78 310 96 320"/><path d="M74 356 C 92 330 114 326 132 334"/><path d="M330 348 C 344 322 364 318 382 326"/><path d="M300 360 C 316 340 336 336 354 344"/></g>
      <g stroke="#e8899b" stroke-width="9"><path d="M150 356V318"/><path d="M150 330 C 134 322 128 330 132 340"/><path d="M150 330 C 166 322 172 330 168 340"/></g>
      <circle cx="150" cy="308" r="14" fill="#f6c7d0" stroke="#e8899b" stroke-width="8"/>
      <circle cx="286" cy="366" r="11" fill="#c9b6ea" stroke="#8f78c9" stroke-width="7"/>
      <circle cx="110" cy="200" r="9" fill="#f7c948" stroke="#f0a02a" stroke-width="6"/>
    </g>
    <text x="356" y="376" text-anchor="end" font-family="KaiTi, STKaiti, Songti SC, serif" font-size="20" fill="#a08a70" opacity=".9">蜡笔 · 我的家</text>
  </svg>`;
  return svgUri(svg);
}

/* ---------- 纹样小图标（80×80，红纸剪影 + 镂空） ---------- */
function motifIconSvg(kind) {
  const cut = PAPER_TONE;
  let body = '';
  if (kind === 'bat') {
    body =
      `<g fill="${RED}">` +
      `<ellipse cx="40" cy="42" rx="6.6" ry="9.8"/>` +
      `<circle cx="40" cy="30.5" r="6"/>` +
      `<path d="M35.4 26.8 34.2 20.4 38.8 24.4 Z"/>` +
      `<path d="M44.6 26.8 45.8 20.4 41.2 24.4 Z"/>` +
      `<path d="M36.6 37 C 30 29 21 25.6 10 27.4 C 13.6 31.6 14.6 36 12.6 40.6 C 17 39 21.6 40.6 24.6 43.6 C 26 47.6 28.6 49.6 32 49.2 C 34.6 47 36 44.4 36.6 42 Z"/>` +
      `<path d="M43.4 37 C 50 29 59 25.6 70 27.4 C 66.4 31.6 65.4 36 67.4 40.6 C 63 39 58.4 40.6 55.4 43.6 C 54 47.6 51.4 49.6 48 49.2 C 45.4 47 44 44.4 43.4 42 Z"/>` +
      `</g>` +
      `<g fill="${cut}"><circle cx="23" cy="33.6" r="2.3"/><circle cx="57" cy="33.6" r="2.3"/><circle cx="28.6" cy="40.6" r="1.7"/><circle cx="51.4" cy="40.6" r="1.7"/><path d="M40 36 42.6 40.4 40 44.8 37.4 40.4 Z"/></g>`;
  } else if (kind === 'fish') {
    body =
      `<g fill="${RED}">` +
      `<path d="M8 41 C 14 28 30 24 44 30 C 49 32 53 34 57 33 C 62 30 68 27 75 26 C 71.6 33 71.6 48 75 55 C 68 53 62 49 57 46 C 53 46 49 48 44 51 C 30 57 14 53 8 41 Z"/>` +
      `<path d="M28 29 C 32 20 42 17 49 20 C 45 23 43 27 43 32 Z"/>` +
      `<path d="M27 53 C 32 62 42 64 49 60 C 45 57 43 53 43 50 Z"/>` +
      `</g>` +
      `<g fill="${cut}"><circle cx="17" cy="39" r="2.5"/><path d="M24 34 C 21 38 21 44 24 48" fill="none" stroke="${cut}" stroke-width="2.1" stroke-linecap="round"/><circle cx="35" cy="37" r="1.8"/><circle cx="35" cy="45" r="1.8"/><circle cx="43" cy="41" r="1.6"/></g>` +
      `<circle cx="17" cy="39" r="1" fill="${RED}"/>`;
  } else if (kind === 'pomegranate') {
    body =
      `<g fill="${RED}">` +
      `<path d="M40 24 C 54 24 63 34 63 46 C 63 59 53 68 40 68 C 27 68 17 59 17 46 C 17 34 26 24 40 24 Z"/>` +
      `<path d="M33 25 30 14 36 19 40 11 44 19 50 14 47 25 Z"/>` +
      `<path d="M60 31 C 68 23 74 21 77 15 C 70 17 63 20 57 27 Z"/>` +
      `</g>` +
      `<g fill="${cut}"><circle cx="32" cy="40" r="3.3"/><circle cx="42" cy="37" r="3.3"/><circle cx="50" cy="44" r="3"/><circle cx="36" cy="50" r="3.3"/><circle cx="46" cy="53" r="3"/><circle cx="27" cy="50" r="2.4"/></g>`;
  } else if (kind === 'peach') {
    body =
      `<g fill="${RED}">` +
      `<path d="M40 22 C 52 14 68 22 68 39 C 68 55 53 67 40 71 C 27 67 12 55 12 39 C 12 22 28 14 40 22 Z"/>` +
      `<path d="M43 22 C 50 11 62 9 72 11 C 67 21 56 28 45 28 Z"/>` +
      `</g>` +
      `<g fill="none" stroke="${cut}" stroke-width="2.6" stroke-linecap="round"><path d="M26 36 C 26 47 32 56 40 61"/></g>` +
      `<circle cx="50" cy="44" r="2.2" fill="${cut}"/>`;
  } else if (kind === 'coin') {
    body =
      `<circle cx="40" cy="40" r="28" fill="${RED}"/>` +
      `<circle cx="40" cy="40" r="21" fill="${cut}"/>` +
      `<circle cx="40" cy="40" r="16.5" fill="${RED}"/>` +
      `<rect x="33.5" y="33.5" width="13" height="13" rx="2" fill="${cut}"/>`;
  }
  return `<svg class="learn-motif-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80" aria-hidden="true" focusable="false">${body}</svg>`;
}

function motifSvg(kind) {
  return motifIconSvg(kind);
}

/* ---------- 小游戏「找对称」的四张候选图 ---------- */
function symmetryTileSvg(content) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">
    <rect width="400" height="400" fill="${PAPER_TONE}"/>
    <g stroke="#8b5a2b" stroke-opacity=".08" stroke-width="2"><path d="M0 100H400M0 200H400M0 300H400M100 0V400M200 0V400M300 0V400"/></g>
    <rect x="10" y="10" width="380" height="380" rx="18" fill="none" stroke="#8b5a2b" stroke-opacity=".16" stroke-width="2"/>
    ${content}
  </svg>`;
  return svgUri(svg);
}

function symmetryRosetteSvg() {
  return symmetryTileSvg(rosetteMarkup(200, 200, 152, { petals: 8, red: RED, cut: PAPER_TONE }));
}

function symmetryBranchSvg() {
  const cut = PAPER_TONE;
  const bloom = (x, y, r) => {
    let s = `<g transform="translate(${x} ${y})">`;
    for (let i = 0; i < 5; i++) {
      s += `<ellipse cx="0" cy="${(-r * 0.6).toFixed(1)}" rx="${(r * 0.44).toFixed(1)}" ry="${(r * 0.56).toFixed(1)}" fill="${RED}" transform="rotate(${i * 72})"/>`;
    }
    s += `<circle r="${(r * 0.34).toFixed(1)}" fill="${cut}"/><circle r="${(r * 0.12).toFixed(1)}" fill="${RED}"/></g>`;
    return s;
  };
  const leaf = (x, y, rot, len = 28) =>
    `<ellipse cx="${x}" cy="${y}" rx="${len}" ry="${(len * 0.42).toFixed(1)}" fill="${RED}" transform="rotate(${rot} ${x} ${y})"/>`;
  let s = `<g stroke="${RED}" fill="none" stroke-linecap="round">`;
  s += `<path d="M192 360 C 178 312 200 280 186 240 C 172 198 198 160 236 132" stroke-width="11"/>`;
  s += `<path d="M186 246 C 160 228 138 210 120 196" stroke-width="8"/>`;
  s += `<path d="M184 294 C 156 294 130 284 112 268" stroke-width="8"/>`;
  s += `<path d="M218 156 C 244 148 268 152 290 166" stroke-width="8"/>`;
  s += `<path d="M198 192 C 182 172 168 160 150 152" stroke-width="7"/>`;
  s += `</g>`;
  s += leaf(262, 190, 28, 24) + leaf(300, 205, 40, 24) + leaf(282, 244, 62, 22) + leaf(258, 262, 50, 20);
  s += leaf(140, 248, -34, 20) + leaf(150, 322, -40, 20) + leaf(238, 310, 40, 20);
  s += bloom(120, 196, 30) + bloom(112, 268, 24) + bloom(150, 150, 26);
  s += bloom(290, 166, 26);
  s += `<circle cx="244" cy="104" r="9" fill="${RED}"/>`;
  return symmetryTileSvg(s);
}

function symmetryButterflySvg() {
  const cut = PAPER_TONE;
  let s = '';
  s += `<g fill="none" stroke="${RED}" stroke-width="6" stroke-linecap="round"><path d="M193 138 C 180 116 166 108 152 110"/><path d="M207 138 C 220 116 234 108 248 110"/></g>`;
  s += `<path d="M192 180 C 162 128 100 118 78 158 C 60 192 88 222 126 226 C 154 229 178 224 196 212 Z" fill="${RED}"/>`;
  s += `<path d="M196 226 C 168 246 126 276 108 258 C 94 242 112 220 152 214 Z" fill="${RED}"/>`;
  s += `<path d="M208 180 C 228 150 266 146 282 170 C 294 190 276 210 244 214 C 226 216 214 208 208 200 Z" fill="${RED}"/>`;
  s += `<path d="M208 218 C 224 230 246 244 252 230 C 256 218 238 210 214 208 Z" fill="${RED}"/>`;
  s += `<ellipse cx="200" cy="204" rx="12" ry="56" fill="${RED}"/>`;
  s += `<circle cx="200" cy="142" r="13" fill="${RED}"/>`;
  s += `<circle cx="122" cy="168" r="11" fill="${cut}"/><circle cx="104" cy="196" r="8" fill="${cut}"/><circle cx="150" cy="204" r="9" fill="${cut}"/>`;
  s += `<circle cx="252" cy="182" r="7" fill="${cut}"/>`;
  s += `<g fill="${cut}"><circle cx="200" cy="176" r="4"/><circle cx="200" cy="200" r="4"/><circle cx="200" cy="224" r="4"/><circle cx="200" cy="246" r="4"/></g>`;
  return symmetryTileSvg(s);
}

function symmetryFishSvg() {
  const cut = PAPER_TONE;
  let s = '';
  s += `<g fill="none" stroke="${RED}" stroke-width="6"><circle cx="58" cy="150" r="11"/><circle cx="42" cy="190" r="7"/><circle cx="68" cy="118" r="6"/></g>`;
  s += `<path d="M74 218 C 96 172 156 158 206 180 C 222 188 234 194 246 190 C 262 180 284 168 310 164 C 300 190 300 234 310 260 C 284 256 262 244 246 234 C 234 230 222 234 206 242 C 156 264 96 254 74 218 Z" fill="${RED}"/>`;
  s += `<path d="M160 166 C 172 142 198 132 220 140 C 210 152 206 166 208 180 Z" fill="${RED}"/>`;
  s += `<path d="M158 258 C 174 276 200 282 220 274 C 210 264 204 252 204 242 Z" fill="${RED}"/>`;
  s += `<circle cx="112" cy="206" r="9" fill="${cut}"/><circle cx="112" cy="206" r="3.5" fill="${RED}"/>`;
  s += `<path d="M136 190 C 126 204 126 220 136 236" fill="none" stroke="${cut}" stroke-width="6" stroke-linecap="round"/>`;
  s += `<g fill="${cut}"><circle cx="164" cy="198" r="5"/><circle cx="182" cy="212" r="5"/><circle cx="164" cy="226" r="5"/><circle cx="202" cy="200" r="4.5"/><circle cx="202" cy="224" r="4.5"/><circle cx="224" cy="212" r="4"/></g>`;
  s += `<path d="M276 190 C 284 198 284 226 276 236" fill="none" stroke="${cut}" stroke-width="5" stroke-linecap="round"/>`;
  s += `<g fill="none" stroke="${RED}" stroke-width="6" stroke-linecap="round"><path d="M96 318 C 128 304 160 332 192 318"/><path d="M208 332 C 240 318 272 346 304 332"/></g>`;
  return symmetryTileSvg(s);
}

/* ---------- 阶段 5 配图：双窗贴花（成双成对、左右对称） ---------- */
function explainWindowSvg() {
  const paper = '#fbf4e2';
  const rosette = rosetteMarkup(0, 0, 68, { petals: 8, red: RED, cut: paper });
  return `<svg class="learn-expwin" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 520 360" role="img" aria-label="两扇对称的木格窗上，各贴着一朵左右对称的红色团花">
    <defs>
      <linearGradient id="learnExpWinWall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f6efdf"/><stop offset="1" stop-color="#eadfc8"/></linearGradient>
      <linearGradient id="learnExpWinWood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8a5a3a"/><stop offset="1" stop-color="#6b4530"/></linearGradient>
    </defs>
    <rect width="520" height="360" rx="18" fill="url(#learnExpWinWall)"/>
    <g stroke="#cbb693" stroke-width="2" opacity=".6"><path d="M0 302H520"/><path d="M0 326H520"/></g>
    <g>
      <rect x="46" y="42" width="428" height="252" rx="8" fill="url(#learnExpWinWood)"/>
      <rect x="66" y="62" width="174" height="212" rx="4" fill="${paper}"/>
      <rect x="280" y="62" width="174" height="212" rx="4" fill="${paper}"/>
      <g stroke="#8a5a3a" stroke-width="4" opacity=".32"><path d="M66 168H240M280 168H454M153 62V274M367 62V274"/></g>
      <rect x="240" y="42" width="40" height="252" fill="url(#learnExpWinWood)"/>
      <rect x="46" y="42" width="428" height="252" rx="8" fill="none" stroke="#5b3a28" stroke-width="6"/>
      <rect x="40" y="286" width="440" height="16" rx="5" fill="#6b4530"/>
      <g transform="translate(153 168)">${rosette}</g>
      <g transform="translate(367 168)">${rosette}</g>
      <g transform="translate(260 168) rotate(45)"><rect x="-22" y="-22" width="44" height="44" rx="4" fill="${RED}"/><rect x="-13" y="-13" width="26" height="26" rx="2" fill="none" stroke="#f3d9a4" stroke-width="2.5"/></g>
      <text x="260" y="168" text-anchor="middle" dominant-baseline="central" font-family="Songti SC, STSong, SimSun, serif" font-weight="700" font-size="21" fill="#f8e8c8" transform="rotate(45 260 168)">福</text>
    </g>
    <g fill="#c8a879" opacity=".9"><circle cx="30" cy="30" r="5"/><circle cx="490" cy="30" r="5"/><circle cx="30" cy="330" r="5"/><circle cx="490" cy="330" r="5"/></g>
  </svg>`;
}

/* ---------- 阶段 5 配图：南北流派（陕北 / 旬邑彩贴 / 佛山铜衬） ---------- */
function explainRegionSvg() {
  const tile = (x, inner, label, sub) =>
    `<g>` +
    `<rect x="${x}" y="18" width="158" height="246" rx="16" fill="#fbf6ec" stroke="#e2d5bf" stroke-width="2"/>` +
    `${inner}` +
    `<text x="${x + 79}" y="216" text-anchor="middle" font-family="Songti SC, STSong, SimSun, serif" font-size="16" font-weight="700" fill="#3b332c" letter-spacing="2">${label}</text>` +
    `<text x="${x + 79}" y="236" text-anchor="middle" font-family="PingFang SC, Microsoft YaHei, sans-serif" font-size="11" fill="#8a7a68" letter-spacing="1">${sub}</text>` +
    `</g>`;
  const north =
    `<circle cx="95" cy="112" r="58" fill="none" stroke="#c0392b" stroke-width="6" opacity=".9"/>` +
    rosetteMarkup(95, 112, 46, { petals: 6, red: RED, cut: '#fbf6ec' }) +
    `<path d="M40 64 C 52 44 74 40 88 46 C 74 54 66 66 62 82 Z" fill="${RED}"/>` +
    `<path d="M150 64 C 138 44 116 40 102 46 C 116 54 124 66 128 82 Z" fill="${RED}"/>`;
  const xunyi =
    `<ellipse cx="224" cy="98" rx="17" ry="8" fill="#69a35f" transform="rotate(-32 224 98)"/>` +
    `<ellipse cx="296" cy="96" rx="17" ry="8" fill="#69a35f" transform="rotate(30 296 96)"/>` +
    `<ellipse cx="236" cy="162" rx="15" ry="7" fill="#69a35f" transform="rotate(-24 236 162)"/>` +
    `<ellipse cx="300" cy="160" rx="15" ry="7" fill="#69a35f" transform="rotate(24 300 160)"/>` +
    `<g transform="translate(260 100)">` +
    ['#e0564a', '#f0a43c', '#e26a8c', '#7a6fc4', '#e0564a', '#f0a43c']
      .map((c, i) => `<ellipse cx="0" cy="-18" rx="10" ry="13" fill="${c}" transform="rotate(${i * 60})"/>`)
      .join('') +
    `<circle r="9" fill="#f6d36b"/></g>` +
    `<g transform="translate(0 6)">` +
    `<path d="M232 160 C 240 146 258 146 268 156 C 274 162 278 164 284 162 C 290 160 296 158 302 158 C 299 166 299 176 302 184 C 296 182 290 176 284 174 C 278 174 274 178 268 184 C 258 194 240 192 232 178 Z" fill="#e07a3f"/>` +
    `<circle cx="243" cy="166" r="2.6" fill="#fbf6ec"/>` +
    `<path d="M252 162 C 250 168 250 174 253 178" fill="none" stroke="#fbf6ec" stroke-width="2" stroke-linecap="round"/>` +
    `</g>` +
    `<g fill="#7a6fc4"><circle cx="302" cy="104" r="6"/><circle cx="318" cy="94" r="5"/><circle cx="318" cy="114" r="5"/><circle cx="300" cy="124" r="4"/></g>`;
  const foshan =
    `<rect x="374" y="34" width="138" height="160" rx="10" fill="#e9d5a3"/>` +
    `<circle cx="443" cy="112" r="58" fill="none" stroke="#b8863b" stroke-width="5"/>` +
    rosetteMarkup(443, 112, 48, { petals: 8, red: '#a52e22', cut: '#e9d5a3' }) +
    `<circle cx="443" cy="112" r="15" fill="#f6e7c2"/>` +
    `<g fill="#b8863b"><circle cx="382" cy="42" r="3.4"/><circle cx="504" cy="42" r="3.4"/><circle cx="382" cy="186" r="3.4"/><circle cx="504" cy="186" r="3.4"/></g>`;
  return `<svg class="learn-region-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 540 280" role="img" aria-label="三枚不同地方的窗花：陕北的大红团花、旬邑的彩色拼贴剪纸、佛山的铜金衬底剪纸">` +
    `<rect width="540" height="280" rx="16" fill="#f6efdf"/>` +
    tile(16, north, '陕北', '大红 · 粗犷') +
    tile(191, xunyi, '旬邑', '彩贴 · 拼色') +
    tile(366, foshan, '佛山', '铜衬 · 金灿') +
    `</svg>`;
}

/* ---------- 阶段 5 配图：怎么看一枚窗花（中心 / 外圈 / 中线） ---------- */
function explainAnatomySvg() {
  const cx = 172;
  const cy = 162;
  const r = 104;
  const badge = (x, y, n) =>
    `<circle cx="${x}" cy="${y}" r="15" fill="#fffdf8" stroke="${RED}" stroke-width="2.4"/>` +
    `<text x="${x}" y="${y + 5}" text-anchor="middle" font-family="Songti SC, STSong, SimSun, serif" font-size="14" font-weight="700" fill="${RED}">${n}</text>`;
  return `<svg class="learn-anatomy-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 540 320" role="img" aria-label="一枚团花窗花：中间是主角，外圈是花边，沿中线对折可以看左右是否一样">` +
    `<defs><radialGradient id="learnAnatomyBg" cx="46%" cy="40%" r="74%"><stop offset="0" stop-color="#fffdf8"/><stop offset="1" stop-color="#f1e7d4"/></radialGradient></defs>` +
    `<rect width="540" height="320" rx="16" fill="url(#learnAnatomyBg)"/>` +
    `<g fill="#8b5a2b" opacity=".55"><circle cx="34" cy="34" r="4"/><circle cx="506" cy="34" r="4"/><circle cx="34" cy="286" r="4"/><circle cx="506" cy="286" r="4"/></g>` +
    `<g stroke="${RED}" stroke-width="2.4" stroke-dasharray="7 7" stroke-linecap="round"><path d="M${cx} 40V288"/></g>` +
    rosetteMarkup(cx, cy, r, { petals: 8, red: RED, cut: '#f7f1e4' }) +
    badge(cx, cy, '1') +
    badge(cx, cy - 66, '2') +
    badge(cx, 40, '3') +
    `<g font-family="Songti SC, STSong, SimSun, serif">` +
    `<text x="326" y="112" font-size="21" font-weight="700" fill="#3b332c">① 中心</text>` +
    `<text x="328" y="136" font-size="12.5" fill="#8a7a68" font-family="PingFang SC, Microsoft YaHei, sans-serif">先看剪的是什么</text>` +
    `<text x="326" y="188" font-size="21" font-weight="700" fill="#3b332c">② 外圈</text>` +
    `<text x="328" y="212" font-size="12.5" fill="#8a7a68" font-family="PingFang SC, Microsoft YaHei, sans-serif">再看花边</text>` +
    `<text x="326" y="262" font-size="21" font-weight="700" fill="#3b332c">③ 中线</text>` +
    `<text x="328" y="286" font-size="12.5" fill="#8a7a68" font-family="PingFang SC, Microsoft YaHei, sans-serif">对折看左右</text>` +
    `</g>` +
    `</svg>`;
}

/* ---------- 阶段 5 配图：五步工序小图（96×96，内联） ---------- */
function stepMiniSvg(kind) {
  const cut = PAPER_TONE;
  const gold = '#8b5a2b';
  let body = '';
  if (kind === 'fold') {
    body =
      `<rect x="20" y="24" width="54" height="54" rx="5" fill="${RED}"/>` +
      `<g stroke="${cut}" stroke-width="2.4" stroke-dasharray="5 5" opacity=".9"><path d="M47 24V78M20 51H74"/><path d="M20 24 47 51 74 78" opacity=".45"/></g>` +
      `<path d="M62 24 78 24 78 40 Z" fill="#a52e22"/>` +
      `<path d="M62 24 78 40" stroke="${cut}" stroke-width="2" opacity=".7"/>` +
      `<path d="M80 30 C 88 38 88 46 80 54" fill="none" stroke="${gold}" stroke-width="3" stroke-linecap="round"/><path d="M80 54 76 48M80 54 86 49" fill="none" stroke="${gold}" stroke-width="3" stroke-linecap="round"/>`;
  } else if (kind === 'draw') {
    body =
      `<path d="M47 16 82 76 12 76 Z" fill="${RED}"/>` +
      `<g fill="none" stroke="${cut}" stroke-width="3.4" stroke-linecap="round"><path d="M47 34 C 56 42 39 48 47 56 C 52 61 45 66 40 72"/><path d="M47 34 C 58 36 62 46 56 52"/></g>` +
      `<g fill="${cut}"><circle cx="36" cy="46" r="2.6"/><circle cx="58" cy="62" r="2.6"/><circle cx="34" cy="64" r="2.2"/></g>` +
      `<g transform="rotate(-36 74 26)"><rect x="70" y="10" width="8" height="24" rx="2" fill="#c8a879"/><path d="M70 34 74 43 78 34 Z" fill="#5b4636"/><path d="M70 14H78" stroke="#8b5a2b" stroke-width="2"/></g>`;
  } else if (kind === 'cut') {
    body =
      `<path d="M16 22 C 44 18 64 34 68 58 C 72 74 56 80 34 78 C 22 76 14 62 16 22 Z" fill="${RED}"/>` +
      `<g fill="none" stroke="${cut}" stroke-width="5" stroke-linecap="round"><path d="M28 44 C 38 40 46 46 52 58"/></g>` +
      `<g fill="none" stroke="${gold}" stroke-width="3.2" stroke-linecap="round"><path d="M74 32 60 74"/><path d="M84 36 66 74"/></g>` +
      `<circle cx="76" cy="24" r="6" fill="none" stroke="${gold}" stroke-width="3.4"/><circle cx="86" cy="30" r="5" fill="none" stroke="${gold}" stroke-width="3.4"/>`;
  } else if (kind === 'open') {
    body =
      rosetteMarkup(48, 50, 34, { petals: 8, red: RED, cut }) +
      `<g fill="${gold}"><path d="M12 14 14.2 19.4 19.6 21.6 14.2 23.8 12 29.2 9.8 23.8 4.4 21.6 9.8 19.4 Z"/><path d="M82 16 83.6 20 87.6 21.6 83.6 23.2 82 27.2 80.4 23.2 76.4 21.6 80.4 20 Z"/></g>` +
      `<g fill="none" stroke="${gold}" stroke-width="2.6" stroke-linecap="round" opacity=".85"><path d="M14 78 C 22 86 32 88 42 86"/><path d="M82 78 C 74 86 64 88 54 86"/></g>`;
  } else if (kind === 'paste') {
    body =
      `<rect x="14" y="18" width="68" height="64" rx="5" fill="#fbf4e2" stroke="${gold}" stroke-width="6"/>` +
      `<g stroke="${gold}" stroke-width="2.4" opacity=".4"><path d="M48 18V82M14 50H82"/></g>` +
      `<rect x="14" y="18" width="68" height="64" rx="5" fill="none" stroke="#6b4530" stroke-width="2"/>` +
      rosetteMarkup(48, 50, 25, { petals: 8, red: RED, cut: '#fbf4e2' }) +
      `<g fill="${gold}"><path d="M80 12 82 16.6 86.6 18.6 82 20.6 80 25.2 78 20.6 73.4 18.6 78 16.6 Z"/></g>` +
      `<path d="M28 88 C 38 84 58 84 68 88" fill="none" stroke="${gold}" stroke-width="3" stroke-linecap="round" opacity=".7"/>`;
  }
  return `<svg class="learn-stepmini" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" aria-hidden="true" focusable="false">${body}</svg>`;
}

/* ---------- 阶段 4：2D 小院窗格示意图（800×460，内联） ---------- */
function trialHouseSvg() {
  return `<svg class="learn-trial__art" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 460" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="learnTrialSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f8f1e2"/><stop offset="1" stop-color="#efe2c8"/></linearGradient>
      <linearGradient id="learnTrialWall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f7efdf"/><stop offset="1" stop-color="#e9dcc3"/></linearGradient>
      <linearGradient id="learnTrialRoof" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5a4738"/><stop offset="1" stop-color="#3b2d24"/></linearGradient>
      <linearGradient id="learnTrialGround" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e3d2b3"/><stop offset="1" stop-color="#d3bd99"/></linearGradient>
      <linearGradient id="learnTrialWood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8a5a3a"/><stop offset="1" stop-color="#6b4530"/></linearGradient>
      <radialGradient id="learnTrialSun" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#f8dfae"/><stop offset="1" stop-color="#f3cf9a"/></radialGradient>
    </defs>
    <rect width="800" height="460" fill="url(#learnTrialSky)"/>
    <circle cx="668" cy="92" r="46" fill="url(#learnTrialSun)" opacity=".9"/>
    <g fill="#f4e7cd" opacity=".8"><ellipse cx="150" cy="86" rx="66" ry="16"/><ellipse cx="196" cy="72" rx="42" ry="13"/><ellipse cx="576" cy="58" rx="54" ry="14"/></g>
    <path d="M0 352 C 70 320 150 322 226 344 C 300 326 372 332 430 350 L430 460 L0 460 Z" fill="#e6d8bc"/>
    <path d="M420 348 C 500 318 580 322 650 340 C 702 328 756 334 800 346 L800 460 L420 460 Z" fill="#e6d8bc"/>
    <rect y="380" width="800" height="80" fill="url(#learnTrialGround)"/>
    <g stroke="#c2ab86" stroke-width="2" opacity=".5"><path d="M0 404H800M0 430H800"/></g>
    <!-- 院墙与正房 -->
    <rect x="96" y="170" width="608" height="220" rx="6" fill="url(#learnTrialWall)"/>
    <g stroke="#d6c4a3" stroke-width="2" opacity=".7"><path d="M96 214H704M96 258H704M96 302H704M96 346H704"/></g>
    <rect x="96" y="170" width="608" height="220" rx="6" fill="none" stroke="#cbb28c" stroke-width="2.5"/>
    <!-- 屋檐 -->
    <path d="M64 178 C 140 150 250 122 400 96 C 550 122 660 150 736 178 L 722 194 C 650 172 550 152 400 142 C 250 152 150 172 78 194 Z" fill="url(#learnTrialRoof)"/>
    <path d="M64 178 C 46 172 34 160 28 142 C 46 154 62 160 82 166 Z" fill="#3b2d24"/>
    <path d="M736 178 C 754 172 766 160 772 142 C 754 154 738 160 718 166 Z" fill="#3b2d24"/>
    <path d="M214 150 C 282 124 350 104 400 96 C 450 104 518 124 586 150" fill="none" stroke="#2e231d" stroke-width="9" stroke-linecap="round"/>
    <path d="M78 192 C 150 170 250 152 400 142 C 550 152 650 170 722 192" fill="none" stroke="#c8a879" stroke-width="3" opacity=".7"/>
    <g fill="none" stroke="#6b5643" stroke-width="2.4" opacity=".55"><path d="M150 166 C 154 174 154 182 150 190"/><path d="M200 152 C 204 160 204 168 200 176"/><path d="M250 139 C 254 147 254 155 250 163"/><path d="M300 127 C 304 135 304 143 300 151"/><path d="M350 114 C 354 122 354 130 350 138"/><path d="M450 114 C 446 122 446 130 450 138"/><path d="M500 127 C 496 135 496 143 500 151"/><path d="M550 139 C 546 147 546 155 550 163"/><path d="M600 152 C 596 160 596 168 600 176"/><path d="M650 166 C 646 174 646 182 650 190"/></g>
    <!-- 门与春联 -->
    <rect x="356" y="262" width="88" height="128" rx="4" fill="url(#learnTrialWood)" stroke="#5b3a28" stroke-width="4"/>
    <path d="M400 262V390" stroke="#4d3022" stroke-width="4"/>
    <rect x="330" y="262" width="17" height="118" rx="2" fill="#c0392b"/>
    <rect x="453" y="262" width="17" height="118" rx="2" fill="#c0392b"/>
    <g fill="#f3d9a4" opacity=".9"><rect x="334" y="274" width="9" height="5" rx="1.5"/><rect x="334" y="292" width="9" height="5" rx="1.5"/><rect x="334" y="310" width="9" height="5" rx="1.5"/><rect x="334" y="328" width="9" height="5" rx="1.5"/><rect x="334" y="346" width="9" height="5" rx="1.5"/><rect x="457" y="274" width="9" height="5" rx="1.5"/><rect x="457" y="292" width="9" height="5" rx="1.5"/><rect x="457" y="310" width="9" height="5" rx="1.5"/><rect x="457" y="328" width="9" height="5" rx="1.5"/><rect x="457" y="346" width="9" height="5" rx="1.5"/></g>
    <g><circle cx="386" cy="330" r="5" fill="#e8c98f"/><circle cx="414" cy="330" r="5" fill="#e8c98f"/></g>
    <g transform="translate(378 292) rotate(45)"><rect x="-13" y="-13" width="26" height="26" rx="2" fill="#c0392b"/></g>
    <g transform="translate(422 292) rotate(45)"><rect x="-13" y="-13" width="26" height="26" rx="2" fill="#c0392b"/></g>
    <text x="378" y="293" text-anchor="middle" dominant-baseline="central" font-family="Songti SC, STSong, SimSun, serif" font-size="15" font-weight="700" fill="#f8e8c8">福</text>
    <text x="422" y="293" text-anchor="middle" dominant-baseline="central" font-family="Songti SC, STSong, SimSun, serif" font-size="15" font-weight="700" fill="#f8e8c8">福</text>
    <!-- 匾额 -->
    <rect x="360" y="210" width="80" height="32" rx="5" fill="#5b2a20" stroke="#c8a879" stroke-width="2.5"/>
    <text x="400" y="232" text-anchor="middle" font-family="Songti SC, STSong, SimSun, serif" font-size="19" font-weight="700" letter-spacing="5" fill="#f3d9a4">正房</text>
    <!-- 左窗 -->
    <rect x="154" y="202" width="156" height="154" rx="6" fill="url(#learnTrialWood)" stroke="#5b3a28" stroke-width="4"/>
    <rect x="170" y="218" width="124" height="124" rx="3" fill="#fbf4e2"/>
    <g stroke="#8a5a3a" stroke-width="3" opacity=".38"><path d="M170 259H294M170 300H294M211 218V342M253 218V342"/></g>
    <rect x="146" y="352" width="172" height="12" rx="4" fill="#6b4530"/>
    <g fill="#c8a879"><circle cx="162" cy="210" r="3"/><circle cx="302" cy="210" r="3"/><circle cx="162" cy="348" r="3"/><circle cx="302" cy="348" r="3"/></g>
    <!-- 右窗 -->
    <rect x="490" y="202" width="156" height="154" rx="6" fill="url(#learnTrialWood)" stroke="#5b3a28" stroke-width="4"/>
    <rect x="506" y="218" width="124" height="124" rx="3" fill="#fbf4e2"/>
    <g stroke="#8a5a3a" stroke-width="3" opacity=".38"><path d="M506 259H630M506 300H630M547 218V342M589 218V342"/></g>
    <rect x="482" y="352" width="172" height="12" rx="4" fill="#6b4530"/>
    <g fill="#c8a879"><circle cx="498" cy="210" r="3"/><circle cx="638" cy="210" r="3"/><circle cx="498" cy="348" r="3"/><circle cx="638" cy="348" r="3"/></g>
    <!-- 灯笼 -->
    <g><path d="M120 166V186" stroke="#5b3a28" stroke-width="3"/><ellipse cx="120" cy="208" rx="16" ry="20" fill="#c0392b"/><rect x="110" y="186" width="20" height="6" rx="2" fill="#c8a879"/><rect x="110" y="226" width="20" height="6" rx="2" fill="#c8a879"/><path d="M120 232V250" stroke="#c8a879" stroke-width="3"/><path d="M114 250H126" stroke="#c8a879" stroke-width="3"/></g>
    <g><path d="M680 166V186" stroke="#5b3a28" stroke-width="3"/><ellipse cx="680" cy="208" rx="16" ry="20" fill="#c0392b"/><rect x="670" y="186" width="20" height="6" rx="2" fill="#c8a879"/><rect x="670" y="226" width="20" height="6" rx="2" fill="#c8a879"/><path d="M680 232V250" stroke="#c8a879" stroke-width="3"/><path d="M674 250H686" stroke="#c8a879" stroke-width="3"/></g>
    <!-- 石阶与小路 -->
    <path d="M348 390H452L500 460H300 Z" fill="#d6c2a0"/>
    <g stroke="#c0a97f" stroke-width="2" opacity=".7"><path d="M338 412H462M322 434H478"/></g>
    <!-- 盆栽 -->
    <g transform="translate(84 380)"><path d="M-16 0H16L11 26H-11 Z" fill="#b0714a"/><rect x="-18" y="-4" width="36" height="8" rx="3" fill="#8a5a3a"/><g fill="#5f8a5a"><ellipse cx="-10" cy="-18" rx="10" ry="18" transform="rotate(-24 -10 -18)"/><ellipse cx="9" cy="-20" rx="10" ry="20" transform="rotate(20 9 -20)"/><ellipse cx="0" cy="-30" rx="8" ry="16"/></g><g fill="#c0392b"><circle cx="-10" cy="-30" r="4"/><circle cx="8" cy="-36" r="4"/><circle cx="0" cy="-44" r="4"/></g></g>
    <g transform="translate(716 380)"><path d="M-16 0H16L11 26H-11 Z" fill="#b0714a"/><rect x="-18" y="-4" width="36" height="8" rx="3" fill="#8a5a3a"/><g fill="#5f8a5a"><ellipse cx="-10" cy="-18" rx="10" ry="18" transform="rotate(-24 -10 -18)"/><ellipse cx="9" cy="-20" rx="10" ry="20" transform="rotate(20 9 -20)"/><ellipse cx="0" cy="-30" rx="8" ry="16"/></g><g fill="#c0392b"><circle cx="-10" cy="-30" r="4"/><circle cx="8" cy="-36" r="4"/><circle cx="0" cy="-44" r="4"/></g></g>
  </svg>`;
}

/* ==========================================================================
   四、模块主体
   ========================================================================== */
export function createLearnModule(ctx) {
  const stages = Array.isArray(ctx.STAGES) && ctx.STAGES.length ? ctx.STAGES : STAGE_FALLBACK;

  let rootEl = null;
  let els = null;
  let stageEl = null;
  let stageKey = '';
  let stageIndex = 0;
  let mounted = false;
  let reduced = false;
  let activeModal = null;
  let stageKeyHandler = null;
  let stageOnState = null;
  let stageCleanups = [];
  let actionHandlers = {};
  let footerHandlers = {};
  let stateOff = null;
  let redirectTimer = null;
  let docKeyHandler = null;

  /* ------------------------------ 上下文安全封装 ------------------------------ */
  function icon(name, size = 20) {
    try {
      return typeof ctx.icon === 'function' ? ctx.icon(name, size) : '';
    } catch (err) {
      return '';
    }
  }
  function sfx(name) {
    try {
      if (typeof ctx.playSfx === 'function') ctx.playSfx(name);
    } catch (err) {
      /* 音效失败不影响流程 */
    }
  }
  function toast(message, type = 'info') {
    try {
      if (typeof ctx.toast === 'function') ctx.toast(message, type);
    } catch (err) {
      /* ignore */
    }
  }
  function goStage(stage) {
    try {
      if (typeof ctx.goLearn === 'function') {
        ctx.goLearn(stage);
        return;
      }
      if (typeof ctx.go === 'function') {
        const key = typeof stage === 'number' ? stages[stage]?.key || STAGE_KEYS[stage] || 'intro' : String(stage).replace(/^#?\/?learn\/?/, '');
        ctx.go('#/learn/' + key);
      }
    } catch (err) {
      console.warn('[learn] 跳转失败', err);
    }
  }
  function goHome() {
    try {
      if (typeof ctx.goHome === 'function') ctx.goHome();
      else if (typeof ctx.go === 'function') ctx.go('#/home');
    } catch (err) {
      console.warn('[learn] 返回主界面失败', err);
    }
  }
  function goHash(hash) {
    try {
      if (typeof ctx.go === 'function') ctx.go(hash);
    } catch (err) {
      console.warn('[learn] 跳转失败', err);
    }
  }
  function readState() {
    const s = ctx && ctx.state ? ctx.state : null;
    return s && typeof s === 'object' ? s : {};
  }
  function ml() {
    const s = readState();
    if (!s.mainLoop || typeof s.mainLoop !== 'object') {
      s.mainLoop = {
        stage: 0,
        miniGamesDone: false,
        miniGamesCompleted: 0,
        viewedFlowers: [],
        chosenFlowers: [],
        trialPlacement: { s1: null, s2: null },
        madeFlowers: [],
        mainLoopDone: false,
        completedAt: null,
        updatedAt: null,
      };
    }
    return s.mainLoop;
  }
  function updateState(mutator) {
    try {
      if (typeof ctx.update === 'function') return ctx.update(mutator);
      const s = readState();
      return mutator(s);
    } catch (err) {
      console.warn('[learn] 状态写入失败', err);
      return undefined;
    }
  }
  function safeMotion() {
    try {
      return typeof ctx.motionReduced === 'function' ? !!ctx.motionReduced() : false;
    } catch (err) {
      return false;
    }
  }
  function catalogList() {
    try {
      const list = Array.isArray(ctx.catalog) ? ctx.catalog : [];
      return list.filter((f) => f && typeof f.id === 'string');
    } catch (err) {
      return [];
    }
  }
  function ownedList() {
    try {
      if (typeof ctx.getOwnedFlowers === 'function') {
        const list = ctx.getOwnedFlowers();
        if (Array.isArray(list)) return list.filter((f) => f && typeof f.id === 'string');
      }
    } catch (err) {
      /* ignore */
    }
    const raw = readState().ownedFlowers;
    return Array.isArray(raw) ? raw.filter((f) => f && typeof f.id === 'string') : [];
  }
  function chosenOwned() {
    return ownedList().filter((f) => f.source === 'chosen');
  }
  function catalogFallbackFor(flower, index) {
    return catalogFallbackSvg(flower, index);
  }
  function catalogImage(flower, index) {
    if (flower && typeof flower.image === 'string' && flower.image) return flower.image;
    return catalogFallbackFor(flower, index);
  }
  function catalogById(id) {
    return catalogList().find((f) => f.id === id) || null;
  }
  function saveFocus() {
    return document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
  }

  /* ------------------------------ 图片兜底（捕获阶段监听 error） ------------------------------ */
  function onImgError(e) {
    const img = e.target;
    if (!img || img.tagName !== 'IMG') return;
    const fb = img.getAttribute('data-fallback');
    if (fb && img.getAttribute('data-fallback-used') !== '1') {
      img.setAttribute('data-fallback-used', '1');
      img.src = fb;
    }
  }

  /* ------------------------------ 弹层（本模块内的放大/操作菜单） ------------------------------ */
  function focusablesIn(container) {
    if (!container) return [];
    return Array.from(
      container.querySelectorAll(
        'button:not([disabled]):not([hidden]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((el) => el.getClientRects().length > 0 || el === document.activeElement);
  }

  function trapFocus(e, container) {
    const list = focusablesIn(container);
    if (!list.length) {
      e.preventDefault();
      return;
    }
    const first = list[0];
    const last = list[list.length - 1];
    const active = document.activeElement;
    if (e.shiftKey) {
      if (active === first || !container.contains(active)) {
        e.preventDefault();
        last.focus();
      }
    } else if (active === last || !container.contains(active)) {
      e.preventDefault();
      first.focus();
    }
  }

  function closeModal(silent = false) {
    const m = activeModal;
    if (!m) return;
    activeModal = null;
    m.closed = true;
    try {
      m.el.remove();
    } catch (err) {
      /* ignore */
    }
    if (rootEl) rootEl.classList.remove('is-modal-open');
    if (typeof m.onClose === 'function') {
      try {
        m.onClose();
      } catch (err) {
        /* ignore */
      }
    }
    if (!silent && m.prevFocus && document.contains(m.prevFocus) && typeof m.prevFocus.focus === 'function') {
      try {
        m.prevFocus.focus({ preventScroll: true });
      } catch (err) {
        /* ignore */
      }
    }
  }

  function openModal(opts = {}) {
    const {
      html = '',
      panelClass = '',
      labelledBy = '',
      onKey = null,
      onClose = null,
      focusSelector = '[data-autofocus]',
      closeOnBackdrop = true,
      className = '',
    } = opts;
    closeModal(true);
    const prevFocus = saveFocus();
    const wrap = document.createElement('div');
    wrap.className = 'learn-modal ' + className;
    wrap.innerHTML =
      `<div class="learn-modal__backdrop"${closeOnBackdrop ? ' data-modal-close="1"' : ''}></div>` +
      `<div class="learn-modal__panel ${panelClass}" role="dialog" aria-modal="true"${labelledBy ? ` aria-labelledby="${labelledBy}"` : ''}>${html}</div>`;
    const panel = wrap.querySelector('.learn-modal__panel');
    const modal = {
      el: wrap,
      panel,
      prevFocus,
      closed: false,
      onClose,
      onKey: null,
      close(silent) {
        if (activeModal === modal) closeModal(!!silent);
        else {
          try {
            wrap.remove();
          } catch (err) {
            /* ignore */
          }
        }
      },
    };
    modal.onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        modal.close();
        return;
      }
      if (e.key === 'Tab') {
        trapFocus(e, panel);
        return;
      }
      if (typeof onKey === 'function') onKey(e, modal);
    };
    wrap.addEventListener('click', (e) => {
      const closer = e.target.closest ? e.target.closest('[data-modal-close]') : null;
      if (closer && wrap.contains(closer)) {
        if (closer.classList.contains('learn-modal__backdrop') && !closeOnBackdrop) return;
        e.preventDefault();
        modal.close();
      }
    });
    rootEl.appendChild(wrap);
    activeModal = modal;
    rootEl.classList.add('is-modal-open');
    window.setTimeout(() => {
      if (activeModal !== modal || modal.closed) return;
      let target = null;
      try {
        target = panel.querySelector(focusSelector) || panel.querySelector('button:not([disabled]), [href], input, [tabindex]');
      } catch (err) {
        target = null;
      }
      if (target && typeof target.focus === 'function') {
        try {
          target.focus({ preventScroll: true });
        } catch (err) {
          /* ignore */
        }
      }
    }, 30);
    return modal;
  }

  function onDocKeyDown(e) {
    if (!mounted) return;
    if (activeModal) {
      if (typeof activeModal.onKey === 'function') activeModal.onKey(e);
      return;
    }
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    if (typeof stageKeyHandler === 'function') stageKeyHandler(e);
  }

  /* ------------------------------ 外壳：顶部进度、主区、底部操作条 ------------------------------ */
  function stageIndexOf(key) {
    const idx = STAGE_KEYS.indexOf(key);
    return idx >= 0 ? idx : 0;
  }

  function resolveStageKey(params) {
    let key = '';
    try {
      const hash = String(window.location.hash || '');
      const m = hash.match(/#\/?learn(?:\/([A-Za-z]+))?/);
      if (m && m[1]) key = m[1].toLowerCase();
    } catch (err) {
      /* ignore */
    }
    if (!key && params && typeof params.get === 'function') {
      const p = params.get('stage') || params.get('sub') || '';
      if (p) key = String(p).toLowerCase();
    }
    return STAGE_KEYS.includes(key) ? key : '';
  }

  function buildStepsHtml() {
    return STAGE_KEYS.map((key, i) => {
      const st = stages[i] || STAGE_FALLBACK[i] || { label: key, short: key.slice(0, 1) };
      const short = st.short || String(i + 1);
      const cls = ['learn-step'];
      if (i < stageIndex) cls.push('is-done');
      if (i === stageIndex) cls.push('is-current');
      return (
        `<li class="${cls.join(' ')}"${i === stageIndex ? ' aria-current="step"' : ''}>` +
        `<span class="learn-step__dot" aria-hidden="true">${i < stageIndex ? icon('check', 13) : esc(short)}</span>` +
        `<span class="learn-step__label">${esc(st.label || key)}</span>` +
        `</li>`
      );
    }).join('');
  }

  function renderShell() {
    const fillPct = stageIndex <= 0 ? 0 : (stageIndex / (STAGE_KEYS.length - 1)) * 87.5;
    rootEl.innerHTML = `
      <div class="learn-root${reduced ? ' is-reduced' : ''}" data-stage="${esc(stageKey)}">
        <header class="learn-header">
          <div class="learn-header__bar">
            <button type="button" class="pb-btn pb-btn--ghost pb-btn--sm learn-homebtn" data-learn-home aria-label="返回主界面">
              ${icon('arrowLeft', 17)}<span class="learn-homebtn__long">返回主界面</span><span class="learn-homebtn__short">主界面</span>
            </button>
            <div class="learn-brand" aria-hidden="true">
              <span class="learn-brand__seal">纸</span>
              <span class="learn-brand__name">纸上生花</span>
            </div>
            <div class="learn-header__action" id="learn-action"></div>
          </div>
          <nav class="learn-steps" aria-label="学习进度：第 ${stageIndex + 1} 步，共 ${STAGE_KEYS.length} 步">
            <div class="learn-steps__track" aria-hidden="true">
              <span class="learn-steps__fill" style="width:${fillPct.toFixed(2)}%"></span>
            </div>
            <ol class="learn-steps__list">${buildStepsHtml()}</ol>
          </nav>
        </header>
        <main class="learn-main pb-scroll" id="learn-main" tabindex="-1">
          <div class="learn-stage" id="learn-stage"></div>
        </main>
        <div class="learn-footer-slot" id="learn-footer-slot"></div>
        <div class="learn-live pb-sr-only" id="learn-live" role="status" aria-live="polite"></div>
        <div class="learn-bleed" id="learn-bleed" aria-hidden="true"></div>
      </div>`;
    els = {
      shell: rootEl.querySelector('.learn-root'),
      main: rootEl.querySelector('#learn-main'),
      stage: rootEl.querySelector('#learn-stage'),
      action: rootEl.querySelector('#learn-action'),
      footer: rootEl.querySelector('#learn-footer-slot'),
      live: rootEl.querySelector('#learn-live'),
      bleed: rootEl.querySelector('#learn-bleed'),
    };
    stageEl = els.stage;
    els.shell.addEventListener('click', (e) => {
      const homeBtn = e.target.closest ? e.target.closest('[data-learn-home]') : null;
      if (homeBtn) {
        e.preventDefault();
        sfx('click');
        goHome();
        return;
      }
      const actBtn = e.target.closest ? e.target.closest('[data-ha]') : null;
      if (actBtn && actionHandlers[actBtn.getAttribute('data-ha')]) {
        if (actBtn.disabled || actBtn.getAttribute('aria-disabled') === 'true') return;
        e.preventDefault();
        sfx('click');
        actionHandlers[actBtn.getAttribute('data-ha')](actBtn, e);
        return;
      }
      const footBtn = e.target.closest ? e.target.closest('[data-fa]') : null;
      if (footBtn && footerHandlers[footBtn.getAttribute('data-fa')]) {
        if (footBtn.disabled || footBtn.getAttribute('aria-disabled') === 'true') return;
        e.preventDefault();
        sfx('click');
        footerHandlers[footBtn.getAttribute('data-fa')](footBtn, e);
      }
    });
  }

  function setHeaderAction(html) {
    if (els && els.action) els.action.innerHTML = html || '';
  }

  function setFooter(html) {
    if (!els || !els.footer) return;
    els.footer.innerHTML = html ? `<footer class="learn-footer" aria-label="阶段操作"><div class="learn-footer__inner">${html}</div></footer>` : '';
  }

  function setBleed(html) {
    if (els && els.bleed) els.bleed.innerHTML = html || '';
  }

  function announce(message) {
    if (!els || !els.live) return;
    els.live.textContent = '';
    window.setTimeout(() => {
      if (els && els.live) els.live.textContent = String(message || '');
    }, 30);
  }

  function scrollTop(behavior) {
    if (!els || !els.main) return;
    try {
      els.main.scrollTo({ top: 0, behavior: reduced ? 'auto' : behavior || 'auto' });
    } catch (err) {
      els.main.scrollTop = 0;
    }
  }

  function addCleanup(fn) {
    if (typeof fn === 'function') stageCleanups.push(fn);
  }

  function cleanupStage() {
    const list = stageCleanups.slice().reverse();
    stageCleanups = [];
    for (const fn of list) {
      try {
        fn();
      } catch (err) {
        /* ignore */
      }
    }
    stageKeyHandler = null;
    stageOnState = null;
    actionHandlers = {};
    footerHandlers = {};
  }

  /* ------------------------------ 阶段挂载入口 ------------------------------ */
  function syncStageOnMount() {
    const s = ml();
    const needStage = s.stage !== stageIndex;
    const needDone = stageIndex === 7 && (!s.mainLoopDone || !s.completedAt);
    if (!needStage && !needDone) return;
    updateState((st) => {
      st.mainLoop.stage = stageIndex;
      st.mainLoop.updatedAt = new Date().toISOString();
      if (stageIndex === 7) {
        st.mainLoop.mainLoopDone = true;
        if (!st.mainLoop.completedAt) st.mainLoop.completedAt = new Date().toISOString();
      }
    });
  }

  const STAGE_MOUNTERS = {
    intro: mountIntro,
    minigames: mountGames,
    gallery: mountGallery,
    choose: mountChoose,
    trial: mountTrial,
    explain: mountExplain,
    cut: mountCut,
    end: mountEnd,
  };

  function mount(root, params) {
    if (mounted) unmount();
    rootEl = root || (ctx.root || document.getElementById('screen'));
    if (!rootEl) {
      rootEl = document.createElement('div');
      rootEl.id = 'screen';
      document.body.appendChild(rootEl);
    }
    const key = resolveStageKey(params);
    if (!key) {
      mounted = true;
      reduced = safeMotion();
      mountLevelMap(rootEl);
      return;
    }
    stageKey = key;
    stageIndex = stageIndexOf(key);
    mounted = true;
    reduced = safeMotion();
    renderShell();
    syncStageOnMount();
    // 关卡奖励：进入第 N 关即视为已通过前面所有关；进入第 8 关（尾声）时颁发全部 8 枚
    const rewardIdx = stageIndex === 7 ? 7 : stageIndex - 1;
    let newly = [];
    try { newly = grantUpTo(rewardIdx); } catch (err) { console.warn('[learn] 奖励发放失败', err); }
    docKeyHandler = onDocKeyDown;
    document.addEventListener('keydown', docKeyHandler);
    stateOff = null;
    if (typeof ctx.on === 'function') {
      try {
        stateOff = ctx.on('state', () => {
          if (!mounted) return;
          if (typeof stageOnState === 'function') stageOnState();
        });
      } catch (err) {
        stateOff = null;
      }
    }
    rootEl.addEventListener('error', onImgError, true);
    const mounter = STAGE_MOUNTERS[stageKey];
    const runMounter = () => {
      const fn = STAGE_MOUNTERS[stageKey];
      if (typeof fn === 'function') {
        try {
          fn();
        } catch (err) {
          console.error('[learn] 阶段渲染失败：', stageKey, err);
          renderError('页面出了点问题，回主界面再试试。');
        }
      } else {
        renderError('没找到这个阶段。');
      }
    };
    const learnState = ensureLearnState();
    const needGate = stageIndex < 7 && !learnState.gates[gateKey(stageIndex)];
    if (typeof mounter === 'function') {
      if (needGate) {
        // 先记当前关卡，导览页里渲染 shell 已存在，直接改内容
        showLevelGate(stageIndex, () => {
          runMounter();
        });
        if (newly.length) setTimeout(() => showRewardOverlay(newly), 180);
      } else {
        runMounter();
        if (newly.length) setTimeout(() => showRewardOverlay(newly), 120);
      }
    } else {
      renderError('没找到这个阶段。');
    }
    window.setTimeout(() => {
      if (mounted && els && els.main) {
        try {
          els.main.focus({ preventScroll: true });
        } catch (err) {
          /* ignore */
        }
      }
    }, 40);
  }

  function unmount() {
    mounted = false;
    if (redirectTimer) {
      window.clearTimeout(redirectTimer);
      redirectTimer = null;
    }
    closeModal(true);
    cleanupStage();
    if (docKeyHandler) {
      document.removeEventListener('keydown', docKeyHandler);
      docKeyHandler = null;
    }
    if (stateOff) {
      try {
        stateOff();
      } catch (err) {
        /* ignore */
      }
      stateOff = null;
    }
    if (rootEl) {
      rootEl.removeEventListener('error', onImgError, true);
      rootEl.innerHTML = '';
      rootEl.classList.remove('is-modal-open');
    }
    rootEl = null;
    els = null;
    stageEl = null;
    stageKey = '';
    stageIndex = 0;
  }

  function renderError(message) {
    if (!stageEl) return;
    setHeaderAction('');
    setFooter('');
    stageEl.innerHTML = `
      <section class="learn-error" role="alert">
        <div class="learn-error__seal" aria-hidden="true">纸</div>
        <h1 class="learn-title">纸页打了个结</h1>
        <p class="learn-error__msg">${esc(message)}</p>
        <div class="learn-error__actions">
          <button type="button" class="pb-btn pb-btn--primary" data-error-home>返回主界面</button>
        </div>
      </section>`;
    const btn = stageEl.querySelector('[data-error-home]');
    if (btn) btn.addEventListener('click', () => goHome());
  }

  /* ==========================================================================
     阶段 0：开场故事
     ========================================================================== */
  function ensureLearnState() {
    const s = readState();
    if (!s.learn || typeof s.learn !== 'object') s.learn = { gates: {}, rewards: {} };
    if (!s.learn.gates || typeof s.learn.gates !== 'object') s.learn.gates = {};
    if (!s.learn.rewards || typeof s.learn.rewards !== 'object') s.learn.rewards = {};
    return s.learn;
  }

  function grantReward(levelIndex) {
    const def = LEVEL_REWARDS[levelIndex];
    if (!def) return null;
    const learnState = ensureLearnState();
    if (learnState.rewards[def.key]) return null;
    const hasOwned = (readState().ownedFlowers || []).some((f) => f && f.id === def.id);
    if (hasOwned) {
      updateState((st) => {
        if (!st.learn) st.learn = { gates: {}, rewards: {} };
        st.learn.rewards[def.key] = true;
      });
      return null;
    }
    const meta = Object.assign({ name: def.name, reward: true, level: levelIndex + 1 }, def.meta);
    const svg = buildFlowerSvg(meta);
    const image = svgToDataUrl(svg);
    const entry = { id: def.id, source: 'made', name: def.name, image, meta };
    updateState((st) => {
      if (!Array.isArray(st.ownedFlowers)) st.ownedFlowers = [];
      if (!st.ownedFlowers.some((f) => f && f.id === def.id)) st.ownedFlowers.push(entry);
      if (!st.learn) st.learn = { gates: {}, rewards: {} };
      if (!st.learn.rewards) st.learn.rewards = {};
      st.learn.rewards[def.key] = true;
      if (!Array.isArray(st.mainLoop.madeFlowers)) st.mainLoop.madeFlowers = [];
      if (!st.mainLoop.madeFlowers.includes(def.id)) st.mainLoop.madeFlowers.push(def.id);
    });
    return def;
  }

  function grantUpTo(levelIndex) {
    const out = [];
    for (let i = 0; i <= levelIndex; i++) {
      const d = grantReward(i);
      if (d) out.push({ def: d, level: i + 1 });
    }
    return out;
  }

  function showRewardOverlay(items) {
    if (!items || !items.length) return;
    try { document.querySelectorAll('.learn-reward').forEach((el) => el.remove()); } catch (err) { /* ignore */ }
    const item = items[items.length - 1];
    const def = item.def;
    const meta = Object.assign({ name: def.name, reward: true, level: item.level }, def.meta);
    let img = '';
    try { img = svgToDataUrl(buildFlowerSvg(meta)); } catch (err) { img = ''; }
    const wrap = document.createElement('div');
    wrap.className = 'learn-reward';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.setAttribute('aria-label', `第 ${item.level} 关通过，获得新窗花 ${def.name}`);
    wrap.innerHTML =
      `<div class="learn-reward__card">` +
      `<div class="learn-reward__kicker">第 ${item.level} 关 · 通过</div>` +
      `<div class="learn-reward__flower">${img ? `<img src="${img}" alt="${esc(def.name)}" draggable="false" />` : ''}</div>` +
      `<h2 class="learn-reward__name">${esc(def.name)}</h2>` +
      `<p class="learn-reward__mean">${esc(def.meaning || '')}</p>` +
      `<button type="button" class="pb-btn pb-btn--primary learn-reward__btn">收下窗花</button>` +
      `</div>`;
    document.body.appendChild(wrap);
    const close = () => { try { wrap.remove(); } catch (err) { /* ignore */ } };
    wrap.addEventListener('click', (e) => { if (e.target === wrap || (e.target.closest && e.target.closest('.learn-reward__btn'))) { e.preventDefault(); sfx('success'); close(); } });
    try { wrap.querySelector('.learn-reward__btn')?.focus(); } catch (err) { /* ignore */ }
    sfx('success');
  }

  function gateKey(idx) { return 'g' + idx; }
  function showLevelGate(idx, startFn) {
    const g = LEVEL_GUIDES[idx] || { title: '', lines: [] };
    const reward = LEVEL_REWARDS[idx];
    setHeaderAction('');
    setFooter('');
    footerHandlers = {};
    const prev = stageIndex;
    stageIndex = idx;
    stageKey = STAGE_KEYS[idx];
    if (els && els.shell) {
      els.shell.dataset.stage = stageKey;
      const nav = els.shell.querySelector('.learn-steps');
      if (nav) nav.setAttribute('aria-label', `学习进度：第 ${idx + 1} 关，共 ${STAGE_KEYS.length} 关`);
      const list = els.shell.querySelector('.learn-steps__list');
      if (list) list.innerHTML = buildStepsHtml();
    }
    stageEl.innerHTML = `
      <section class="learn-gate" aria-labelledby="learn-gate-title">
        <div class="learn-gate__inner">
          <div class="learn-gate__no">第 ${idx + 1} 关 / 共 ${STAGE_KEYS.length} 关</div>
          <h1 class="learn-gate__title" id="learn-gate-title">${esc(g.title)}</h1>
          <ul class="learn-gate__lines">${g.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
          <div class="learn-gate__reward">
            <span class="learn-gate__reward-label">通关奖励</span>
            <span class="learn-gate__reward-name">${reward ? esc(reward.name) : ''}</span>
            <span class="learn-gate__reward-mean">${reward ? esc(reward.meaning || '') : ''}</span>
          </div>
          <button type="button" class="pb-btn pb-btn--primary pb-btn--lg learn-gate__btn" data-gate-start>开始本关${icon('arrowRight', 18)}</button>
        </div>
      </section>`;
    const btn = stageEl.querySelector('[data-gate-start]');
    btn?.addEventListener('click', () => {
      sfx('click');
      updateState((st) => {
        if (!st.learn) st.learn = { gates: {}, rewards: {} };
        if (!st.learn.gates) st.learn.gates = {};
        st.learn.gates[gateKey(idx)] = true;
      });
      startFn();
    });
    btn?.focus();
    scrollTop('auto');
  }

  function mountLevelMap(root) {
    const st = readState();
    const mlState = (st.mainLoop && st.mainLoop) || {};
    const learnState = ensureLearnState();
    const reached = Math.max(Number.isInteger(mlState.stage) ? mlState.stage : 0, mlState.mainLoopDone ? 7 : 0, 0);
    const cards = STAGE_KEYS.map((key, i) => {
      const def = STAGE_FALLBACK[i];
      const reward = LEVEL_REWARDS[i];
      const done = !!learnState.rewards[reward.key] || i < reached;
      const unlocked = i === 0 || done || i <= reached;
      const stateCls = done ? ' is-done' : unlocked ? ' is-open' : ' is-locked';
      return `<button type="button" class="learn-map-card${stateCls}" data-level="${i}" ${unlocked ? '' : 'aria-disabled="true"'}>
        <span class="learn-map-card__no">${done ? icon('check', 16) : i + 1}</span>
        <span class="learn-map-card__text"><b>${esc(def.label)}</b><span>${unlocked ? (done ? '已通过 · 已获得「' + esc(reward.name) + '」' : '点击进入') : '先通过上一关'}</span></span>
        <span class="learn-map-card__reward">${done ? '✓' : '奖励'} ${esc(reward.name)}</span>
      </button>`;
    }).join('');
    rootEl.innerHTML = `
      <div class="learn-root learn-map-root">
        <header class="learn-header">
          <div class="learn-header__bar">
            <button type="button" class="pb-btn pb-btn--ghost pb-btn--sm learn-homebtn" data-map-home aria-label="返回主界面">${icon('arrowLeft', 17)}<span class="learn-homebtn__long">返回主界面</span><span class="learn-homebtn__short">主界面</span></button>
            <div class="learn-brand" aria-hidden="true"><span class="learn-brand__seal">纸</span><span class="learn-brand__name">纸上生花</span></div>
            <div class="learn-header__action"></div>
          </div>
        </header>
        <main class="learn-map pb-scroll">
          <h1 class="learn-map__title">开始学习 · 八关</h1>
          <p class="learn-map__sub">每关获得一枚新窗花 · 已获得 ${LEVEL_REWARDS.filter((r) => learnState.rewards[r.key]).length} / 8</p>
          <div class="learn-map__grid">${cards}</div>
        </main>
      </div>`;
    const mapEl = rootEl.querySelector('.learn-map-root');
    mapEl?.addEventListener('click', (e) => {
      const homeBtn = e.target.closest ? e.target.closest('[data-map-home]') : null;
      if (homeBtn) { e.preventDefault(); sfx('click'); goHome(); return; }
      const card = e.target.closest ? e.target.closest('[data-level]') : null;
      if (!card) return;
      if (card.classList.contains('is-locked')) { toast('先通过上一关吧', 'info'); return; }
      sfx('click');
      goStage(Number(card.getAttribute('data-level')));
    });
  }

  function mountIntro() {
    setHeaderAction(
      `<button type="button" class="pb-btn pb-btn--ghost pb-btn--sm learn-skipbtn" data-ha="skip" aria-label="跳过开场，进入小游戏">跳过${icon('arrowRight', 15)}</button>`,
    );
    actionHandlers = { skip: () => goStage(1) };
    setFooter(
      `<div class="learn-footer__actions"><button type="button" class="pb-btn pb-btn--primary learn-cta" data-fa="next">继续${icon('arrowRight', 18)}</button></div>`,
    );
    footerHandlers = { next: () => goStage(1) };
    const seal = '<span class="learn-seal" aria-hidden="true"><span>纸</span><span>上</span><span>生</span><span>花</span></span>';
    setBleed(
      `<img class="learn-intro__art learn-intro__art--a" src="${paperCutBackdropSvg(0)}" alt="" draggable="false" />` +
        `<img class="learn-intro__art learn-intro__art--b" src="${paperCutBackdropSvg(1)}" alt="" draggable="false" />`,
    );
    stageEl.innerHTML = `
      <section class="learn-intro" aria-labelledby="learn-title">
        <div class="learn-intro__inner">
          <div class="learn-intro__top">
            ${seal}
          </div>
          <h1 class="learn-intro__title" id="learn-title">${esc(INTRO_COPY.title)}</h1>
          <div class="learn-ornament" aria-hidden="true"><span></span><i></i><span></span></div>
          <div class="learn-intro__sheet">
            ${INTRO_COPY.paragraphs.map((p, i) => `<p class="learn-intro__p" style="--i:${i}">${esc(p)}</p>`).join('')}
            <span class="learn-intro__stamp" aria-hidden="true"><span>剪</span><span>纸</span></span>
          </div>
        </div>
      </section>`;
    scrollTop('auto');
  }

  /* ==========================================================================
     阶段 1：五关小游戏（认一认 → 配对 → 找对称 → 选吉祥 → 排工序）
     ========================================================================== */
  let gs = null;
  let pairCleanup = null;

  function initGamesState() {
    const m = ml();
    const completed = clamp(Number(m.miniGamesCompleted) || 0, 0, GAME_COUNT);
    if (m.miniGamesDone || completed >= GAME_COUNT) {
      if (!m.miniGamesDone) updateState((s) => { s.mainLoop.miniGamesDone = true; });
      gs = {
        index: GAME_COUNT - 1,
        done: GAME_META.map((_, i) => i < completed),
        skipped: GAME_META.map((_, i) => i >= completed),
        phase: 'summary',
      };
    } else {
      gs = {
        index: completed,
        done: GAME_META.map((_, i) => i < completed),
        skipped: GAME_META.map(() => false),
        phase: 'play',
      };
    }
  }

  function feedbackIcon(kind) {
    if (kind === 'success') return icon('check', 18);
    if (kind === 'error') return icon('info', 18);
    return icon('info', 18);
  }

  function setFeedback(el, kind, text) {
    if (!el) return;
    if (!text) {
      el.hidden = true;
      el.className = 'learn-feedback';
      el.innerHTML = '';
      return;
    }
    el.hidden = false;
    el.className = 'learn-feedback is-' + kind;
    el.innerHTML = `${feedbackIcon(kind)}<div class="learn-feedback__text">${esc(text)}</div>`;
  }

  function nextButtonHtml(label) {
    return `<button type="button" class="pb-btn pb-btn--primary learn-nextbtn" data-role="next">${esc(label)}${icon('arrowRight', 18)}</button>`;
  }

  function mountGames() {
    initGamesState();
    stageEl.innerHTML = `
      <section class="learn-games" aria-labelledby="learn-title">
        <header class="learn-stagehead">
          <h1 class="learn-title" id="learn-title">五关小游戏</h1>
        </header>
        <div class="learn-games__track" id="gamesTrack" aria-label="小游戏进度"></div>
        <div class="learn-games__body" id="gameBody"></div>
      </section>`;
    footerHandlers = {};
    setFooter('');
    addCleanup(() => {
      if (pairCleanup) {
        try {
          pairCleanup();
        } catch (err) {
          /* ignore */
        }
        pairCleanup = null;
      }
    });
    renderGame();
    scrollTop('auto');
  }

  function renderGamesTrack() {
    const track = stageEl ? stageEl.querySelector('#gamesTrack') : null;
    if (!track) return;
    const completed = clamp(Number(ml().miniGamesCompleted) || 0, 0, GAME_COUNT);
    const items = GAME_META.map((g, i) => {
      let state = 'todo';
      if (gs.done[i]) state = 'done';
      else if (gs.skipped[i]) state = 'skipped';
      else if (gs.phase === 'summary') state = i < completed ? 'done' : 'skipped';
      else if (i === gs.index) state = 'current';
      const cls = ['learn-gchip', 'is-' + state];
      const mark = state === 'done' ? icon('check', 13) : state === 'skipped' ? '–' : String(i + 1);
      return (
        `<li class="${cls.join(' ')}"${state === 'current' ? ' aria-current="step"' : ''}>` +
        `<span class="learn-gchip__no" aria-hidden="true">${mark}</span>` +
        `<span class="learn-gchip__name">${esc(g.name)}</span>` +
        `${state === 'skipped' ? '<span class="learn-gchip__tag">已跳过</span>' : ''}` +
        `</li>`
      );
    }).join('');
    track.innerHTML = `<ol class="learn-games__list">${items}</ol>`;
  }

  function renderGame() {
    if (!stageEl) return;
    renderGamesTrack();
    const body = stageEl.querySelector('#gameBody');
    if (!body) return;
    if (pairCleanup) {
      try {
        pairCleanup();
      } catch (err) {
        /* ignore */
      }
      pairCleanup = null;
    }
    actionHandlers = {};
    if (gs.phase === 'summary') {
      setHeaderAction('');
      renderGamesSummary(body);
    } else {
      setHeaderAction(
        `<button type="button" class="pb-btn pb-btn--ghost pb-btn--sm learn-skipbtn" data-ha="skip-stage" aria-label="跳过小游戏，直接去赏窗花">跳过小游戏${icon('arrowRight', 15)}</button>`,
      );
      actionHandlers = {
        'skip-stage': () => {
          updateState((s) => {
            s.mainLoop.miniGamesDone = true;
          });
          goStage(2);
        },
      };
      if (gs.index === 0) renderRecognize(body);
      else if (gs.index === 1) renderPair(body);
      else if (gs.index === 2) renderSymmetry(body);
      else if (gs.index === 3) renderLucky(body);
      else renderOrder(body);
    }
    window.setTimeout(() => {
      if (!mounted || !stageEl) return;
      const focusEl = body.querySelector('.learn-game');
      if (focusEl && typeof focusEl.focus === 'function') {
        try {
          focusEl.focus({ preventScroll: true });
        } catch (err) {
          /* ignore */
        }
      }
    }, 30);
  }

  function gameSolved(gi) {
    const already = !!gs.done[gi];
    gs.done[gi] = true;
    gs.skipped[gi] = false;
    updateState((s) => {
      let c = clamp(Number(s.mainLoop.miniGamesCompleted) || 0, 0, GAME_COUNT);
      if (!already) c = Math.min(GAME_COUNT, c + 1);
      s.mainLoop.miniGamesCompleted = c;
      if (gi >= GAME_COUNT - 1) s.mainLoop.miniGamesDone = true;
    });
  }

  function nextGame(gi) {
    if (gi >= GAME_COUNT - 1) gs.phase = 'summary';
    else gs.index = gi + 1;
    scrollTop('smooth');
    renderGame();
  }

  function skipGame(gi) {
    gs.skipped[gi] = true;
    if (gi >= GAME_COUNT - 1) {
      updateState((s) => {
        s.mainLoop.miniGamesDone = true;
      });
      gs.phase = 'summary';
    } else {
      gs.index = gi + 1;
    }
    scrollTop('smooth');
    renderGame();
  }

  function bindSkipGame(body, gi) {
    const btn = body.querySelector('[data-role="skip-game"]');
    if (btn) {
      btn.addEventListener('click', () => {
        sfx('click');
        skipGame(gi);
      });
    }
  }

  /* ---------- 第 1 关：认一认 ---------- */
  function renderRecognize(body) {
    const catalog = catalogList();
    const target = catalog.find((f) => f.id === 'f1') || catalog[0] || { id: 'fallback', name: '百福团花', meaning: '福' };
    const correctFallback = catalogFallbackFor(target, 0);
    const defs = shuffle([
      {
        key: 'cut',
        correct: true,
        image: catalogImage(target, 0),
        fallback: correctFallback,
        alt: '一幅红纸剪镂的窗花',
        wrong: '',
      },
      {
        key: 'ink',
        correct: false,
        image: inkLandscapeSvg(),
        fallback: '',
        alt: '一幅水墨山水画',
        wrong: '这是水墨画，不是剪的。',
      },
      {
        key: 'water',
        correct: false,
        image: watercolorSvg(),
        fallback: '',
        alt: '一幅水彩花卉画',
        wrong: '这是水彩，不是剪纸。',
      },
      {
        key: 'crayon',
        correct: false,
        image: crayonSvg(),
        fallback: '',
        alt: '一幅蜡笔画的房子和太阳',
        wrong: '这是蜡笔画。',
      },
    ]).map((o, i) => ({ ...o, letter: letterOf(i) }));
    body.innerHTML = `
      <article class="learn-game learn-game--pick" tabindex="-1" aria-labelledby="gameQ">
        <div class="learn-game__head">
          <div>
            <p class="learn-game__kicker"><span class="learn-chip">第 1 关</span>认一认</p>
            <h2 class="learn-game__q" id="gameQ">哪一张是剪纸？</h2>
          </div>
          <button type="button" class="learn-skipgame" data-role="skip-game">跳过这关</button>
        </div>
        <div class="learn-opts learn-opts--pick" role="group" aria-label="四个选项">
          ${defs
            .map(
              (o) => `
            <div class="learn-optwrap">
              <button type="button" class="learn-opt" data-key="${o.key}" aria-label="选项 ${o.letter}">
                <img class="learn-opt__img" src="${esc(o.image)}" alt="选项 ${o.letter} 的图片"${o.fallback ? ` data-fallback="${esc(o.fallback)}"` : ''} draggable="false" decoding="async" />
                <span class="learn-opt__letter" aria-hidden="true">${o.letter}</span>
                <span class="learn-opt__state" aria-hidden="true"></span>
              </button>
            </div>`,
            )
            .join('')}
        </div>
        <div class="learn-feedback" id="gameFeedback" role="status" aria-live="polite" hidden></div>
        <div class="learn-game__actions" id="gameActions"></div>
      </article>`;
    const fb = body.querySelector('#gameFeedback');
    const actions = body.querySelector('#gameActions');
    const optBtns = Array.from(body.querySelectorAll('.learn-opt'));
    let solved = false;
    bindSkipGame(body, 0);

    function clearStates() {
      optBtns.forEach((b) => {
        b.classList.remove('is-wrong', 'is-correct');
        const st = b.querySelector('.learn-opt__state');
        if (st) st.innerHTML = '';
      });
    }

    optBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        if (solved) return;
        const key = btn.getAttribute('data-key');
        if (key === 'cut') {
          solved = true;
          clearStates();
          optBtns.forEach((b) => {
            b.disabled = true;
            if (b.getAttribute('data-key') === 'cut') {
              b.classList.add('is-correct');
              const st = b.querySelector('.learn-opt__state');
              if (st) st.innerHTML = icon('check', 20);
            }
          });
          gameSolved(0);
          const skipBtn0 = body.querySelector('[data-role="skip-game"]');
          if (skipBtn0) skipBtn0.hidden = true;
          sfx('success');
          setFeedback(fb, 'success', '对了，剪纸就是红纸剪出来的。');
          actions.innerHTML = nextButtonHtml('下一关');
          const nb = actions.querySelector('[data-role="next"]');
          if (nb) {
            nb.addEventListener('click', () => {
              sfx('click');
              nextGame(0);
            });
            try {
              nb.focus({ preventScroll: true });
            } catch (err) {
              /* ignore */
            }
          }
        } else {
          const opt = defs.find((o) => o.key === key);
          clearStates();
          btn.classList.remove('is-wrong');
          void btn.offsetWidth;
          btn.classList.add('is-wrong');
          const st = btn.querySelector('.learn-opt__state');
          if (st) st.innerHTML = icon('close', 20);
          setFeedback(fb, 'error', (opt && opt.wrong) || '再仔细看看，这一幅不是剪纸。');
          sfx('error');
        }
      });
    });
  }

  /* ---------- 第 2 关：配对 ---------- */
  function renderPair(body) {
    const leftDefs = shuffle(PAIR_DEFS);
    const rightDefs = shuffle(PAIR_DEFS);
    body.innerHTML = `
      <article class="learn-game learn-game--pair" tabindex="-1" aria-labelledby="gameQ">
        <div class="learn-game__head">
          <div>
            <p class="learn-game__kicker"><span class="learn-chip">第 2 关</span>配对</p>
            <h2 class="learn-game__q" id="gameQ">把纹样和寓意配成对</h2>
            <p class="learn-game__sub">先点左边，再点右边。</p>
          </div>
          <button type="button" class="learn-skipgame" data-role="skip-game">跳过这关</button>
        </div>
        <div class="learn-pair">
          <svg class="learn-pair__lines" aria-hidden="true" focusable="false"></svg>
          <div class="learn-pair__col learn-pair__col--left" role="group" aria-label="纹样">
            ${leftDefs
              .map(
                (p) => `
              <button type="button" class="learn-pair__card learn-pair__left" data-pair="${p.id}" aria-pressed="false">
                <span class="learn-pair__icon" aria-hidden="true">${motifSvg(p.id)}</span>
                <span class="learn-pair__name">${esc(p.name)}</span>
                <span class="learn-pair__check" aria-hidden="true"></span>
              </button>`,
              )
              .join('')}
          </div>
          <div class="learn-pair__col learn-pair__col--right" role="group" aria-label="寓意">
            ${rightDefs
              .map(
                (p) => `
              <button type="button" class="learn-pair__card learn-pair__right" data-pair="${p.id}" aria-label="寓意：${esc(p.meaning)}">
                <span class="learn-pair__glyph">${esc(p.meaning)}</span>
                <span class="learn-pair__check" aria-hidden="true"></span>
              </button>`,
              )
              .join('')}
          </div>
        </div>
        <div class="learn-feedback" id="gameFeedback" role="status" aria-live="polite" hidden></div>
        <div class="learn-game__actions" id="gameActions"></div>
      </article>`;
    const fb = body.querySelector('#gameFeedback');
    const actions = body.querySelector('#gameActions');
    const board = body.querySelector('.learn-pair');
    const svg = body.querySelector('.learn-pair__lines');
    const leftBtns = Array.from(body.querySelectorAll('.learn-pair__left'));
    const rightBtns = Array.from(body.querySelectorAll('.learn-pair__right'));
    const paired = new Map();
    let selectedLeft = null;
    let solved = false;
    bindSkipGame(body, 1);
    const pairOf = (id) => PAIR_DEFS.find((p) => p.id === id) || null;

    function drawLines() {
      if (!board || !svg) return;
      const br = board.getBoundingClientRect();
      if (!br.width || !br.height) return;
      svg.setAttribute('viewBox', `0 0 ${br.width.toFixed(1)} ${br.height.toFixed(1)}`);
      svg.setAttribute('width', br.width.toFixed(1));
      svg.setAttribute('height', br.height.toFixed(1));
      let out = '';
      paired.forEach((rightId, leftId) => {
        const l = board.querySelector(`.learn-pair__left[data-pair="${leftId}"]`);
        const r = board.querySelector(`.learn-pair__right[data-pair="${rightId}"]`);
        if (!l || !r) return;
        const lr = l.getBoundingClientRect();
        const rr = r.getBoundingClientRect();
        const x1 = lr.right - br.left;
        const y1 = lr.top + lr.height / 2 - br.top;
        const x2 = rr.left - br.left;
        const y2 = rr.top + rr.height / 2 - br.top;
        const dx = Math.max(22, (x2 - x1) * 0.42);
        out += `<path class="learn-pair__line" d="M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${(x1 + dx).toFixed(1)} ${y1.toFixed(1)}, ${(x2 - dx).toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}" pathLength="1" fill="none" stroke="${RED}" stroke-width="2.6" stroke-linecap="round" opacity=".82"/>`;
        out += `<circle cx="${x1.toFixed(1)}" cy="${y1.toFixed(1)}" r="3.6" fill="${RED}"/><circle cx="${x2.toFixed(1)}" cy="${y2.toFixed(1)}" r="3.6" fill="${RED}"/>`;
      });
      svg.innerHTML = out;
    }

    function clearWrong() {
      leftBtns.concat(rightBtns).forEach((b) => b.classList.remove('is-wrong'));
    }

    function focusNextLeft() {
      const next = leftBtns.find((b) => !paired.has(b.getAttribute('data-pair')));
      if (next) {
        try {
          next.focus({ preventScroll: true });
        } catch (err) {
          /* ignore */
        }
      }
    }

    leftBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-pair');
        if (solved || paired.has(id)) return;
        clearWrong();
        if (selectedLeft === id) {
          selectedLeft = null;
          btn.classList.remove('is-selected');
          btn.setAttribute('aria-pressed', 'false');
          return;
        }
        selectedLeft = id;
        leftBtns.forEach((b) => {
          const on = b.getAttribute('data-pair') === id;
          b.classList.toggle('is-selected', on);
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        sfx('click');
      });
    });

    rightBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const rightId = btn.getAttribute('data-pair');
        if (solved || paired.has(rightId)) return;
        if (!selectedLeft) {
          setFeedback(fb, 'info', '先点左边的纹样。');
          return;
        }
        const leftId = selectedLeft;
        const p = pairOf(leftId);
        if (rightId === leftId) {
          paired.set(leftId, rightId);
          clearWrong();
          const lb = leftBtns.find((b) => b.getAttribute('data-pair') === leftId);
          if (lb) {
            lb.classList.remove('is-selected', 'is-wrong');
            lb.classList.add('is-paired');
            lb.setAttribute('aria-pressed', 'false');
            lb.disabled = true;
            const chk = lb.querySelector('.learn-pair__check');
            if (chk) chk.innerHTML = icon('check', 16);
          }
          btn.classList.add('is-paired');
          btn.disabled = true;
          const chk2 = btn.querySelector('.learn-pair__check');
          if (chk2) chk2.innerHTML = icon('check', 16);
          selectedLeft = null;
          drawLines();
          if (paired.size >= PAIR_DEFS.length) {
            solved = true;
            gameSolved(1);
            const skipBtn1 = body.querySelector('[data-role="skip-game"]');
            if (skipBtn1) skipBtn1.hidden = true;
            sfx('success');
            setFeedback(fb, 'success', '四个都配上了。');
            actions.innerHTML = nextButtonHtml('下一关');
            const nb = actions.querySelector('[data-role="next"]');
            if (nb) {
              nb.addEventListener('click', () => {
                sfx('click');
                nextGame(1);
              });
              try {
                nb.focus({ preventScroll: true });
              } catch (err) {
                /* ignore */
              }
            }
          } else {
            sfx('place');
            setFeedback(fb, 'success', p.done);
            focusNextLeft();
          }
        } else {
          clearWrong();
          const lb = leftBtns.find((b) => b.getAttribute('data-pair') === leftId);
          if (lb) {
            lb.classList.remove('is-wrong');
            void lb.offsetWidth;
            lb.classList.add('is-wrong');
          }
          btn.classList.remove('is-wrong');
          void btn.offsetWidth;
          btn.classList.add('is-wrong');
          setFeedback(fb, 'error', `没配上。${p.hint}`);
          sfx('error');
        }
      });
    });

    const onResize = () => drawLines();
    window.addEventListener('resize', onResize);
    let ro = null;
    if (typeof ResizeObserver === 'function' && board) {
      try {
        ro = new ResizeObserver(() => drawLines());
        ro.observe(board);
      } catch (err) {
        ro = null;
      }
    }
    pairCleanup = () => {
      window.removeEventListener('resize', onResize);
      if (ro) {
        try {
          ro.disconnect();
        } catch (err) {
          /* ignore */
        }
      }
    };
    drawLines();
  }

  /* ---------- 第 3 关：找对称 ---------- */
  function renderSymmetry(body) {
    const labels = { rosette: '团花', branch: '花枝', butterfly: '蝴蝶', fish: '游鱼' };
    const defs = shuffle([
      {
        key: 'rosette',
        correct: true,
        image: symmetryRosetteSvg(),
        wrong: '',
      },
      {
        key: 'branch',
        correct: false,
        image: symmetryBranchSvg(),
        wrong: '这枝花左右不一样。',
      },
      {
        key: 'butterfly',
        correct: false,
        image: symmetryButterflySvg(),
        wrong: '这只蝴蝶两边翅膀不一样。',
      },
      {
        key: 'fish',
        correct: false,
        image: symmetryFishSvg(),
        wrong: '这条鱼头尾各一边，不对称。',
      },
    ]).map((o, i) => ({ ...o, letter: letterOf(i), label: labels[o.key] || '窗花' }));
    body.innerHTML = `
      <article class="learn-game learn-game--sym" tabindex="-1" aria-labelledby="gameQ">
        <div class="learn-game__head">
          <div>
            <p class="learn-game__kicker"><span class="learn-chip">第 3 关</span>找对称</p>
            <h2 class="learn-game__q" id="gameQ">哪一张左右对称？</h2>
            <p class="learn-game__sub">拿不准就点「放大」。</p>
          </div>
          <button type="button" class="learn-skipgame" data-role="skip-game">跳过这关</button>
        </div>
        <div class="learn-opts learn-opts--pick" role="group" aria-label="四个选项">
          ${defs
            .map(
              (o) => `
            <div class="learn-optwrap">
              <button type="button" class="learn-opt" data-key="${o.key}" aria-label="选项 ${o.letter}：${esc(o.label)}">
                <img class="learn-opt__img" src="${esc(o.image)}" alt="选项 ${o.letter}：${esc(o.label)}" draggable="false" decoding="async" />
                <span class="learn-opt__letter" aria-hidden="true">${o.letter}</span>
                <span class="learn-opt__state" aria-hidden="true"></span>
              </button>
              <button type="button" class="learn-zoombtn" data-zoom="${o.key}" aria-label="放大查看选项 ${o.letter}">
                ${icon('zoom', 15)}<span>放大</span>
              </button>
            </div>`,
            )
            .join('')}
        </div>
        <div class="learn-feedback" id="gameFeedback" role="status" aria-live="polite" hidden></div>
        <div class="learn-game__actions" id="gameActions"></div>
      </article>`;
    const fb = body.querySelector('#gameFeedback');
    const actions = body.querySelector('#gameActions');
    const optBtns = Array.from(body.querySelectorAll('.learn-opt'));
    let solved = false;
    bindSkipGame(body, 2);

    function clearStates() {
      optBtns.forEach((b) => {
        b.classList.remove('is-wrong', 'is-correct');
        const st = b.querySelector('.learn-opt__state');
        if (st) st.innerHTML = '';
      });
    }

    body.querySelectorAll('[data-zoom]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const o = defs.find((d) => d.key === btn.getAttribute('data-zoom'));
        if (!o) return;
        sfx('click');
        openModal({
          panelClass: 'learn-zoompanel',
          labelledBy: 'learn-zoom-title',
          html: `
            <button type="button" class="pb-icon-btn learn-modal__close" data-modal-close="1" data-autofocus aria-label="关闭放大图">${icon('close', 20)}</button>
            <p class="pb-eyebrow" id="learn-zoom-title">放大看 · 选项 ${o.letter}</p>
            <div class="learn-zoompanel__imgwrap">
              <img src="${esc(o.image)}" alt="选项 ${o.letter}：${esc(o.label)}，放大图" draggable="false" />
            </div>
            <p class="learn-zoompanel__hint">左右两边能重合吗？</p>
          `,
        });
      });
    });

    optBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        if (solved) return;
        const key = btn.getAttribute('data-key');
        if (key === 'rosette') {
          solved = true;
          clearStates();
          optBtns.forEach((b) => {
            b.disabled = true;
            if (b.getAttribute('data-key') === 'rosette') {
              b.classList.add('is-correct');
              const st = b.querySelector('.learn-opt__state');
              if (st) st.innerHTML = icon('check', 20);
            }
          });
          gameSolved(2);
          const skipBtn2 = body.querySelector('[data-role="skip-game"]');
          if (skipBtn2) skipBtn2.hidden = true;
          sfx('success');
          setFeedback(fb, 'success', '对，沿中线对折，两边能重合。');
          actions.innerHTML = nextButtonHtml('下一关');
          const nb = actions.querySelector('[data-role="next"]');
          if (nb) {
            nb.addEventListener('click', () => {
              sfx('click');
              nextGame(2);
            });
            try {
              nb.focus({ preventScroll: true });
            } catch (err) {
              /* ignore */
            }
          }
        } else {
          const def = defs.find((d) => d.key === key);
          clearStates();
          btn.classList.remove('is-wrong');
          void btn.offsetWidth;
          btn.classList.add('is-wrong');
          const st = btn.querySelector('.learn-opt__state');
          if (st) st.innerHTML = icon('close', 20);
          setFeedback(fb, 'error', (def && def.wrong) || '再仔细看看，这一张左右并不一样。');
          sfx('error');
        }
      });
    });
  }

  /* ---------- 第 4 关：选吉祥（3 道场景题，看照片选窗花） ---------- */
  function renderLucky(body) {
    const catalog = catalogList();
    const rounds = [];
    for (const r of LUCKY_ROUNDS) {
      const opts = r.options.map((id) => catalogById(id)).filter(Boolean);
      const ans = catalogById(r.answer);
      if (ans && opts.some((f) => f.id === ans.id)) rounds.push({ ...r, opts, ans });
    }
    if (!rounds.length) {
      gs.skipped[3] = true;
      body.innerHTML = `
        <article class="learn-game learn-game--lucky" tabindex="-1" aria-labelledby="gameQ">
          <div class="learn-game__head">
            <div>
              <p class="learn-game__kicker"><span class="learn-chip">第 4 关</span>选吉祥</p>
              <h2 class="learn-game__q" id="gameQ">窗花图片没加载出来，先跳过这关。</h2>
            </div>
          </div>
          <div class="learn-game__actions"><button type="button" class="pb-btn pb-btn--primary" data-role="next">下一关${icon('arrowRight', 18)}</button></div>
        </article>`;
      const nb = body.querySelector('[data-role="next"]');
      if (nb) nb.addEventListener('click', () => { sfx('click'); nextGame(3); });
      return;
    }
    let round = 0;
    let solvedAll = false;

    function paint() {
      const r = rounds[round];
      const options = shuffle(r.opts.slice()).map((f, i) => ({
        f,
        letter: letterOf(i),
        catIndex: Math.max(0, catalog.findIndex((x) => x.id === f.id)),
      }));
      body.innerHTML = `
        <article class="learn-game learn-game--lucky" tabindex="-1" aria-labelledby="gameQ">
          <div class="learn-game__head">
            <div>
              <p class="learn-game__kicker"><span class="learn-chip">第 4 关</span>选吉祥<span class="learn-game__round">第 ${round + 1} / ${rounds.length} 题</span></p>
              <h2 class="learn-game__q" id="gameQ">${esc(r.question)}</h2>
              <p class="learn-game__sub">看场景，点一枚合适的窗花。</p>
            </div>
            <button type="button" class="learn-skipgame" data-role="skip-game">跳过这关</button>
          </div>
          <div class="learn-opts learn-opts--pick" role="group" aria-label="四个选项">
            ${options
              .map(
                (o) => `
              <div class="learn-optwrap">
                <button type="button" class="learn-opt" data-key="${esc(o.f.id)}" aria-label="选项 ${o.letter}">
                  <img class="learn-opt__img" src="${esc(catalogImage(o.f, o.catIndex))}" alt="选项 ${o.letter} 的图片" data-fallback="${esc(catalogFallbackFor(o.f, o.catIndex))}" draggable="false" decoding="async" />
                  <span class="learn-opt__letter" aria-hidden="true">${o.letter}</span>
                  <span class="learn-opt__state" aria-hidden="true"></span>
                </button>
              </div>`,
              )
              .join('')}
          </div>
          <div class="learn-feedback" id="gameFeedback" role="status" aria-live="polite" hidden></div>
          <div class="learn-game__actions" id="gameActions"></div>
        </article>`;
      const fb = body.querySelector('#gameFeedback');
      const actions = body.querySelector('#gameActions');
      const optBtns = Array.from(body.querySelectorAll('.learn-opt'));
      let solved = false;
      bindSkipGame(body, 3);
      if (solvedAll) {
        const sb = body.querySelector('[data-role="skip-game"]');
        if (sb) sb.hidden = true;
      }

      function clearStates() {
        optBtns.forEach((b) => {
          b.classList.remove('is-wrong', 'is-correct');
          const st = b.querySelector('.learn-opt__state');
          if (st) st.innerHTML = '';
        });
      }

      optBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          if (solved) return;
          const picked = btn.getAttribute('data-key');
          if (picked === r.answer) {
            solved = true;
            clearStates();
            optBtns.forEach((b) => {
              b.disabled = true;
              if (b.getAttribute('data-key') === r.answer) {
                b.classList.add('is-correct');
                const st = b.querySelector('.learn-opt__state');
                if (st) st.innerHTML = icon('check', 20);
              }
            });
            const last = round >= rounds.length - 1;
            if (last) {
              solvedAll = true;
              gameSolved(3);
              const sb = body.querySelector('[data-role="skip-game"]');
              if (sb) sb.hidden = true;
            }
            sfx('success');
            setFeedback(fb, 'success', r.success);
            actions.innerHTML = nextButtonHtml(last ? '下一关' : '下一题');
            const nb = actions.querySelector('[data-role="next"]');
            if (nb) {
              nb.addEventListener('click', () => {
                sfx('click');
                if (last) {
                  nextGame(3);
                } else {
                  round += 1;
                  paint();
                  const fo = body.querySelector('.learn-opt');
                  if (fo) {
                    try {
                      fo.focus({ preventScroll: true });
                    } catch (err) {
                      /* ignore */
                    }
                  }
                }
              });
              try {
                nb.focus({ preventScroll: true });
              } catch (err) {
                /* ignore */
              }
            }
          } else {
            clearStates();
            btn.classList.remove('is-wrong');
            void btn.offsetWidth;
            btn.classList.add('is-wrong');
            const st = btn.querySelector('.learn-opt__state');
            if (st) st.innerHTML = icon('close', 20);
            setFeedback(fb, 'error', r.hint);
            sfx('error');
          }
        });
      });
    }
    paint();
  }

  /* ---------- 第 5 关：排工序（折 → 画 → 剪 → 揭 → 贴） ---------- */
  function renderOrder(body) {
    const order = ORDER_STEPS.map((s) => s.id);
    const cards = shuffle(ORDER_STEPS.slice());
    body.innerHTML = `
      <article class="learn-game learn-game--order" tabindex="-1" aria-labelledby="gameQ">
        <div class="learn-game__head">
          <div>
            <p class="learn-game__kicker"><span class="learn-chip">第 5 关</span>排工序</p>
            <h2 class="learn-game__q" id="gameQ">把剪窗花的五步按顺序排好</h2>
            <p class="learn-game__sub">从第一步开始点，点错就重来。</p>
          </div>
          <button type="button" class="learn-skipgame" data-role="skip-game">跳过这关</button>
        </div>
        <ol class="learn-order__slots" id="orderSlots" aria-label="工序顺序">
          ${[0, 1, 2, 3, 4].map((i) => `<li class="learn-order__slot" data-slot="${i}"><span class="learn-order__slotno" aria-hidden="true">${i + 1}</span><span class="learn-order__slotname"></span></li>`).join('')}
        </ol>
        <div class="learn-order__cards" id="orderCards" role="group" aria-label="工序卡片">
          ${cards
            .map(
              (c) => `
            <button type="button" class="learn-order__card" data-step="${c.id}">
              <span class="learn-order__ico" aria-hidden="true">${stepMiniSvg(c.mini)}</span>
              <span class="learn-order__name">${esc(c.name)}</span>
              <span class="learn-order__desc">${esc(c.desc)}</span>
            </button>`,
            )
            .join('')}
        </div>
        <div class="learn-feedback" id="gameFeedback" role="status" aria-live="polite" hidden></div>
        <div class="learn-game__actions" id="gameActions"></div>
      </article>`;
    const fb = body.querySelector('#gameFeedback');
    const actions = body.querySelector('#gameActions');
    const slotEls = Array.from(body.querySelectorAll('.learn-order__slot'));
    const cardBtns = Array.from(body.querySelectorAll('.learn-order__card'));
    let placed = [];
    let solved = false;
    bindSkipGame(body, 4);

    function paintSlots() {
      slotEls.forEach((el, i) => {
        const step = ORDER_STEPS.find((s) => s.id === placed[i]);
        el.classList.toggle('is-filled', !!step);
        const nm = el.querySelector('.learn-order__slotname');
        if (nm) nm.textContent = step ? step.name : '';
      });
    }

    function resetOrder() {
      placed = [];
      cardBtns.forEach((b) => {
        b.disabled = false;
        b.classList.remove('is-placed');
      });
      paintSlots();
    }

    cardBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        if (solved || placed.length >= order.length) return;
        const id = btn.getAttribute('data-step');
        const expected = order[placed.length];
        if (id === expected) {
          cardBtns.forEach((b) => b.classList.remove('is-wrong'));
          placed.push(id);
          btn.disabled = true;
          btn.classList.add('is-placed');
          paintSlots();
          sfx('place');
          if (placed.length === order.length) {
            solved = true;
            gameSolved(4);
            const sb = body.querySelector('[data-role="skip-game"]');
            if (sb) sb.hidden = true;
            sfx('success');
            setFeedback(fb, 'success', '排好了：折、画、剪、揭、贴。');
            actions.innerHTML = nextButtonHtml('查看结果');
            const nb = actions.querySelector('[data-role="next"]');
            if (nb) {
              nb.addEventListener('click', () => {
                sfx('click');
                nextGame(4);
              });
              try {
                nb.focus({ preventScroll: true });
              } catch (err) {
                /* ignore */
              }
            }
          } else {
            setFeedback(fb, 'info', '对，接着来。');
            const nextCard = cardBtns.find((b) => !b.disabled);
            if (nextCard) {
              try {
                nextCard.focus({ preventScroll: true });
              } catch (err) {
                /* ignore */
              }
            }
          }
        } else {
          sfx('error');
          setFeedback(fb, 'error', '顺序不对，从头再来。');
          resetOrder();
          btn.classList.remove('is-wrong');
          void btn.offsetWidth;
          btn.classList.add('is-wrong');
          try {
            btn.focus({ preventScroll: true });
          } catch (err) {
            /* ignore */
          }
        }
      });
    });
  }

  /* ---------- 小游戏完成摘要 ---------- */
  function renderGamesSummary(body) {
    const completed = clamp(Number(ml().miniGamesCompleted) || 0, 0, GAME_COUNT);
    const left = GAME_COUNT - completed;
    let title = '';
    let desc = '';
    if (completed >= GAME_COUNT) {
      title = '五关全过。';
      desc = '眼力不错，去看真窗花吧。';
    } else if (completed === 0) {
      title = '五关先跳过了。';
      desc = '想玩了随时回来。';
    } else {
      title = `过了 ${completed} 关。`;
      desc = `还有 ${left} 关，想玩可以再来。`;
    }
    body.innerHTML = `
      <article class="learn-games__summary learn-game" tabindex="-1" aria-labelledby="gameQ">
        <div class="learn-summary__seal" aria-hidden="true">${icon(completed >= GAME_COUNT ? 'sparkle' : 'book', 30)}</div>
        <h2 class="learn-summary__title" id="gameQ">${esc(title)}</h2>
        <p class="learn-summary__stat">已完成 <strong>${completed}</strong> / ${GAME_COUNT} 个小游戏</p>
        <div class="learn-summary__dots" aria-hidden="true">
          ${GAME_META.map((_, i) => `<span class="${i < completed ? 'is-on' : ''}">${i < completed ? icon('check', 13) : '–'}</span>`).join('')}
        </div>
        <p class="learn-summary__desc">${esc(desc)}</p>
        <div class="learn-summary__actions">
          <button type="button" class="pb-btn pb-btn--ghost" data-role="replay">${icon('redo', 17)}再玩一次</button>
          <button type="button" class="pb-btn pb-btn--primary" data-role="go-next">下一步${icon('arrowRight', 18)}</button>
        </div>
      </article>`;
    const replay = body.querySelector('[data-role="replay"]');
    if (replay) {
      replay.addEventListener('click', () => {
        sfx('click');
        updateState((s) => {
          s.mainLoop.miniGamesCompleted = 0;
          s.mainLoop.miniGamesDone = false;
        });
        gs = {
          index: 0,
          done: GAME_META.map(() => false),
          skipped: GAME_META.map(() => false),
          phase: 'play',
        };
        scrollTop('smooth');
        renderGame();
      });
    }
    const goNext = body.querySelector('[data-role="go-next"]');
    if (goNext) {
      goNext.addEventListener('click', () => {
        sfx('click');
        goStage(2);
      });
    }
  }

  /* ==========================================================================
     阶段 2：赏窗花（10 枚，点击放大，记入 viewedFlowers）
     ========================================================================== */
  function flowerThumbHtml(f, i) {
    const fb = catalogFallbackFor(f, i);
    return `<img class="learn-flower__img" src="${esc(catalogImage(f, i))}" alt="" data-fallback="${esc(fb)}" draggable="false" decoding="async" />`;
  }

  function galleryCardHtml(f, i, isViewed) {
    return `
      <li class="learn-flower learn-gcard${isViewed ? ' is-viewed' : ''}" data-id="${esc(f.id)}">
        <button type="button" class="learn-flower__btn" data-open="${esc(f.id)}" aria-label="放大查看窗花：${esc(f.name || '窗花')}，寓意${esc(f.meaning || '吉祥')}">
          <span class="learn-flower__imgwrap">
            ${flowerThumbHtml(f, i)}
            <span class="learn-flower__viewed" aria-hidden="true">${icon('check', 11)}已赏</span>
          </span>
          <span class="learn-flower__info">
            <span class="learn-flower__name">${esc(f.name || '窗花')}</span>
            <span class="learn-flower__meaning">寓意 · ${esc(f.meaning || '吉祥')}</span>
          </span>
        </button>
      </li>`;
  }

  function markViewed(id) {
    if (!id) return;
    const cur = ml().viewedFlowers;
    if (Array.isArray(cur) && cur.includes(id)) return;
    updateState((s) => {
      const list = Array.isArray(s.mainLoop.viewedFlowers) ? s.mainLoop.viewedFlowers.slice() : [];
      if (!list.includes(id)) list.push(id);
      s.mainLoop.viewedFlowers = list;
    });
  }

  function mountGallery() {
    const catalog = catalogList();
    const viewed = new Set((ml().viewedFlowers || []).filter((id) => catalog.some((f) => f.id === id)));
    setHeaderAction('');
    actionHandlers = {};
    stageEl.innerHTML = `
      <section class="learn-gallery" aria-labelledby="learn-title">
        <header class="learn-stagehead">
          <h1 class="learn-title" id="learn-title">先看看窗花</h1>
        </header>
        <div class="learn-gallery__meta">
          <span class="learn-count learn-gallery__count">已赏 <b id="galleryViewedCount">${viewed.size}</b> / ${catalog.length}</span>
        </div>
        ${
          catalog.length
            ? `<ul class="learn-gallery__grid" id="galleryGrid" role="list">${catalog.map((f, i) => galleryCardHtml(f, i, viewed.has(f.id))).join('')}</ul>`
            : '<p class="learn-emptyline">窗花目录是空的，先点下一步吧。</p>'
        }
      </section>`;
    setFooter(`
      <div class="learn-footer__status">
        <span class="learn-count">已赏 <b id="footViewed">${viewed.size}</b> / ${catalog.length}</span>
        <span class="learn-footer__hint" id="galleryHint"${viewed.size >= GALLERY_MIN_VIEWED ? ' hidden' : ''}>至少看 ${GALLERY_MIN_VIEWED} 枚</span>
      </div>
      <div class="learn-footer__actions">
        <button type="button" class="pb-btn pb-btn--primary learn-cta" data-fa="next" id="galleryNext"${viewed.size >= GALLERY_MIN_VIEWED ? '' : ' disabled aria-disabled="true"'}${viewed.size >= GALLERY_MIN_VIEWED ? '' : ` title="至少看 ${GALLERY_MIN_VIEWED} 枚"`}>下一步${icon('arrowRight', 18)}</button>
      </div>`);
    footerHandlers = {
      next: () => {
        if (galleryViewedCount() < GALLERY_MIN_VIEWED) {
          toast(`至少看 ${GALLERY_MIN_VIEWED} 枚`, 'info');
          return;
        }
        goStage(3);
      },
    };

    function galleryViewedCount() {
      const ids = new Set(ml().viewedFlowers || []);
      let n = 0;
      rootEl.querySelectorAll('.learn-gcard').forEach((li) => {
        if (ids.has(li.getAttribute('data-id'))) n += 1;
      });
      return n;
    }

    function updateViewedUI() {
      const ids = new Set(ml().viewedFlowers || []);
      let count = 0;
      rootEl.querySelectorAll('.learn-gcard').forEach((li) => {
        const id = li.getAttribute('data-id');
        const on = ids.has(id);
        li.classList.toggle('is-viewed', on);
        if (on) count += 1;
      });
      const a = rootEl.querySelector('#galleryViewedCount');
      if (a) a.textContent = String(count);
      const b = rootEl.querySelector('#footViewed');
      if (b) b.textContent = String(count);
      const hint = rootEl.querySelector('#galleryHint');
      if (hint) {
        hint.hidden = count >= GALLERY_MIN_VIEWED;
        hint.textContent = `至少看 ${GALLERY_MIN_VIEWED} 枚`;
      }
      const nextBtn = rootEl.querySelector('#galleryNext');
      if (nextBtn) {
        const blocked = count < GALLERY_MIN_VIEWED;
        nextBtn.disabled = blocked;
        nextBtn.setAttribute('aria-disabled', blocked ? 'true' : 'false');
        if (blocked) nextBtn.setAttribute('title', `至少看 ${GALLERY_MIN_VIEWED} 枚`);
        else nextBtn.removeAttribute('title');
      }
    }

    function openLightbox(startIndex) {
      if (!catalog.length) return;
      let current = clamp(startIndex, 0, catalog.length - 1);
      const modal = openModal({
        panelClass: 'learn-lightbox',
        labelledBy: 'learn-lb-title',
        closeOnBackdrop: true,
        html: `
          <button type="button" class="pb-icon-btn learn-modal__close" data-modal-close="1" data-autofocus aria-label="关闭大图">${icon('close', 20)}</button>
          <div class="learn-lightbox__media">
            <img class="learn-lightbox__img" id="lbImg" src="" alt="" draggable="false" />
            <span class="learn-lightbox__idx" id="lbIdx" aria-hidden="true"></span>
          </div>
          <div class="learn-lightbox__body">
            <p class="pb-eyebrow" id="lbOrder">第 1 / ${catalog.length} 枚</p>
            <h2 class="learn-lightbox__name" id="learn-lb-title"></h2>
            <div class="learn-lightbox__tags">
              <span class="pb-tag pb-tag--red" id="lbMeaning"></span>
              <span class="pb-tag" id="lbRegion"></span>
            </div>
            <p class="learn-lightbox__desc" id="lbDesc"></p>
            <div class="learn-lightbox__nav">
              <button type="button" class="pb-btn pb-btn--ghost pb-btn--sm" data-lb="prev" aria-label="上一枚窗花">${icon('arrowLeft', 16)}上一枚</button>
              <span class="learn-lightbox__count" id="lbCount" aria-hidden="true"></span>
              <button type="button" class="pb-btn pb-btn--ghost pb-btn--sm" data-lb="next" aria-label="下一枚窗花">下一枚${icon('arrowRight', 16)}</button>
            </div>
            <p class="learn-lightbox__tip">Esc 关闭 · ← → 翻页</p>
          </div>`,
        onKey: (e) => {
          if (e.key === 'ArrowLeft') {
            e.preventDefault();
            step(-1);
          } else if (e.key === 'ArrowRight') {
            e.preventDefault();
            step(1);
          }
        },
      });
      const q = (sel) => modal.panel.querySelector(sel);
      function paint() {
        const f = catalog[current];
        const idx = current;
        const img = q('#lbImg');
        if (img) {
          const fb = catalogFallbackFor(f, idx);
          img.setAttribute('data-fallback', fb);
          img.removeAttribute('data-fallback-used');
          img.src = catalogImage(f, idx);
          img.alt = `${f.name || '窗花'}，寓意${f.meaning || '吉祥'}`;
        }
        const setText = (sel, text) => {
          const el = q(sel);
          if (el) el.textContent = text;
        };
        setText('#lbOrder', `第 ${idx + 1} / ${catalog.length} 枚`);
        setText('#learn-lb-title', f.name || '窗花');
        setText('#lbMeaning', `寓意 · ${f.meaning || '吉祥'}`);
        setText('#lbRegion', f.region || '民间');
        setText('#lbDesc', f.desc || '');
        setText('#lbCount', `${idx + 1} / ${catalog.length}`);
        const idxEl = q('#lbIdx');
        if (idxEl) idxEl.textContent = String(idx + 1).padStart(2, '0');
        markViewed(f.id);
        updateViewedUI();
      }
      function step(d) {
        current = (current + d + catalog.length) % catalog.length;
        sfx('click');
        paint();
      }
      modal.panel.addEventListener('click', (e) => {
        const nav = e.target.closest ? e.target.closest('[data-lb]') : null;
        if (!nav) return;
        e.preventDefault();
        step(nav.getAttribute('data-lb') === 'next' ? 1 : -1);
      });
      paint();
    }

    const grid = rootEl.querySelector('#galleryGrid');
    if (grid) {
      grid.addEventListener('click', (e) => {
        const btn = e.target.closest ? e.target.closest('[data-open]') : null;
        if (!btn) return;
        const id = btn.getAttribute('data-open');
        const idx = catalog.findIndex((f) => f.id === id);
        if (idx < 0) return;
        sfx('click');
        openLightbox(idx);
      });
    }
    scrollTop('auto');
  }

  /* ==========================================================================
     阶段 3：选窗花（最多 5，至少 1；确认时同步 ownedFlowers / chosenFlowers）
     ========================================================================== */
  function mountChoose() {
    const catalog = catalogList();
    const selected = [];
    for (const id of ml().chosenFlowers || []) {
      if (catalog.some((f) => f.id === id) && !selected.includes(id) && selected.length < 5) selected.push(id);
    }
    setHeaderAction('');
    actionHandlers = {};
    stageEl.innerHTML = `
      <section class="learn-choose" aria-labelledby="learn-title">
        <header class="learn-stagehead">
          <h1 class="learn-title" id="learn-title">挑几枚喜欢的</h1>
        </header>
        <div class="learn-choose__meta">
          <button type="button" class="learn-linkbtn" id="chooseClear" hidden>${icon('redo', 14)}清空</button>
        </div>
        <p class="learn-choose__picked" id="choosePicked" aria-live="polite" hidden></p>
        <ul class="learn-gallery__grid learn-choose__grid" id="chooseGrid" role="list">
          ${catalog
            .map(
              (f, i) => `
            <li class="learn-flower learn-pick" data-id="${esc(f.id)}">
              <button type="button" class="learn-flower__btn learn-pick__btn" data-pick="${esc(f.id)}" aria-pressed="false" aria-label="${esc(f.name || '窗花')}，寓意${esc(f.meaning || '吉祥')}，点按选择或取消">
                <span class="learn-flower__imgwrap">
                  ${flowerThumbHtml(f, i)}
                  <span class="learn-flower__viewed learn-pick__flag" aria-hidden="true">${icon('check', 11)}已选</span>
                  <span class="learn-pick__mark" aria-hidden="true">${icon('check', 15)}</span>
                </span>
                <span class="learn-flower__info">
                  <span class="learn-flower__name">${esc(f.name || '窗花')}</span>
                  <span class="learn-flower__meaning">寓意 · ${esc(f.meaning || '吉祥')}</span>
                </span>
              </button>
            </li>`,
            )
            .join('')}
        </ul>
      </section>`;
    setFooter(`
      <div class="learn-footer__status">
        <span class="learn-count learn-choose__count">已选 <b id="chooseCount">${selected.length}</b> / 5</span>
        <span class="learn-footer__hint" id="chooseHint">至少选 1 枚</span>
      </div>
      <div class="learn-footer__actions">
        <button type="button" class="pb-btn pb-btn--primary learn-cta" data-fa="confirm" id="chooseConfirm" disabled aria-disabled="true">确认选择${icon('arrowRight', 18)}</button>
      </div>`);

    function updateChooseUI() {
      const n = selected.length;
      const full = n >= 5;
      rootEl.querySelectorAll('.learn-pick').forEach((li) => {
        const id = li.getAttribute('data-id');
        const on = selected.includes(id);
        li.classList.toggle('is-selected', on);
        li.classList.toggle('is-locked', full && !on);
        const btn = li.querySelector('[data-pick]');
        if (btn) {
          btn.setAttribute('aria-pressed', on ? 'true' : 'false');
          if (full && !on) btn.setAttribute('aria-disabled', 'true');
          else btn.removeAttribute('aria-disabled');
        }
      });
      const countEl = rootEl.querySelector('#chooseCount');
      if (countEl) countEl.textContent = String(n);
      const hintEl = rootEl.querySelector('#chooseHint');
      if (hintEl) {
        const txt = full ? '选满了，点已选的能取消' : n === 0 ? '至少选 1 枚' : '';
        hintEl.textContent = txt;
        hintEl.hidden = !txt;
      }
      const confirmBtn = rootEl.querySelector('#chooseConfirm');
      if (confirmBtn) {
        confirmBtn.disabled = n === 0;
        confirmBtn.setAttribute('aria-disabled', n === 0 ? 'true' : 'false');
      }
      const clearBtn = rootEl.querySelector('#chooseClear');
      if (clearBtn) clearBtn.hidden = n === 0;
      const pickedEl = rootEl.querySelector('#choosePicked');
      if (pickedEl) {
        pickedEl.hidden = n === 0;
        if (n > 0) {
          pickedEl.innerHTML =
            '<span class="learn-choose__picked-label">已选：</span>' +
            selected
              .map((id) => {
                const f = catalogById(id);
                return `<button type="button" class="learn-pickedchip" data-unpick="${esc(id)}" aria-label="取消选择 ${esc(f ? f.name : id)}">${esc(f ? f.name : id)}${icon('close', 12)}</button>`;
              })
              .join('');
        } else {
          pickedEl.innerHTML = '';
        }
      }
    }

    function nudgeLocked(id) {
      const li = rootEl.querySelector(`.learn-pick[data-id="${id}"]`);
      if (!li) return;
      li.classList.remove('is-nudge');
      void li.offsetWidth;
      li.classList.add('is-nudge');
      window.setTimeout(() => {
        if (li && li.isConnected) li.classList.remove('is-nudge');
      }, 450);
    }

    function toggle(id) {
      const at = selected.indexOf(id);
      if (at >= 0) {
        selected.splice(at, 1);
        sfx('remove');
        updateChooseUI();
        return;
      }
      if (selected.length >= 5) {
        sfx('error');
        nudgeLocked(id);
        toast('最多选 5 枚', 'info');
        return;
      }
      selected.push(id);
      sfx('click');
      updateChooseUI();
    }

    function confirmChoose() {
      if (!selected.length) {
        toast('至少选 1 枚', 'info');
        return;
      }
      const ids = selected.slice(0, 5);
      const chosenSet = new Set(ids);
      updateState((s) => {
        s.mainLoop.chosenFlowers = ids.slice();
        const owned = Array.isArray(s.ownedFlowers) ? s.ownedFlowers : [];
        const next = [];
        const seen = new Set();
        for (const o of owned) {
          if (!o || typeof o.id !== 'string' || seen.has(o.id)) continue;
          if (o.source === 'chosen') {
            if (chosenSet.has(o.id)) {
              next.push({ id: o.id, source: 'chosen' });
              seen.add(o.id);
            }
          } else {
            next.push(o);
            seen.add(o.id);
          }
        }
        for (const id of ids) {
          if (!seen.has(id)) {
            next.push({ id, source: 'chosen' });
            seen.add(id);
          }
        }
        s.ownedFlowers = next;
        const ownedIds = new Set(next.map((o) => o.id));
        // 试贴引用只允许本轮选中的窗花
        const tp = s.mainLoop.trialPlacement && typeof s.mainLoop.trialPlacement === 'object' ? s.mainLoop.trialPlacement : {};
        s.mainLoop.trialPlacement = {
          s1: tp.s1 && chosenSet.has(tp.s1) ? tp.s1 : null,
          s2: tp.s2 && chosenSet.has(tp.s2) ? tp.s2 : null,
        };
        // 我的房子中不再拥有的窗花引用一并清空（保留其余贴花）
        if (Array.isArray(s.houseSlots)) {
          for (const slot of s.houseSlots) {
            if (slot && slot.flowerId && !ownedIds.has(slot.flowerId)) slot.flowerId = null;
          }
        }
      });
      sfx('success');
      goStage(4);
    }

    footerHandlers = {
      confirm: () => {
        confirmChoose();
      },
    };

    stageEl.addEventListener('click', (e) => {
      const pick = e.target.closest ? e.target.closest('[data-pick]') : null;
      if (pick) {
        e.preventDefault();
        toggle(pick.getAttribute('data-pick'));
        return;
      }
      const unpick = e.target.closest ? e.target.closest('[data-unpick]') : null;
      if (unpick) {
        e.preventDefault();
        toggle(unpick.getAttribute('data-unpick'));
        return;
      }
      const clear = e.target.closest ? e.target.closest('#chooseClear') : null;
      if (clear) {
        e.preventDefault();
        if (!selected.length) return;
        selected.length = 0;
        sfx('remove');
        updateChooseUI();
      }
    });
    updateChooseUI();
    scrollTop('auto');
  }

  /* ==========================================================================
     阶段 4：2D 教学试贴（2 个位置；只写 trialPlacement，不碰 houseSlots）
     ========================================================================== */
  const TRIAL_SLOTS = [
    { id: 's1', label: '正房 · 西窗', left: 29, top: 60.87 },
    { id: 's2', label: '正房 · 东窗', left: 71, top: 60.87 },
  ];

  function mountTrial() {
    setHeaderAction('');
    actionHandlers = {};
    const tp0 = ml().trialPlacement && typeof ml().trialPlacement === 'object' ? ml().trialPlacement : {};
    const chosenIds0 = new Set(chosenOwned().map((f) => f.id));
    const clean0 = {
      s1: tp0.s1 && chosenIds0.has(tp0.s1) ? tp0.s1 : null,
      s2: tp0.s2 && chosenIds0.has(tp0.s2) ? tp0.s2 : null,
    };
    if ((tp0.s1 || null) !== clean0.s1 || (tp0.s2 || null) !== clean0.s2) {
      updateState((s) => {
        s.mainLoop.trialPlacement = { s1: clean0.s1, s2: clean0.s2 };
      });
    }
    const hasChosen = chosenIds0.size > 0;
    stageEl.innerHTML = `
      <section class="learn-trial" aria-labelledby="learn-title">
        <header class="learn-stagehead">
          <h1 class="learn-title" id="learn-title">先在小院试贴</h1>
        </header>
        ${
          hasChosen
            ? ''
            : `<div class="learn-trial__empty" role="note">
                <span class="learn-trial__emptyico" aria-hidden="true">${icon('info', 20)}</span>
                <div><strong>还没选窗花</strong><p>先去挑几枚，回来再贴。</p></div>
                <button type="button" class="pb-btn pb-btn--ghost pb-btn--sm" data-trial-goto="choose">去选窗花${icon('arrowRight', 15)}</button>
              </div>`
        }
        <div class="learn-trial__grid">
          <div class="learn-trial__scene">
            <div class="learn-trial__house">
              ${trialHouseSvg()}
              ${TRIAL_SLOTS.map((s) => `<button type="button" class="learn-trial__slot" data-slot="${s.id}" style="left:${s.left}%;top:${s.top}%"></button>`).join('')}
            </div>
          </div>
          <aside class="learn-trial__side" aria-label="已选的窗花">
            <div class="learn-trial__card">
              <h2 class="learn-trial__cardtitle">已选的窗花 <span class="learn-count learn-count--sm">${hasChosen ? `${chosenIds0.size} 枚` : '0 枚'}</span></h2>
              <div id="trialChosenList"></div>
            </div>
          </aside>
        </div>
      </section>`;
    setFooter(`
      <div class="learn-footer__status">
        <span class="learn-count">已试贴 <b id="trialFootCount">0</b> / 2</span>
        <span class="learn-footer__hint" id="trialHint"></span>
      </div>
      <div class="learn-footer__actions">
        <button type="button" class="pb-btn pb-btn--ghost" data-fa="skip">跳过</button>
        <button type="button" class="pb-btn pb-btn--primary learn-cta" data-fa="next" id="trialNext">${hasChosen ? `下一步${icon('arrowRight', 18)}` : `去选窗花${icon('arrowRight', 18)}`}</button>
      </div>`);
    footerHandlers = {
      skip: () => goStage(5),
      next: () => {
        if (!chosenOwned().length) goStage(3);
        else goStage(5);
      },
    };

    function paintTrial() {
      if (!rootEl || !stageEl) return;
      const chosen = chosenOwned();
      const byId = new Map(chosen.map((f) => [f.id, f]));
      const tp = ml().trialPlacement && typeof ml().trialPlacement === 'object' ? ml().trialPlacement : {};
      let placed = 0;
      TRIAL_SLOTS.forEach((slot) => {
        const btn = rootEl.querySelector(`.learn-trial__slot[data-slot="${slot.id}"]`);
        if (!btn) return;
        const fid = tp[slot.id];
        const flower = fid ? byId.get(fid) : null;
        btn.classList.toggle('is-filled', !!flower);
        btn.classList.toggle('is-empty', !flower);
        btn.setAttribute('data-flower', flower ? flower.id : '');
        if (flower) {
          placed += 1;
          btn.setAttribute('aria-label', `${slot.label}，贴着「${flower.name || '窗花'}」。点一下换或取`);
          btn.innerHTML =
            `<span class="learn-trial__slot-tag">${esc(slot.label)}</span>` +
            `<img class="learn-trial__flower" src="${esc(flower.image || catalogImage(flower, 0))}" alt="" draggable="false" />` +
            `<span class="learn-trial__edit" aria-hidden="true">${icon('edit', 12)}</span>`;
        } else {
          btn.setAttribute('aria-label', `${slot.label}，空着。点一下选窗花`);
          btn.innerHTML =
            `<span class="learn-trial__slot-tag">${esc(slot.label)}</span>` +
            `<span class="learn-trial__plus" aria-hidden="true">${icon('plus', 20)}</span>` +
            `<span class="learn-trial__slot-text">贴这里</span>`;
        }
      });
      const footCount = rootEl.querySelector('#trialFootCount');
      if (footCount) footCount.textContent = String(placed);
      const hintEl = rootEl.querySelector('#trialHint');
      if (hintEl) {
        const txt = !chosen.length
          ? '还没选窗花'
          : placed === 0
            ? '点窗格试贴'
            : placed >= 2
              ? '贴好了'
              : '还能贴另一扇';
        hintEl.textContent = txt;
        hintEl.hidden = !txt;
      }
      const listEl = rootEl.querySelector('#trialChosenList');
      if (listEl) {
        if (!chosen.length) {
          listEl.innerHTML = `<div class="learn-trial__emptyside"><p>还没选。</p><button type="button" class="pb-btn pb-btn--ghost pb-btn--sm" data-trial-goto="choose">去选窗花${icon('arrowRight', 15)}</button></div>`;
        } else {
          listEl.innerHTML = `<ul class="learn-trial__chosen">${chosen
            .map(
              (f, i) => `
            <li class="learn-trial__chosenitem">
              <span class="learn-trial__chosenimg"><img src="${esc(catalogImage(f, i))}" alt="" data-fallback="${esc(catalogFallbackFor(f, i))}" draggable="false" /></span>
              <span class="learn-trial__chosenname">${esc(f.name || '窗花')}</span>
            </li>`,
            )
            .join('')}</ul>`;
        }
      }
    }

    function placeTrial(slotId, flowerId) {
      const allowedIds = new Set(chosenOwned().map((f) => f.id));
      if (!allowedIds.has(flowerId)) {
        toast('只能贴第 3 步选的窗花', 'error');
        return;
      }
      updateState((s) => {
        const tp = s.mainLoop.trialPlacement && typeof s.mainLoop.trialPlacement === 'object' ? s.mainLoop.trialPlacement : {};
        const next = {
          s1: tp.s1 && allowedIds.has(tp.s1) ? tp.s1 : null,
          s2: tp.s2 && allowedIds.has(tp.s2) ? tp.s2 : null,
        };
        next[slotId] = flowerId;
        s.mainLoop.trialPlacement = next;
      });
      sfx('place');
      paintTrial();
      const flower = chosenOwned().find((f) => f.id === flowerId);
      toast(`已贴上「${flower ? flower.name : '窗花'}」`, 'success');
      const el = rootEl.querySelector(`.learn-trial__slot[data-slot="${slotId}"]`);
      if (el && typeof el.focus === 'function') {
        try {
          el.focus({ preventScroll: true });
        } catch (err) {
          /* ignore */
        }
      }
    }

    function openPicker(slot) {
      if (typeof ctx.openFlowerPanel !== 'function') {
        toast('面板暂时打不开，等会儿再试。', 'error');
        return;
      }
      if (!chosenOwned().length) {
        toast('先去选窗花。', 'info');
        return;
      }
      const tp = ml().trialPlacement && typeof ml().trialPlacement === 'object' ? ml().trialPlacement : {};
      try {
        ctx.openFlowerPanel({
          mode: 'select',
          title: `选一枚贴到${slot.label}`,
          context: 'loop',
          selectedId: tp[slot.id] || null,
          filter: (f) => !!f && f.source === 'chosen',
          onSelect: (flower) => {
            if (!flower || typeof flower.id !== 'string') return;
            if (flower.source && flower.source !== 'chosen') return;
            placeTrial(slot.id, flower.id);
          },
        });
      } catch (err) {
        console.warn('[learn] 打开窗花面板失败', err);
        toast('面板打不开，等会儿再试。', 'error');
      }
    }

    function openTrialMenu(slot, flower) {
      const modal = openModal({
        panelClass: 'learn-menu',
        labelledBy: 'learn-menu-title',
        html: `
          <button type="button" class="pb-icon-btn learn-modal__close" data-modal-close="1" aria-label="关闭">${icon('close', 18)}</button>
          <p class="pb-eyebrow">试贴位 · ${esc(slot.label)}</p>
          <h2 class="learn-menu__title" id="learn-menu-title">这扇窗贴着「${esc(flower.name || '窗花')}」</h2>
          <div class="learn-menu__actions">
            <button type="button" class="pb-btn pb-btn--primary" data-menu="replace" data-autofocus>换一枚</button>
            <button type="button" class="pb-btn pb-btn--ghost" data-menu="remove">取下</button>
            <button type="button" class="pb-btn pb-btn--ghost" data-menu="cancel">取消</button>
          </div>`,
      });
      modal.panel.addEventListener('click', (e) => {
        const btn = e.target.closest ? e.target.closest('[data-menu]') : null;
        if (!btn) return;
        e.preventDefault();
        const act = btn.getAttribute('data-menu');
        if (act === 'replace') {
          sfx('click');
          modal.close();
          openPicker(slot);
        } else if (act === 'remove') {
          sfx('remove');
          updateState((s) => {
            const tp = s.mainLoop.trialPlacement && typeof s.mainLoop.trialPlacement === 'object' ? s.mainLoop.trialPlacement : {};
            const next = { s1: tp.s1 || null, s2: tp.s2 || null };
            next[slot.id] = null;
            s.mainLoop.trialPlacement = next;
          });
          modal.close();
          paintTrial();
          toast('取下了', 'info');
          const el = rootEl.querySelector(`.learn-trial__slot[data-slot="${slot.id}"]`);
          if (el && typeof el.focus === 'function') {
            try {
              el.focus({ preventScroll: true });
            } catch (err) {
              /* ignore */
            }
          }
        } else {
          sfx('click');
          modal.close();
        }
      });
    }

    stageEl.addEventListener('click', (e) => {
      const goto = e.target.closest ? e.target.closest('[data-trial-goto]') : null;
      if (goto) {
        e.preventDefault();
        sfx('click');
        goStage(3);
        return;
      }
      const slotBtn = e.target.closest ? e.target.closest('.learn-trial__slot') : null;
      if (!slotBtn) return;
      const slot = TRIAL_SLOTS.find((s) => s.id === slotBtn.getAttribute('data-slot'));
      if (!slot) return;
      const chosen = chosenOwned();
      if (!chosen.length) {
        sfx('error');
        toast('先去选窗花。', 'info');
        return;
      }
      const tp = ml().trialPlacement && typeof ml().trialPlacement === 'object' ? ml().trialPlacement : {};
      const fid = tp[slot.id];
      const flower = fid ? chosen.find((f) => f.id === fid) : null;
      sfx('click');
      if (flower) openTrialMenu(slot, flower);
      else openPicker(slot);
    });

    paintTrial();
    scrollTop('auto');
  }

  /* ==========================================================================
     阶段 5：讲解 + 小问答（五屏：寓意 / 贴法 / 工序 / 南北 / 纹样）
     ========================================================================== */
  function mountExplain() {
    let screenIndex = 0;
    const quizState = EXPLAIN_SCREENS.map(() => ({ solved: false, picked: -1 }));
    setHeaderAction(
      `<button type="button" class="pb-btn pb-btn--ghost pb-btn--sm learn-skipbtn" data-ha="skip" aria-label="跳过讲解，直接去裁剪">跳过这关${icon('arrowRight', 15)}</button>`,
    );
    actionHandlers = { skip: () => goStage(6) };
    stageEl.innerHTML = `
      <section class="learn-explain" aria-labelledby="learn-title">
        <header class="learn-stagehead">
          <h1 class="learn-title" id="learn-title">窗花里的讲究</h1>
        </header>
        <div class="learn-explain__tabs" id="explainTabs" role="tablist" aria-label="讲解分屏">
          ${EXPLAIN_SCREENS.map(
            (sc, i) => `
            <button type="button" class="learn-etab${i === 0 ? ' is-active' : ''}" role="tab" id="etab-${i}" aria-controls="explainScreen" aria-selected="${i === 0 ? 'true' : 'false'}" tabindex="${i === 0 ? '0' : '-1'}" data-etab="${i}">
              <span class="learn-etab__no" aria-hidden="true">${esc(sc.no)}</span>
              <span class="learn-etab__name">${esc(sc.tab)}</span>
              <span class="learn-etab__mark" aria-hidden="true"></span>
            </button>`,
          ).join('')}
        </div>
        <div class="learn-explain__screen" id="explainScreen" role="tabpanel" aria-labelledby="etab-0"></div>
      </section>`;
    setFooter(`
      <div class="learn-footer__status">
        <span class="learn-explain__footnote">${icon('book', 15)}<span id="explainFootNote">第 1 / ${EXPLAIN_SCREENS.length} 屏 · ${esc(EXPLAIN_SCREENS[0].tab)}</span></span>
      </div>
      <div class="learn-footer__actions">
        <button type="button" class="pb-btn pb-btn--ghost" data-fa="prev" id="explainPrev" disabled aria-disabled="true">${icon('arrowLeft', 17)}上一屏</button>
        <button type="button" class="pb-btn pb-btn--primary learn-cta" data-fa="next" id="explainNext">下一屏${icon('arrowRight', 18)}</button>
      </div>`);
    footerHandlers = {
      prev: () => goScreen(screenIndex - 1),
      next: () => {
        if (screenIndex >= EXPLAIN_SCREENS.length - 1) goStage(6);
        else goScreen(screenIndex + 1);
      },
    };

    function artHtmlFor(sc) {
      const cap = sc.caption ? `<p class="learn-artcard__cap">${esc(sc.caption)}</p>` : '';
      if (sc.art === 'motifs') {
        return `<div class="learn-artcard">
          <div class="learn-motifs">
            ${MOTIF_DEFS.map(
              (m) => `
              <div class="learn-motif">
                <span class="learn-motif__badge" aria-hidden="true">${motifSvg(m.icon)}</span>
                <span class="learn-motif__name">${esc(m.name)}</span>
                <span class="learn-motif__arrow" aria-hidden="true">→</span>
                <span class="learn-motif__mean">${esc(m.mean)}</span>
              </div>`,
            ).join('')}
          </div>
          ${cap}
        </div>`;
      }
      if (sc.art === 'window') {
        return `<div class="learn-artcard learn-artcard--window">
          ${explainWindowSvg()}
          ${cap}
        </div>`;
      }
      if (sc.art === 'steps') {
        return `<div class="learn-artcard learn-artcard--steps">
          <ol class="learn-steps5">
            ${STEP_DEFS.map(
              (st, i) => `
              <li class="learn-step5">
                <span class="learn-step5__mini" aria-hidden="true">${stepMiniSvg(['fold', 'draw', 'cut', 'open', 'paste'][i])}</span>
                <span class="learn-step5__body">
                  <span class="learn-step5__head"><b>${esc(st.no)}</b>${esc(st.name)}</span>
                  <span class="learn-step5__desc">${esc(st.desc)}</span>
                </span>
              </li>`,
            ).join('')}
          </ol>
          ${cap}
        </div>`;
      }
      if (sc.art === 'region') {
        return `<div class="learn-artcard learn-artcard--region">
          ${explainRegionSvg()}
          ${cap}
        </div>`;
      }
      return `<div class="learn-artcard learn-artcard--pattern">
        ${explainAnatomySvg()}
        ${cap}
      </div>`;
    }

    function renderExplainScreen() {
      const sc = EXPLAIN_SCREENS[screenIndex];
      const panel = stageEl.querySelector('#explainScreen');
      if (!panel) return;
      panel.setAttribute('aria-labelledby', `etab-${screenIndex}`);
      panel.innerHTML = `
        <div class="learn-explain__main">
          <div class="learn-explain__text">
            <h2 class="learn-explain__title">${esc(sc.title)}</h2>
            ${sc.paragraphs.map((p) => `<p class="learn-explain__p">${esc(p)}</p>`).join('')}
          </div>
          <div class="learn-explain__art">${artHtmlFor(sc)}</div>
        </div>
        <div class="learn-quiz learn-quiz--${sc.id}" data-quiz="${screenIndex}">
          <div class="learn-quiz__head">
            <span class="learn-quiz__badge">${icon('sparkle', 14)}小问答</span>
            <span class="learn-quiz__q">${esc(sc.quiz.question)}</span>
          </div>
          <div class="learn-quiz__opts" role="group" aria-label="小问答选项">
            ${sc.quiz.options
              .map(
                (opt, i) => `
              <button type="button" class="learn-qopt" data-qopt="${i}">
                <span class="learn-qopt__letter" aria-hidden="true">${letterOf(i)}</span>
                <span class="learn-qopt__text">${esc(opt)}</span>
                <span class="learn-qopt__mark" aria-hidden="true"></span>
              </button>`,
              )
              .join('')}
          </div>
          <div class="learn-feedback learn-quiz__fb" id="quizFeedback" role="status" aria-live="polite" hidden></div>
        </div>`;
      applyQuizState();
    }

    function applyQuizState() {
      const sc = EXPLAIN_SCREENS[screenIndex];
      const st = quizState[screenIndex];
      const quizEl = stageEl.querySelector('.learn-quiz');
      if (!quizEl) return;
      const fb = quizEl.querySelector('#quizFeedback');
      const opts = Array.from(quizEl.querySelectorAll('[data-qopt]'));
      opts.forEach((btn, i) => {
        const isPicked = st.picked === i;
        btn.classList.toggle('is-wrong', isPicked && !st.solved);
        btn.classList.toggle('is-correct', st.solved && i === sc.quiz.answer);
        btn.disabled = st.solved;
        const mark = btn.querySelector('.learn-qopt__mark');
        if (mark) {
          mark.innerHTML = st.solved && i === sc.quiz.answer ? icon('check', 17) : isPicked && !st.solved ? icon('close', 17) : '';
        }
      });
      if (st.solved) setFeedback(fb, 'success', sc.quiz.success);
      else if (st.picked >= 0) setFeedback(fb, 'error', sc.quiz.hint);
      else setFeedback(fb, '', '');
    }

    function syncExplainTabs() {
      rootEl.querySelectorAll('.learn-etab').forEach((tab, i) => {
        const active = i === screenIndex;
        tab.classList.toggle('is-active', active);
        tab.classList.toggle('is-solved', !!quizState[i].solved);
        tab.setAttribute('aria-selected', active ? 'true' : 'false');
        tab.setAttribute('tabindex', active ? '0' : '-1');
        const mark = tab.querySelector('.learn-etab__mark');
        if (mark) mark.innerHTML = quizState[i].solved ? icon('check', 12) : '';
      });
    }

    function updateExplainNav() {
      const prev = rootEl.querySelector('#explainPrev');
      const next = rootEl.querySelector('#explainNext');
      const note = rootEl.querySelector('#explainFootNote');
      if (prev) {
        prev.disabled = screenIndex === 0;
        prev.setAttribute('aria-disabled', screenIndex === 0 ? 'true' : 'false');
      }
      if (next) {
        if (screenIndex >= EXPLAIN_SCREENS.length - 1) next.innerHTML = `去裁剪${icon('scissors', 17)}`;
        else next.innerHTML = `下一屏${icon('arrowRight', 18)}`;
      }
      if (note) note.textContent = `第 ${screenIndex + 1} / ${EXPLAIN_SCREENS.length} 屏 · ${EXPLAIN_SCREENS[screenIndex].tab}`;
    }

    function goScreen(i, opts = {}) {
      const next = clamp(i, 0, EXPLAIN_SCREENS.length - 1);
      if (next === screenIndex) {
        if (opts.focusTab) {
          const tab = rootEl.querySelector(`.learn-etab[data-etab="${next}"]`);
          if (tab) tab.focus({ preventScroll: true });
        }
        return;
      }
      screenIndex = next;
      renderExplainScreen();
      syncExplainTabs();
      updateExplainNav();
      scrollTop('smooth');
      if (opts.focusTab) {
        const tab = rootEl.querySelector(`.learn-etab[data-etab="${next}"]`);
        if (tab && typeof tab.focus === 'function') {
          try {
            tab.focus({ preventScroll: true });
          } catch (err) {
            /* ignore */
          }
        }
      }
    }

    function answerQuiz(i) {
      const sc = EXPLAIN_SCREENS[screenIndex];
      const st = quizState[screenIndex];
      if (st.solved) return;
      if (i === sc.quiz.answer) {
        st.solved = true;
        st.picked = i;
        applyQuizState();
        syncExplainTabs();
        sfx('success');
        const nb = rootEl.querySelector('#explainNext');
        if (nb && typeof nb.focus === 'function') {
          try {
            nb.focus({ preventScroll: true });
          } catch (err) {
            /* ignore */
          }
        }
      } else {
        st.picked = i;
        applyQuizState();
        sfx('error');
      }
    }

    stageEl.addEventListener('click', (e) => {
      const tab = e.target.closest ? e.target.closest('[data-etab]') : null;
      if (tab) {
        e.preventDefault();
        const i = Number(tab.getAttribute('data-etab'));
        if (i !== screenIndex) {
          sfx('click');
          goScreen(i, { focusTab: false });
        }
        return;
      }
      const opt = e.target.closest ? e.target.closest('[data-qopt]') : null;
      if (opt) {
        e.preventDefault();
        answerQuiz(Number(opt.getAttribute('data-qopt')));
      }
    });

    stageKeyHandler = (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const t = e.target;
      if (t && t.closest && (t.closest('.learn-quiz') || t.closest('.learn-modal'))) return;
      const dir = e.key === 'ArrowRight' ? 1 : -1;
      const next = clamp(screenIndex + dir, 0, EXPLAIN_SCREENS.length - 1);
      if (next === screenIndex) return;
      e.preventDefault();
      const fromTab = !!(t && t.closest && t.closest('.learn-etab'));
      sfx('click');
      goScreen(next, { focusTab: fromTab });
    };

    renderExplainScreen();
    syncExplainTabs();
    updateExplainNav();
    scrollTop('auto');
  }

  /* ==========================================================================
     阶段 6：裁剪外壳（裁剪主体来自 ./cut.js 的 createCutter；本轮最多 3 枚）
     ========================================================================== */
  function getLoopMadeIds() {
    const ownedMade = new Set(ownedList().filter((f) => f.source === 'made').map((f) => f.id));
    const seen = new Set();
    const out = [];
    for (const id of ml().madeFlowers || []) {
      if (typeof id === 'string' && ownedMade.has(id) && !seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
    return out;
  }

  function mountCut() {
    let cutter = null;
    let cutError = false;

    function reconcileMade() {
      const cur = Array.isArray(ml().madeFlowers) ? ml().madeFlowers : [];
      const clean = getLoopMadeIds().slice(0, 3);
      if (cur.length !== clean.length || cur.some((id, i) => id !== clean[i])) {
        updateState((s) => {
          s.mainLoop.madeFlowers = clean.slice();
        });
      }
      return clean;
    }

    function syncCutUI() {
      if (!rootEl || !stageEl || !mounted) return;
      const ids = reconcileMade();
      const count = ids.length;
      const ownedCount = ownedList().length;
      const mineCount = rootEl.querySelector('#mineCount');
      if (mineCount) mineCount.textContent = String(ownedCount);
      const mineBtn = rootEl.querySelector('.learn-minebtn');
      if (mineBtn) mineBtn.setAttribute('aria-label', `打开我的窗花，共 ${ownedCount} 枚`);
      const cutCount = rootEl.querySelector('#cutCount');
      if (cutCount) cutCount.textContent = String(count);
      const again = rootEl.querySelector('#cutAgain');
      if (again) again.hidden = count >= 3;
      const hint = rootEl.querySelector('#cutHint');
      if (hint) {
        const txt = count >= 3 ? '剪满了' : '';
        hint.textContent = txt;
        hint.hidden = !txt;
      }
    }

    function handleSaved(flower) {
      if (flower && typeof flower.id === 'string') {
        updateState((s) => {
          const ownedMade = new Set((s.ownedFlowers || []).filter((o) => o && o.source === 'made').map((o) => o.id));
          const seen = new Set();
          const list = [];
          for (const id of Array.isArray(s.mainLoop.madeFlowers) ? s.mainLoop.madeFlowers : []) {
            if (ownedMade.has(id) && !seen.has(id)) {
              seen.add(id);
              list.push(id);
            }
          }
          if (ownedMade.has(flower.id) && !seen.has(flower.id)) {
            seen.add(flower.id);
            list.push(flower.id);
          }
          s.mainLoop.madeFlowers = list.slice(0, 3);
        });
      }
      syncCutUI();
      const count = getLoopMadeIds().length;
      announce(`已存进「我的窗花」，本轮 ${count} / 3 枚。`);
    }

    function handleCountChange() {
      syncCutUI();
    }

    function showCutError(host, err) {
      cutError = true;
      console.warn('[learn] 裁剪组件加载失败：', err);
      if (!host) return;
      host.innerHTML = `
        <div class="learn-cut__fallback" role="alert">
          <span class="learn-cut__fallbackico" aria-hidden="true">${icon('scissors', 30)}</span>
          <h2 class="learn-cut__fallbacktitle">裁剪台没铺开</h2>
          <p class="learn-cut__fallbacktext">点「重新铺纸」再试，或者直接点「下一步」。</p>
          <button type="button" class="pb-btn pb-btn--ghost pb-btn--sm" data-cut-retry="1">${icon('redo', 15)}重新铺纸</button>
        </div>`;
      const retry = host.querySelector('[data-cut-retry]');
      if (retry) {
        retry.addEventListener('click', () => {
          sfx('click');
          remountCutter();
        });
      }
    }

    function mountCutterInto(host) {
      if (!host) return;
      if (typeof createCutter !== 'function') {
        showCutError(host, new Error('createCutter 未导出'));
        return;
      }
      try {
        cutter = createCutter(ctx, {
          mode: 'loop',
          maxCount: 3,
          madeCount: getLoopMadeIds().length,
          onSaved: handleSaved,
          onCountChange: handleCountChange,
        });
        const maybe = cutter && typeof cutter.mount === 'function' ? cutter.mount(host) : null;
        if (maybe && typeof maybe.catch === 'function') {
          maybe.catch((err) => {
            if (!mounted) return;
            showCutError(host, err);
          });
        }
        cutError = false;
      } catch (err) {
        showCutError(host, err);
      }
    }

    function remountCutter() {
      const host = rootEl ? rootEl.querySelector('#cutHost') : null;
      if (cutter) {
        try {
          cutter.unmount();
        } catch (err) {
          /* ignore */
        }
        cutter = null;
      }
      if (host) {
        host.innerHTML = '';
        mountCutterInto(host);
      }
    }

    function doAgain() {
      if (getLoopMadeIds().length >= 3) {
        toast('剪满 3 枚了，去「我的窗花」看。', 'info');
        return;
      }
      sfx('click');
      let ok = false;
      if (cutter && typeof cutter.newPaper === 'function') {
        try {
          cutter.newPaper();
          ok = true;
        } catch (err) {
          ok = false;
        }
      }
      if (!ok) remountCutter();
      scrollTop('smooth');
      toast('换好新纸了', 'info');
      syncCutUI();
    }

    setHeaderAction(
      `<button type="button" class="pb-btn pb-btn--sm learn-minebtn" data-ha="mine" aria-label="打开我的窗花">${icon('grid', 16)}<span class="learn-minebtn__label">我的窗花</span><span class="learn-minebtn__count" id="mineCount">${ownedList().length}</span></button>`,
    );
    actionHandlers = {
      mine: () => {
        if (typeof ctx.openFlowerPanel !== 'function') {
          toast('面板暂时打不开，等会儿再试。', 'error');
          return;
        }
        try {
          ctx.openFlowerPanel({ mode: 'view', context: 'loop' });
        } catch (err) {
          console.warn('[learn] 打开窗花面板失败', err);
          toast('面板打不开，等会儿再试。', 'error');
        }
      },
    };
    stageEl.innerHTML = `
      <section class="learn-cut" aria-labelledby="learn-title">
        <header class="learn-cut__head">
          <div class="learn-cut__headtext">
            <h1 class="learn-title learn-cut__title" id="learn-title">自己剪一朵窗花</h1>
          </div>
        </header>
        <div class="learn-cut__host" id="cutHost"></div>
      </section>`;
    setFooter(`
      <div class="learn-footer__status">
        <span class="learn-count">本轮已剪 <b id="cutCount">0</b> / 3</span>
        <span class="learn-footer__hint" id="cutHint" hidden></span>
      </div>
      <div class="learn-footer__actions">
        <button type="button" class="pb-btn pb-btn--ghost" data-fa="again" id="cutAgain">${icon('redo', 16)}再来一次</button>
        <button type="button" class="pb-btn pb-btn--primary learn-cta" data-fa="next">下一步${icon('arrowRight', 18)}</button>
      </div>`);
    footerHandlers = {
      again: () => doAgain(),
      next: () => {
        if (cutError) {
          toast('裁剪还没好，先点下一步也行。', 'info');
        }
        goStage(7);
      },
    };
    stageOnState = () => {
      syncCutUI();
    };
    const onFlowersChanged = () => {
      syncCutUI();
    };
    window.addEventListener('pb:flowers-changed', onFlowersChanged);
    addCleanup(() => {
      window.removeEventListener('pb:flowers-changed', onFlowersChanged);
      if (cutter) {
        try {
          cutter.unmount();
        } catch (err) {
          /* ignore */
        }
        cutter = null;
      }
    });
    syncCutUI();
    mountCutterInto(stageEl.querySelector('#cutHost'));
    syncCutUI();
    scrollTop('auto');
  }

  /* ==========================================================================
     阶段 7：结束语与统计
     ========================================================================== */
  function mountEnd() {
    setHeaderAction('');
    actionHandlers = {};
    setFooter('');
    footerHandlers = {};
    const m = ml();
    const gamesDone = clamp(Number(m.miniGamesCompleted) || 0, 0, GAME_COUNT);
    const owned = ownedList();
    const totalOwned = owned.length;
    const chosenCount = owned.filter((f) => f.source === 'chosen').length;
    void owned.filter((f) => f.source === 'made').length;
    void chosenCount;
    setBleed(`<img class="learn-end__art" src="${paperCutBackdropSvg(1)}" alt="" draggable="false" />`);
    stageEl.innerHTML = `
      <section class="learn-end" aria-labelledby="learn-title">
        <div class="learn-end__inner">
          <div class="learn-end__top">
            <span class="learn-seal learn-seal--end" aria-hidden="true"><span>窗</span><span>上</span><span>团</span><span>圆</span></span>
          </div>
          <h1 class="learn-end__title" id="learn-title">${esc(END_COPY.title)}</h1>
          <div class="learn-ornament" aria-hidden="true"><span></span><i></i><span></span></div>
          <div class="learn-end__sheet">
            ${END_COPY.paragraphs.map((p, i) => `<p class="learn-end__p" style="--i:${i}">${esc(p)}</p>`).join('')}
          </div>
          <div class="learn-end__stats" role="group" aria-label="本次学习统计">
            <div class="learn-end__stat">
              <span class="learn-end__statico" aria-hidden="true">${icon('sparkle', 22)}</span>
              <p class="learn-end__statmain">已完成 <strong>${gamesDone}</strong> 个小游戏</p>
            </div>
            <div class="learn-end__stat">
              <span class="learn-end__statico" aria-hidden="true">${icon('heart', 22)}</span>
              <p class="learn-end__statmain">已获得 <strong>${totalOwned}</strong> 个窗花</p>
            </div>
          </div>
          <div class="learn-end__actions">
            <button type="button" class="pb-btn pb-btn--primary pb-btn--lg learn-cta" data-end="house">${icon('house', 19)}去我的房子</button>
            <button type="button" class="pb-btn pb-btn--ghost pb-btn--lg" data-end="home">${icon('home', 18)}返回主界面</button>
            <button type="button" class="learn-end__again" data-end="again" title="清空本轮进度，窗花和房子留着">${icon('redo', 15)}再学一次</button>
          </div>
        </div>
      </section>`;
    stageEl.addEventListener('click', (e) => {
      const btn = e.target.closest ? e.target.closest('[data-end]') : null;
      if (!btn) return;
      e.preventDefault();
      const act = btn.getAttribute('data-end');
      if (act === 'house') {
        sfx('click');
        goHash('#/house');
      } else if (act === 'home') {
        sfx('click');
        goHome();
      } else if (act === 'again') {
        sfx('click');
        try {
          if (typeof ctx.resetMainLoop === 'function') {
            ctx.resetMainLoop();
            try {
              updateState((s) => { s.learn = { gates: {}, rewards: {} }; });
            } catch (err) { /* ignore */ }
          } else {
            updateState((s) => {
              s.mainLoop = {
                stage: 0,
                miniGamesDone: false,
                miniGamesCompleted: 0,
                viewedFlowers: [],
                chosenFlowers: [],
                trialPlacement: { s1: null, s2: null },
                madeFlowers: [],
                mainLoopDone: false,
                completedAt: null,
                updatedAt: null,
              };
              s.pendingRedo = null;
              s.learn = { gates: {}, rewards: {} };
            });
          }
        } catch (err) {
          console.warn('[learn] 重置主循环失败', err);
        }
        goStage(0);
      }
    });
    scrollTop('auto');
  }

  return { mount, unmount };
}
