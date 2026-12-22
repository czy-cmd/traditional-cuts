/* ==========================================================================
   6.19.2 · 全局设置弹层（通用 / 高级 / 百宝箱 / 关于 / 素材）
   - 桌面：左侧导航 + 右侧内容；移动端：顶部横向 tabs + 全屏 sheet
   - 通用：音效 / 动效 / 首页背景轮播 / 音量 / 重置全部数据
   - 高级：禁用 GPU、杀死后台预加载 + 8 项应急功能
   - 百宝箱（类 PCL）：窗诗 100 首 / 纹样寓意 / 灵感抽签 / 传统色卡 / 窗花灯谜 / 彩蛋册
   - 关于：品牌头 + 5 行 + 制作过程 + GitHub 仓库 + 重新播放启动画面（版本号可点 3 次触发彩蛋）
   - 素材：背景照片 / 窗花照片 + 最下面彩蛋与触发方式清单
   ========================================================================== */
import { ABOUT_LINES, ABOUT_REPO_URL, ABOUT_VERSION } from './about-content.js';
import { EGGS } from './eggs.js';
import { POEMS } from './poems.js';

/* ------------------------------ 完全重置 ------------------------------ */
function clearAllAppStorage() {
  try {
    const ls = window.localStorage;
    const keys = [];
    for (let i = 0; i < ls.length; i++) {
      const k = ls.key(i);
      if (k && (k.startsWith('paperBloom.') || k.startsWith('pb.') || k.toLowerCase().includes('paperbloom'))) keys.push(k);
    }
    for (const k of keys) ls.removeItem(k);
    for (const k of ['paperBloom.state.v6', 'paperBloom.state.v5', 'paperBloom.state.v4', 'paperBloom.state.v3', 'paperBloom.state.v2', 'paperBloom.state.v1', 'paperBloom.welcome.v4', 'paperBloom.welcome.v5', 'paperBloom.devtools.enabled']) {
      try { ls.removeItem(k); } catch (err) { /* ignore */ }
    }
  } catch (err) { /* ignore */ }
  try {
    const ss = window.sessionStorage;
    const keys = [];
    for (let i = 0; i < ss.length; i++) {
      const k = ss.key(i);
      if (k && (k.startsWith('paperBloom.') || k.startsWith('pb.') || k.toLowerCase().includes('paperbloom'))) keys.push(k);
    }
    for (const k of keys) ss.removeItem(k);
  } catch (err) { /* ignore */ }
}

function leaveForFreshStart() {
  let closed = false;
  try { window.close(); closed = !!window.closed; } catch (err) { closed = false; }
  if (closed) return;
  window.setTimeout(() => {
    try {
      const base = window.location.href.split('#')[0];
      window.location.replace(new URL('开局logo.html?launch=1', base).href);
    } catch (err) {
      try { window.location.reload(); } catch (e) { /* ignore */ }
    }
  }, 460);
}

const TABS = [
  { id: 'general', label: '通用', icon: 'settings' },
  { id: 'advanced', label: '高级', icon: 'lock' },
  { id: 'treasure', label: '百宝箱', icon: 'sparkle' },
  { id: 'about', label: '关于', icon: 'info' },
  { id: 'credits', label: '素材', icon: 'eye' },
];

const MOTION_OPTIONS = [['auto', '跟随系统'], ['reduce', '减少动效'], ['full', '完整动效']];
const INTERVAL_OPTIONS = [5, 10, 20];
const SETTINGS_DEFAULT = {
  sound: true, motion: 'auto', volume: 100, homeAutoplay: true, homeInterval: 5,
  disableGpu: false, killPreload: false, safeMode: false, houseAutoRotate: false,
};

const MOTIF_GUIDE = [
  ['circle', '圆点', '团圆、圆满，最朴素的一刀。'],
  ['diamond', '菱形', '方胜纹的简化，寓意同心相合。'],
  ['petal', '花瓣', '花开富贵，折剪里最百搭的一笔。'],
  ['triangle', '三角', '山的轮廓，也有“稳当”的意思。'],
  ['coin', '铜钱', '外圆内方，招财纳福。'],
  ['crescent', '月牙', '月缺月圆，寄托团圆与思念。'],
  ['drop', '水滴', '春雨润物，也有“滴水穿石”的韧劲。'],
  ['star', '星形', '星火与灯火，照亮归家的路。'],
  ['cloud', '云纹', '祥云瑞气，寓意吉祥如意。'],
  ['ingot', '元宝', '招财进宝，年节里的好彩头。'],
  ['heart', '桃心', '喜结连理，表达喜爱与祝福。'],
  ['gourd', '葫芦', '谐音“福禄”，多子多福。'],
];
const WORKSHOP_GUIDE = [
  ['团花', '层层花瓣向外舒展，寓意花好月圆、团圆美满。'],
  ['双鱼', '鱼与“余”同音，双鱼寓意年年有余、和合美满。'],
  ['蝴蝶', '“蝶”与“耋”同音，寓意长寿，也象征相伴。'],
  ['梅花', '凌寒独开，象征坚韧与高洁，五瓣又寓五福。'],
  ['莲花', '出淤泥而不染，寓意清正、平安与连年有余。'],
  ['如意', '取如意之形，寓意万事顺遂、心想事成。'],
];
const PAPER_GUIDE = [
  ['朱砂红', '#c0392b', '最传统的窗花红，喜庆、热烈。'],
  ['洒金红', '#b5332a', '红底洒金，富贵而不喧闹。'],
  ['绛紫', '#7b2d4e', '沉稳的紫红，多用于婚庆与寿诞。'],
  ['靛青', '#2e5a7a', '青出于蓝，清冷典雅。'],
  ['松烟墨', '#2c292b', '墨色如夜，适合素雅的窗花。'],
  ['竹青', '#2f6b57', '竹报平安，带一点春天的青。'],
];
const FOLD_GUIDE = [
  ['二折', '对折一次，剪出左右对称的窗花。'],
  ['四折', '对折两次，四方对称，最常用的折法。'],
  ['六折', '六方对称，纹样会显得更密、更圆。'],
  ['八折', '八方对称，适合团花与细密纹样。'],
];
const RIDDLES = [
  { q: '“剪画聪明胜剪书”说的最可能是哪种非遗？', options: ['剪纸', '皮影', '刺绣'], a: 0 },
  { q: '过年贴窗花，主要是贴在什么上？', options: ['窗纸或玻璃上', '门楣上', '房梁上'], a: 0 },
  { q: '“葫芦”在民间谐音哪一种祝福？', options: ['福禄', '如意', '平安'], a: 0 },
  { q: '“鱼”在年节窗花里常寓意什么？', options: ['年年有余', '步步高升', '寿比南山'], a: 0 },
  { q: '剪纸里的“折剪”靠什么让纹样重复？', options: ['折叠纸张后剪', '复制粘贴图案', '用模具压印'], a: 0 },
  { q: '“喜”字窗花里，双喜通常写作哪个字？', options: ['囍', '双', '喜喜'], a: 0 },
  { q: '梅花、莲花、牡丹在传统纹样中通常象征什么？', options: ['品格与吉祥', '天气变化', '音乐节奏'], a: 0 },
  { q: '贴窗花最常出现的传统节日是？', options: ['春节', '端午', '重阳'], a: 0 },
];

export function createOverlays(ctx) {
  let backdrop = null;
  let panel = null;
  let tab = 'general';
  let opener = null;
  let keyHandler = null;
  let closing = false;
  let treasureView = 'home';
  let poemState = { idx: -1, shown: false, used: [] };
  let drawState = null;
  let riddleState = { idx: 0, picked: -1 };
  let diagOpen = false;
  let verClicks = 0;
  let verClickTimer = null;
  let poemSeq = 1;

  function version() { return String(ctx.VERSION || '6.0.0'); }
  function settings() { return (ctx.state && ctx.state.settings) || SETTINGS_DEFAULT; }
  function normalizeTab(value) {
    const v = String(value == null ? '' : value);
    if (v === 'prefs') return 'general';
    return TABS.some((t) => t.id === v) ? v : 'general';
  }
  function play(name) { try { ctx.playSfx(name); } catch (err) { /* ignore */ } }
  function toast(msg, type = 'info') { try { ctx.toast(msg, type); } catch (err) { /* ignore */ } }
  function icon(name, size = 20) { try { return ctx.icon(name, size); } catch (err) { return ''; } }
  function updateSettings(patch, opts = {}) {
    ctx.update((s) => {
      s.settings = Object.assign({}, SETTINGS_DEFAULT, s.settings, patch);
    });
    if (opts.motion) ctx.applyMotionClass();
    if (opts.emit) window.dispatchEvent(new CustomEvent(opts.emit));
  }

  /* ------------------------------ 素材条目 ------------------------------ */
  function creditMeta(credit) {
    const c = credit || {};
    const parts = [];
    if (c.author) parts.push(c.author);
    if (c.license) parts.push(c.license);
    return parts.length ? parts.join(' · ') : '内置生成图';
  }
  function creditCard(item) {
    const c = item.credit || {};
    const hasSource = !!c.sourceUrl;
    const tag = hasSource ? 'a' : 'div';
    const attrs = hasSource ? ` href="${ctx.esc(c.sourceUrl)}" target="_blank" rel="noopener noreferrer"` : '';
    const label = item.name || item.title || '剪纸素材';
    return `
      <${tag} class="ov-credit"${attrs}${hasSource ? ` aria-label="${ctx.esc(label + '，在新窗口打开来源页')}"` : ''}>
        <img class="ov-credit__thumb" src="${item.image}" alt="${ctx.esc(label)}" loading="lazy" draggable="false" />
        <span class="ov-credit__text">
          <span class="ov-credit__name">${ctx.esc(label)}</span>
          <span class="ov-credit__meta">${ctx.esc(creditMeta(c))}</span>
        </span>
        ${hasSource ? `<span class="ov-credit__tag">来源${icon('arrowRight', 13)}</span>` : ''}
      </${tag}>`;
  }

  /* ------------------------------ 通用 ------------------------------ */
  function generalHtml() {
    const s = settings();
    const sound = s.sound !== false;
    const motion = ['auto', 'reduce', 'full'].includes(s.motion) ? s.motion : 'auto';
    const volume = Number.isFinite(Number(s.volume)) ? Number(s.volume) : 100;
    return `
      <section class="ov-section" aria-labelledby="ov-sec-prefs">
        <h3 class="ov-section__title" id="ov-sec-prefs">声音与动效</h3>
        <div class="ov-card">
          <div class="ov-row">
            <span class="ov-row__icon" aria-hidden="true">${icon(sound ? 'volume' : 'volumeOff', 20)}</span>
            <div class="ov-row__text"><div class="ov-row__label" id="ov-sound-label">音效</div></div>
            <button type="button" class="ov-switch" id="ovSoundToggle" role="switch" aria-checked="${sound ? 'true' : 'false'}" aria-labelledby="ov-sound-label"><span class="pb-sr-only">音效开关</span></button>
          </div>
          <div class="ov-row ov-row--motion">
            <span class="ov-row__icon" aria-hidden="true">${icon('motion', 20)}</span>
            <div class="ov-row__text"><div class="ov-row__label" id="ov-motion-label">动效</div></div>
            <div class="ov-segment" role="group" aria-labelledby="ov-motion-label">
              ${MOTION_OPTIONS.map(([key, label]) => `<button type="button" class="ov-segment__btn${motion === key ? ' is-active' : ''}" data-motion="${key}" aria-pressed="${motion === key ? 'true' : 'false'}">${label}</button>`).join('')}
            </div>
          </div>
        </div>
      </section>
      <section class="ov-section" aria-labelledby="ov-sec-volume">
        <h3 class="ov-section__title" id="ov-sec-volume">音量</h3>
        <div class="ov-card">
          <div class="ov-row">
            <span class="ov-row__icon" aria-hidden="true">${icon('volume', 20)}</span>
            <div class="ov-row__text"><div class="ov-row__label" id="ov-volume-label">音效与雨声音量</div></div>
            <div class="ov-range">
              <input type="range" id="ovVolumeRange" min="0" max="100" step="5" value="${volume}" aria-labelledby="ov-volume-label" />
              <span class="ov-range__val" id="ovVolumeVal">${volume}%</span>
            </div>
          </div>
        </div>
      </section>
      <section class="ov-section" aria-labelledby="ov-sec-home">
        <h3 class="ov-section__title" id="ov-sec-home">首页背景</h3>
        <div class="ov-card">
          <div class="ov-row">
            <span class="ov-row__icon" aria-hidden="true">${icon('grid', 20)}</span>
            <div class="ov-row__text"><div class="ov-row__label" id="ov-autoplay-label">自动轮播</div></div>
            <button type="button" class="ov-switch" id="ovAutoplayToggle" role="switch" aria-checked="${s.homeAutoplay !== false ? 'true' : 'false'}" aria-labelledby="ov-autoplay-label"><span class="pb-sr-only">首页背景自动轮播</span></button>
          </div>
          <div class="ov-row ov-row--motion">
            <span class="ov-row__icon" aria-hidden="true">${icon('motion', 20)}</span>
            <div class="ov-row__text"><div class="ov-row__label" id="ov-interval-label">轮播间隔</div></div>
            <div class="ov-segment" role="group" aria-labelledby="ov-interval-label">
              ${INTERVAL_OPTIONS.map((n) => `<button type="button" class="ov-segment__btn${Number(s.homeInterval) === n ? ' is-active' : ''}" data-interval="${n}" aria-pressed="${Number(s.homeInterval) === n ? 'true' : 'false'}">${n} 秒</button>`).join('')}
            </div>
          </div>
        </div>
      </section>
      <section class="ov-section" aria-labelledby="ov-sec-data">
        <h3 class="ov-section__title" id="ov-sec-data">数据</h3>
        <div class="ov-card">
          <div class="ov-row">
            <span class="ov-row__icon ov-row__icon--danger" aria-hidden="true">${icon('reset', 20)}</span>
            <div class="ov-row__text"><div class="ov-row__label" id="ov-reset-label">重置全部数据</div></div>
            <button type="button" class="ov-danger-btn" id="ovResetBtn" aria-labelledby="ov-reset-label">重置</button>
          </div>
        </div>
      </section>`;
  }

  /* ------------------------------ 高级 ------------------------------ */
  function diagText() {
    let gl = '未知';
    try {
      const c = document.createElement('canvas');
      const g = c.getContext('webgl2') || c.getContext('webgl');
      gl = g ? 'WebGL 可用' : 'WebGL 不可用';
    } catch (err) { gl = 'WebGL 检测失败'; }
    let used = 0;
    try { used = JSON.stringify(ctx.state).length; } catch (err) { /* ignore */ }
    const hash = (window.location && window.location.hash) || '';
    return [
      `纸上生花 ${version()}（关于小版本 ${ABOUT_VERSION}）`,
      `页面：${window.location.pathname.split('/').pop() || 'index.html'} ${hash}`,
      `视口：${window.innerWidth}×${window.innerHeight} · DPR ${window.devicePixelRatio || 1}`,
      `存档：约 ${used} 字符 · 窗花 ${(ctx.state.ownedFlowers || []).length} 枚`,
      `图形：${gl} · 禁用 GPU 开关 ${settings().disableGpu ? '开' : '关'}`,
      `预加载：${settings().killPreload ? '已杀死' : '正常'} · 安全模式 ${settings().safeMode ? '开' : '关'}`,
      `动效：${settings().motion} · 音量：${settings().volume}%`,
    ].join('\n');
  }
  function advancedHtml() {
    const s = settings();
    const rowSwitch = (key, id, iconName, label, sub, danger) => `
      <div class="ov-row ov-row--stack">
        <span class="ov-row__icon${danger ? ' ov-row__icon--danger' : ''}" aria-hidden="true">${icon(iconName, 20)}</span>
        <div class="ov-row__text">
          <div class="ov-row__label" id="${id}-label">${label}</div>
          ${sub ? `<div class="ov-row__sub${danger ? ' ov-row__sub--danger' : ''}">${sub}</div>` : ''}
        </div>
        <button type="button" class="ov-switch" id="${id}" role="switch" aria-checked="${s[key] ? 'true' : 'false'}" aria-labelledby="${id}-label"><span class="pb-sr-only">${label}</span></button>
      </div>`;
    const rowBtn = (id, iconName, label, sub, btnText, danger) => `
      <div class="ov-row ov-row--stack">
        <span class="ov-row__icon${danger ? ' ov-row__icon--danger' : ''}" aria-hidden="true">${icon(iconName, 20)}</span>
        <div class="ov-row__text">
          <div class="ov-row__label" id="${id}-label">${label}</div>
          ${sub ? `<div class="ov-row__sub${danger ? ' ov-row__sub--danger' : ''}">${sub}</div>` : ''}
        </div>
        <${danger ? 'button type="button" class="ov-danger-btn"' : 'button type="button" class="ov-mini-btn"'} id="${id}" aria-labelledby="${id}-label">${btnText}</button>
      </div>`;
    return `
      <section class="ov-section" aria-labelledby="ov-sec-adv-perf">
        <h3 class="ov-section__title" id="ov-sec-adv-perf">性能与兼容</h3>
        <div class="ov-card">
          ${rowSwitch('disableGpu', 'ovDisableGpu', 'lock', '禁用 GPU', '可能会导致房子崩溃', true)}
          ${rowSwitch('killPreload', 'ovKillPreload', 'download', '杀死后台预加载', '极度卡顿，非内存极小不建议开启', true)}
          ${rowSwitch('safeMode', 'ovSafeMode', 'eye', '安全模式', '下次启动跳过开场、告示、3D 与雨声；主界面顶部可退出', false)}
        </div>
      </section>
      <section class="ov-section" aria-labelledby="ov-sec-adv-emg">
        <h3 class="ov-section__title" id="ov-sec-adv-emg">应急工具</h3>
        <div class="ov-card">
          ${rowBtn('ovResetSettings', 'reset', '重置设置开关', '音效、动效、音量、背景轮播等恢复默认；保留作品与进度', '重置', false)}
          ${rowBtn('ovDiagBtn', 'info', '诊断信息', '版本、存档占用、WebGL 与预加载状态', '查看', false)}
          ${rowBtn('ovReloadBtn', 'redo', '应急重载', '清掉本次会话临时状态后刷新页面；不删存档', '重载', false)}
          ${rowBtn('ovExportSave', 'download', '导出存档备份', '把当前存档导出为 JSON 文件', '导出', false)}
          ${rowBtn('ovImportSave', 'scroll', '导入存档备份', '校验后覆盖当前存档；导入前会先本地备份旧档', '导入', false)}
          ${rowBtn('ovReleaseCache', 'trash', '释放图片 / 纹理缓存', '丢弃已预热的图片与贴图引用，缓解内存压力', '释放', false)}
          ${rowBtn('ovClearBgCache', 'grid', '清空背景缓存', '清空首页背景图片缓存，下次切换时重新加载', '清空', false)}
          ${rowBtn('ovReplayOpening', 'play', '强制重播开场', '回到开场 Logo 重新走一遍（保留存档）', '重播', true)}
        </div>
        <input type="file" id="ovImportFile" accept=".json,application/json" hidden />
        <div class="ov-diag" id="ovDiagBox"${diagOpen ? '' : ' hidden'}>
          <pre class="ov-diag__pre" id="ovDiagOut">${ctx.esc(diagText())}</pre>
          <button type="button" class="ov-mini-btn" id="ovDiagCopy">复制</button>
        </div>
      </section>`;
  }

  /* ------------------------------ 百宝箱 ------------------------------ */
  const TREASURE_TOOLS = [
    ['poems', '窗诗', '100 首经典诗词名句', 'scroll'],
    ['motifs', '纹样寓意', '12 花样 · 6 纹样 · 6 纸色', 'flower'],
    ['draw', '灵感抽签', '随机纸色、折法与纹样', 'sparkle'],
    ['colors', '传统色卡', '六种纸色与色值', 'eye'],
    ['riddles', '窗花灯谜', '8 道窗花小知识', 'heart'],
    ['eggs', '彩蛋册', '已解锁与未解锁的彩蛋', 'star'],
  ];
  function treasureHtml() {
    if (treasureView !== 'home' && treasureView !== 'poems') {
      // 非窗诗子页保留状态；子页内容由各自渲染函数处理
    }
    const views = {
      home: treasureHomeHtml,
      poems: treasurePoemsHtml,
      motifs: treasureMotifsHtml,
      draw: treasureDrawHtml,
      colors: treasureColorsHtml,
      riddles: treasureRiddlesHtml,
      eggs: treasureEggsHtml,
    };
    const fn = views[treasureView] || treasureHomeHtml;
    return fn();
  }
  function treasureHead(title, sub) {
    return `<div class="ov-treasure-head">
      <button type="button" class="ov-mini-btn" data-treasure-back>← 百宝箱</button>
      <div class="ov-treasure-head__title"><b>${title}</b>${sub ? `<span>${sub}</span>` : ''}</div>
    </div>`;
  }
  function treasureHomeHtml() {
    return `
      <div class="ov-treasure">
        <div class="ov-treasure-grid">
          ${TREASURE_TOOLS.map(([id, name, desc, ico]) => `
            <button type="button" class="ov-treasure-tile" data-treasure-go="${id}">
              <span class="ov-treasure-tile__icon" aria-hidden="true">${icon(ico, 22)}</span>
              <span class="ov-treasure-tile__name">${name}</span>
              <span class="ov-treasure-tile__desc">${desc}</span>
            </button>`).join('')}
        </div>
      </div>`;
  }
  function poemPick() {
    if (poemState.used.length >= POEMS.length - 1) poemState.used = [];
    let idx = -1;
    let guard = 0;
    while ((idx < 0 || poemState.used.includes(idx) || idx === 99) && guard++ < 400) {
      idx = Math.floor(Math.random() * (POEMS.length - 1));
    }
    poemState.idx = idx;
    poemState.used.push(idx);
    poemState.shown = false;
  }
  function poemIsHidden() {
    // 第 100 首只在抽完其余 99 首后出现
    return poemState.used.length >= POEMS.length - 1;
  }
  function treasurePoemsHtml() {
    if (poemState.idx < 0) poemPick();
    const p = POEMS[poemState.idx] || POEMS[0];
    const gold = poemState.idx === 99 ? ' is-gold' : '';
    return `
      ${treasureHead('窗诗', `收录 ${POEMS.length} 首 · 点击诗签展开`)}
      <div class="ov-poem-wrap">
        <button type="button" class="ov-poem${gold}${poemState.shown ? ' is-shown' : ''}" id="ovPoemCard" aria-label="诗签，点击展开或合上">
          <span class="ov-poem__inner">
            <span class="ov-poem__face ov-poem__face--back">
              <span class="ov-poem__mark" aria-hidden="true">诗</span>
              <span class="ov-poem__hint">点击展笺</span>
            </span>
            <span class="ov-poem__face ov-poem__face--front">
              <span class="ov-poem__line">${ctx.esc(p.lines[0])}</span>
              <span class="ov-poem__line">${ctx.esc(p.lines[1])}</span>
              <span class="ov-poem__meta">${ctx.esc(p.dynasty)} · ${ctx.esc(p.author)} 《${ctx.esc(p.title)}》</span>
            </span>
          </span>
        </button>
        <div class="ov-poem-actions">
          <button type="button" class="ov-mini-btn" id="ovPoemNext">换一首</button>
          <button type="button" class="ov-mini-btn" id="ovPoemCopy">复制</button>
        </div>
        <p class="ov-poem-count">本轮已抽 ${poemState.used.length} / ${POEMS.length}</p>
      </div>`;
  }
  function treasureMotifsHtml() {
    return `
      ${treasureHead('纹样寓意', '剪纸里的好彩头')}
      <div class="ov-guide">
        <section class="ov-section"><h3 class="ov-section__title"><span>自由裁剪 · 花样</span><span class="ov-count">${MOTIF_GUIDE.length} 种</span></h3>
          <div class="ov-card ov-guide__list">${MOTIF_GUIDE.map(([id, name, desc]) => `<div class="ov-guide__row"><b>${name}</b><span>${desc}</span></div>`).join('')}</div>
        </section>
        <section class="ov-section"><h3 class="ov-section__title"><span>做一张窗花 · 纹样</span><span class="ov-count">${WORKSHOP_GUIDE.length} 种</span></h3>
          <div class="ov-card ov-guide__list">${WORKSHOP_GUIDE.map(([name, desc]) => `<div class="ov-guide__row"><b>${name}</b><span>${desc}</span></div>`).join('')}</div>
        </section>
        <section class="ov-section"><h3 class="ov-section__title"><span>纸色</span><span class="ov-count">${PAPER_GUIDE.length} 色</span></h3>
          <div class="ov-card ov-guide__list">${PAPER_GUIDE.map(([name, hex, desc]) => `<div class="ov-guide__row"><b><i class="ov-swatch" style="background:${hex}"></i>${name}</b><span>${desc}</span></div>`).join('')}</div>
        </section>
        <section class="ov-section"><h3 class="ov-section__title"><span>折法</span><span class="ov-count">${FOLD_GUIDE.length} 种</span></h3>
          <div class="ov-card ov-guide__list">${FOLD_GUIDE.map(([name, desc]) => `<div class="ov-guide__row"><b>${name}</b><span>${desc}</span></div>`).join('')}</div>
        </section>
      </div>`;
  }
  function treasureDrawHtml() {
    if (!drawState) drawState = drawOne();
    const d = drawState;
    return `
      ${treasureHead('灵感抽签', '不知道剪什么时，交给运气')}
      <div class="ov-draw">
        <div class="ov-draw__card">
          <div class="ov-draw__row"><span>纸色</span><b><i class="ov-swatch" style="background:${d.color.hex}"></i>${d.color.name}</b></div>
          <div class="ov-draw__row"><span>折法</span><b>${d.fold}</b></div>
          <div class="ov-draw__row"><span>纹样</span><b>${d.motif}</b></div>
          <p class="ov-draw__idea">${d.line}</p>
        </div>
        <div class="ov-poem-actions">
          <button type="button" class="ov-mini-btn" id="ovDrawNext">再抽一签</button>
          <button type="button" class="ov-mini-btn" id="ovDrawCut">去自由裁剪</button>
          <button type="button" class="ov-mini-btn" id="ovDrawWorkshop">去做一张窗花</button>
        </div>
      </div>`;
  }
  function drawOne() {
    const color = PAPER_GUIDE[Math.floor(Math.random() * PAPER_GUIDE.length)];
    const folds = [2, 4, 6, 8];
    const fold = folds[Math.floor(Math.random() * folds.length)] + '折';
    const motif = MOTIF_GUIDE[Math.floor(Math.random() * MOTIF_GUIDE.length)][1];
    const lines = ['慢一点下剪，红纸会记住你的手。', '先剪一个大形，再补细处。', '把今天的心情剪进去。', '留白也是窗花的一部分。', '剪坏了就重来，红纸多的是。'];
    return { color: { name: color[0], hex: color[1] }, fold, motif, line: lines[Math.floor(Math.random() * lines.length)] };
  }
  function treasureColorsHtml() {
    return `
      ${treasureHead('传统色卡', '点击色块复制色值')}
      <div class="ov-colors">
        ${PAPER_GUIDE.map(([name, hex, desc]) => `
          <button type="button" class="ov-color" data-color="${hex}" data-color-name="${name}">
            <span class="ov-color__chip" style="background:${hex}"></span>
            <span class="ov-color__text"><b>${name}</b><span>${hex} · ${desc}</span></span>
          </button>`).join('')}
      </div>`;
  }
  function treasureRiddlesHtml() {
    const item = RIDDLES[riddleState.idx] || RIDDLES[0];
    const picked = riddleState.picked;
    return `
      ${treasureHead('窗花灯谜', `第 ${riddleState.idx + 1} / ${RIDDLES.length} 题`)}
      <div class="ov-riddle">
        <p class="ov-riddle__q">${item.q}</p>
        <div class="ov-riddle__opts">
          ${item.options.map((opt, i) => {
            let cls = '';
            if (picked >= 0) cls = i === item.a ? ' is-right' : i === picked ? ' is-wrong' : '';
            return `<button type="button" class="ov-riddle__opt${cls}" data-riddle-opt="${i}"${picked >= 0 ? ' disabled' : ''}>${opt}</button>`;
          }).join('')}
        </div>
        <div class="ov-poem-actions">
          <button type="button" class="ov-mini-btn" id="ovRiddleNext">${picked >= 0 ? '下一题' : '跳过'}</button>
        </div>
      </div>`;
  }
  function treasureEggsHtml() {
    const unlocked = (ctx.state && ctx.state.eggs) || {};
    const n = EGGS.filter((e) => unlocked[e.id]).length;
    return `
      ${treasureHead('彩蛋册', `已找到 ${n} / ${EGGS.length} 枚`)}
      <div class="ov-egg-list">
        ${EGGS.map((e) => {
          const on = !!unlocked[e.id];
          return `<div class="ov-egg${on ? ' is-on' : ''}">
            <span class="ov-egg__seal" aria-hidden="true">${on ? '剪' : '？'}</span>
            <span class="ov-egg__text"><b>${on ? ctx.esc(e.name) : '未解锁'}</b><span>${ctx.esc(on ? e.how : e.hint)}</span></span>
          </div>`;
        }).join('')}
      </div>`;
  }

  /* ------------------------------ 关于 ------------------------------ */
  function aboutHtml() {
    const lines = ABOUT_LINES.map((line, i) => `
      <li class="ov-aboutline"><span class="ov-aboutline__text" data-about-line="${i}">${ctx.esc(line)}</span></li>`).join('');
    return `
      <div class="ov-about">
        <div class="ov-brandcard">
          <div class="ov-brandcard__text">
            <div class="ov-brandcard__name">纸上生花</div>
            <div class="ov-brandcard__ver" id="ovVersion" role="button" tabindex="0" title="版本 ${ctx.esc(ABOUT_VERSION)}">版本 ${ctx.esc(ABOUT_VERSION)}</div>
          </div>
        </div>
        <section class="ov-section" aria-labelledby="ov-sec-about">
          <h3 class="ov-section__title" id="ov-sec-about">关于</h3>
          <div class="ov-card ov-card--about"><ul class="ov-aboutlines" id="ov-aboutlines">${lines}</ul></div>
        </section>
        <p class="ov-ver-egg" id="ovVerEgg" hidden>这行小字只在点亮版本号后才出现：纸短情长，慢慢开。</p>
        <div class="ov-about__actions">
          <a class="ov-linkbtn" id="ovProcessLink" data-ov-process href="../过程.html" target="_blank" rel="noopener noreferrer"><span>制作过程</span></a>
          <a class="ov-linkbtn" id="ovGithubLink" data-ov-github href="${ctx.esc(ABOUT_REPO_URL)}" target="_blank" rel="noopener noreferrer"><span>GitHub 仓库</span></a>
          <button type="button" class="ov-linkbtn" id="ovReplayWelcome"><span>重新播放启动画面</span></button>
        </div>
      </div>`;
  }

  /* ------------------------------ 素材 + 彩蛋清单 ------------------------------ */
  function creditsHtml() {
    const bgs = Array.isArray(ctx.backgrounds) ? ctx.backgrounds : [];
    const flowers = Array.isArray(ctx.catalog) ? ctx.catalog : [];
    const bgItems = bgs.map((bg) => creditCard({ name: bg.title, image: bg.image, credit: bg.credit })).join('');
    const flowerItems = flowers.map((f) => creditCard(f)).join('');
    const unlocked = (ctx.state && ctx.state.eggs) || {};
    return `
      <div class="ov-credits-wrap">
        <section class="ov-section" aria-labelledby="ov-sec-bg">
          <h3 class="ov-section__title" id="ov-sec-bg"><span>背景照片</span><span class="ov-count">${bgs.length} 张</span></h3>
          <div class="ov-credits" id="ovCreditsBg">${bgItems}</div>
        </section>
        <section class="ov-section" aria-labelledby="ov-sec-flower">
          <h3 class="ov-section__title" id="ov-sec-flower"><span>窗花照片</span><span class="ov-count">${flowers.length} 张</span></h3>
          <div class="ov-credits" id="ovCreditsFlower">${flowerItems}</div>
        </section>
        <section class="ov-section ov-eggs-guide" aria-labelledby="ov-sec-eggs">
          <h3 class="ov-section__title" id="ov-sec-eggs"><span>彩蛋与触发方式</span><span class="ov-count">${EGGS.filter((e) => unlocked[e.id]).length} / ${EGGS.length} 已解锁</span></h3>
          <div class="ov-card ov-eggs-guide__list">
            ${EGGS.map((e, i) => `<div class="ov-guide__row"><b>${i + 1}. ${ctx.esc(e.name)}</b><span>${ctx.esc(e.how)}</span></div>`).join('')}
          </div>
        </section>
      </div>`;
  }

  /* ------------------------------ 渲染 ------------------------------ */
  function bodyHtml() {
    if (tab === 'advanced') return advancedHtml();
    if (tab === 'treasure') return treasureHtml();
    if (tab === 'about') return aboutHtml();
    if (tab === 'credits') return creditsHtml();
    return generalHtml();
  }
  function render() {
    if (!panel) return;
    panel.innerHTML = `
      <div class="ov-layout">
        <aside class="ov-side">
          <div class="ov-side__brand">
            <span class="ov-brandmark ov-brandmark--sm" aria-hidden="true">剪</span>
            <div class="ov-side__brandtext"><div class="ov-side__name">纸上生花</div></div>
          </div>
          <nav class="ov-nav" role="tablist" aria-label="设置分类">
            ${TABS.map((t) => `
            <button type="button" class="ov-tab${t.id === tab ? ' is-active' : ''}" role="tab" id="ovTab-${t.id}" data-tab="${t.id}" aria-selected="${t.id === tab ? 'true' : 'false'}" aria-controls="ovBody" tabindex="${t.id === tab ? '0' : '-1'}">
              ${icon(t.icon, 16)}<span>${t.label}</span>
            </button>`).join('')}
          </nav>
          <div class="ov-side__foot">v${ctx.esc(version().split('.').slice(0, 2).join('.'))}</div>
        </aside>
        <section class="ov-main">
          <header class="ov-head">
            <h2 class="ov-title" id="ov-settings-title">设置</h2>
            <button type="button" class="ov-close" id="ovCloseBtn" aria-label="关闭" title="关闭">${icon('close', 20)}</button>
          </header>
          <div class="ov-body pb-scroll" id="ovBody" role="tabpanel" aria-labelledby="ovTab-${tab}">${bodyHtml()}</div>
        </section>
      </div>`;
    bind();
  }

  function switchTab(next) {
    const target = normalizeTab(next);
    if (target === tab) return;
    play('click');
    tab = target;
    if (tab === 'treasure') treasureView = 'home';
    render();
    panel?.querySelector(`.ov-tab[data-tab="${tab}"]`)?.focus();
  }

  /* ------------------------------ 高级动作 ------------------------------ */
  function downloadJson(name, obj) {
    try {
      const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch (err) { toast('导出失败', 'error'); }
  }
  async function confirmAction(opts) {
    try { return await ctx.confirm(opts); } catch (err) { return false; }
  }

  function bindAdvanced() {
    const s = settings();
    const sw = (id, key, after) => {
      panel.querySelector(id)?.addEventListener('click', () => {
        const next = !s[key];
        updateSettings({ [key]: next }, { emit: after && next ? after : '' });
        play('click');
        if (key === 'killPreload') window.dispatchEvent(new CustomEvent(next ? 'pb:kill-preload' : 'pb:preload-restore'));
        if (key === 'disableGpu') window.dispatchEvent(new CustomEvent('pb:gpu-pref-changed'));
        render();
        panel?.querySelector(id)?.focus();
      });
    };
    sw('#ovKillPreload', 'killPreload');
    sw('#ovDisableGpu', 'disableGpu');
    sw('#ovSafeMode', 'safeMode');

    panel.querySelector('#ovResetSettings')?.addEventListener('click', async () => {
      play('click');
      const ok = await confirmAction({ title: '重置设置开关？', message: '音效、动效、音量、背景轮播与高级开关会恢复默认；作品、进度与房子布置保留。', okText: '重置设置', cancelText: '取消' });
      if (!ok) return;
      ctx.update((st) => { st.settings = Object.assign({}, SETTINGS_DEFAULT); });
      ctx.applyMotionClass();
      window.dispatchEvent(new CustomEvent('pb:settings-reset'));
      toast('设置已恢复默认（作品保留）', 'success');
      render();
    });
    panel.querySelector('#ovDiagBtn')?.addEventListener('click', () => {
      diagOpen = !diagOpen;
      const box = panel.querySelector('#ovDiagBox');
      const out = panel.querySelector('#ovDiagOut');
      if (out) out.textContent = diagText();
      if (box) box.hidden = !diagOpen;
      play('click');
    });
    panel.querySelector('#ovDiagCopy')?.addEventListener('click', async () => {
      const text = diagText();
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(text);
        else {
          const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
        }
        toast('已复制诊断信息', 'success');
      } catch (err) { toast('复制失败，请手动选择文本', 'error'); }
    });
    panel.querySelector('#ovReloadBtn')?.addEventListener('click', async () => {
      play('click');
      const ok = await confirmAction({ title: '应急重载？', message: '清掉本次会话的临时状态并刷新页面，不会删除存档。', okText: '重载页面', cancelText: '取消' });
      if (!ok) return;
      try { sessionStorage.removeItem('paperBloom.safeBoot'); } catch (err) { /* ignore */ }
      window.location.reload();
    });
    panel.querySelector('#ovExportSave')?.addEventListener('click', () => {
      play('click');
      const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
      downloadJson(`paperBloom-state-${stamp}.json`, ctx.state);
      toast('已导出存档备份', 'success');
    });
    panel.querySelector('#ovImportSave')?.addEventListener('click', () => {
      play('click');
      panel.querySelector('#ovImportFile')?.click();
    });
    panel.querySelector('#ovImportFile')?.addEventListener('change', async (ev) => {
      const file = ev.target && ev.target.files && ev.target.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        const obj = JSON.parse(text);
        if (!obj || typeof obj !== 'object' || !Array.isArray(obj.ownedFlowers) || !obj.mainLoop) throw new Error('结构不符');
        const ok = await confirmAction({ title: '导入存档？', message: '当前存档会先在本机备份，然后被导入的存档覆盖并刷新页面。', okText: '导入并刷新', cancelText: '取消', danger: true });
        if (!ok) return;
        try { localStorage.setItem('paperBloom.state.v6.bak', JSON.stringify(ctx.state)); } catch (err) { /* ignore */ }
        // 旧版备份（v5 及更早）：与自动迁移一致，学习进度重置，窗花/房子/设置保留
        if (!(Number(obj.version) >= 6)) {
          obj.version = 6;
          obj.learn = { gates: {}, rewards: {} };
          obj.mainLoop = {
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
          obj.pendingRedo = null;
        }
        localStorage.setItem('paperBloom.state.v6', JSON.stringify(obj));
        toast('已导入存档，正在刷新…', 'success');
        setTimeout(() => window.location.reload(), 500);
      } catch (err) {
        toast('导入失败：不是有效的存档文件', 'error');
      } finally {
        try { ev.target.value = ''; } catch (err) { /* ignore */ }
      }
    });
    panel.querySelector('#ovReleaseCache')?.addEventListener('click', () => {
      play('click');
      window.dispatchEvent(new CustomEvent('pb:release-cache'));
      try { if (window.gc) window.gc(); } catch (err) { /* ignore */ }
      toast('已请求释放图片 / 纹理缓存', 'success');
    });
    panel.querySelector('#ovClearBgCache')?.addEventListener('click', () => {
      play('click');
      window.dispatchEvent(new CustomEvent('pb:clear-bg-cache'));
      toast('已清空背景缓存', 'success');
    });
    panel.querySelector('#ovReplayOpening')?.addEventListener('click', async () => {
      play('click');
      const ok = await confirmAction({ title: '重播开场？', message: '会回到开场 Logo 重新走一遍；存档、窗花与房子布置保留。', okText: '重播开场', cancelText: '取消', danger: true });
      if (!ok) return;
      closeSettings();
      window.setTimeout(() => {
        try {
          const base = window.location.href.split('#')[0];
          window.location.href = new URL('开局logo.html?launch=1', base).href;
        } catch (err) { window.location.reload(); }
      }, 200);
    });
  }

  /* ------------------------------ 百宝箱绑定 ------------------------------ */
  function bindTreasure() {
    panel.querySelectorAll('[data-treasure-back]').forEach((btn) => btn.addEventListener('click', () => {
      play('click');
      treasureView = 'home';
      render();
    }));
    panel.querySelectorAll('[data-treasure-go]').forEach((btn) => btn.addEventListener('click', () => {
      play('click');
      treasureView = btn.getAttribute('data-treasure-go');
      render();
    }));
    if (treasureView === 'poems') {
      const card = panel.querySelector('#ovPoemCard');
      card?.addEventListener('click', () => {
        poemState.shown = !poemState.shown;
        card.classList.toggle('is-shown', poemState.shown);
        play('click');
        if (poemState.shown && poemState.idx === 99) ctx.unlockEgg('shicheng');
      });
      panel.querySelector('#ovPoemNext')?.addEventListener('click', () => {
        play('click');
        if (poemIsHidden()) { poemState.idx = 99; poemState.used = Array.from({ length: POEMS.length - 1 }, (_, i) => i); poemState.used.push(99); }
        else poemPick();
        poemState.shown = false;
        render();
        if (poemState.idx === 99) toast('抽到了隐藏的第一百首', 'success');
      });
      panel.querySelector('#ovPoemCopy')?.addEventListener('click', async () => {
        const p = POEMS[poemState.idx] || POEMS[0];
        const text = `${p.lines[0]}，${p.lines[1]}。\n——${p.dynasty} · ${p.author}《${p.title}》`;
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(text);
          else { const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); }
          toast('已复制这首诗', 'success');
        } catch (err) { toast('复制失败', 'error'); }
      });
    }
    if (treasureView === 'draw') {
      panel.querySelector('#ovDrawNext')?.addEventListener('click', () => { play('click'); drawState = drawOne(); render(); });
      panel.querySelector('#ovDrawCut')?.addEventListener('click', () => { play('click'); closeSettings(); try { ctx.go('#/cut/free'); } catch (err) { /* ignore */ } });
      panel.querySelector('#ovDrawWorkshop')?.addEventListener('click', () => { play('click'); closeSettings(); try { ctx.go('#/workshop'); } catch (err) { /* ignore */ } });
    }
    if (treasureView === 'colors') {
      panel.querySelectorAll('[data-color]').forEach((btn) => btn.addEventListener('click', async () => {
        const hex = btn.getAttribute('data-color');
        const name = btn.getAttribute('data-color-name');
        play('click');
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(hex);
          else { const ta = document.createElement('textarea'); ta.value = hex; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); }
          toast(`已复制 ${name} ${hex}`, 'success');
        } catch (err) { toast(`${name} ${hex}`, 'info'); }
      }));
    }
    if (treasureView === 'riddles') {
      const item = RIDDLES[riddleState.idx] || RIDDLES[0];
      panel.querySelectorAll('[data-riddle-opt]').forEach((btn) => btn.addEventListener('click', () => {
        if (riddleState.picked >= 0) return;
        riddleState.picked = Number(btn.getAttribute('data-riddle-opt'));
        play(riddleState.picked === item.a ? 'success' : 'error');
        render();
      }));
      panel.querySelector('#ovRiddleNext')?.addEventListener('click', () => {
        play('click');
        riddleState.idx = (riddleState.idx + 1) % RIDDLES.length;
        riddleState.picked = -1;
        render();
      });
    }
  }

  /* ------------------------------ 绑定 ------------------------------ */
  function bind() {
    if (!panel) return;
    panel.querySelector('#ovCloseBtn')?.addEventListener('click', () => closeSettings());
    const tabs = Array.from(panel.querySelectorAll('.ov-tab'));
    tabs.forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')));
      btn.addEventListener('keydown', (e) => {
        if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
        e.preventDefault();
        const idx = TABS.findIndex((t) => t.id === tab);
        let nextIdx = idx;
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') nextIdx = (idx + 1) % TABS.length;
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') nextIdx = (idx - 1 + TABS.length) % TABS.length;
        else if (e.key === 'Home') nextIdx = 0;
        else if (e.key === 'End') nextIdx = TABS.length - 1;
        if (nextIdx === idx) return;
        play('click');
        tab = TABS[nextIdx].id;
        render();
        panel?.querySelector(`.ov-tab[data-tab="${tab}"]`)?.focus();
      });
    });

    if (tab === 'general') {
      panel.querySelector('#ovSoundToggle')?.addEventListener('click', () => {
        const next = !settings().sound;
        updateSettings({ sound: next });
        if (next) play('click');
        render();
        panel?.querySelector('#ovSoundToggle')?.focus();
      });
      panel.querySelectorAll('.ov-segment__btn[data-motion]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const value = btn.getAttribute('data-motion');
          if (!['auto', 'reduce', 'full'].includes(value) || settings().motion === value) return;
          updateSettings({ motion: value }, { motion: true });
          play('click');
          render();
          panel?.querySelector(`.ov-segment__btn[data-motion="${value}"]`)?.focus();
        });
      });
      panel.querySelector('#ovAutoplayToggle')?.addEventListener('click', () => {
        updateSettings({ homeAutoplay: settings().homeAutoplay === false });
        play('click');
        render();
        panel?.querySelector('#ovAutoplayToggle')?.focus();
      });
      panel.querySelectorAll('.ov-segment__btn[data-interval]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const n = Number(btn.getAttribute('data-interval'));
          if (!INTERVAL_OPTIONS.includes(n) || Number(settings().homeInterval) === n) return;
          updateSettings({ homeInterval: n });
          play('click');
          render();
        });
      });
      const range = panel.querySelector('#ovVolumeRange');
      const val = panel.querySelector('#ovVolumeVal');
      range?.addEventListener('input', () => {
        if (val) val.textContent = `${range.value}%`;
      });
      range?.addEventListener('change', () => {
        updateSettings({ volume: Number(range.value) });
        play('click');
      });
      panel.querySelector('#ovResetBtn')?.addEventListener('click', async () => {
        play('click');
        const ok = await ctx.confirm({ title: '重置全部数据？', message: '学习进度、窗花、房子布置、设置与告示记录将全部清空，且无法恢复。', okText: '确认重置', cancelText: '取消', danger: true });
        if (!ok) return;
        try {
          const dt = window.__devtools;
          if (dt && typeof dt.isEnabled === 'function' && dt.isEnabled() && typeof dt.disable === 'function') dt.disable();
        } catch (err) { /* ignore */ }
        clearAllAppStorage();
        play('success');
        toast('已重置全部数据，正在重新开始…', 'success');
        leaveForFreshStart();
      });
    }

    if (tab === 'advanced') bindAdvanced();
    if (tab === 'treasure') bindTreasure();

    if (tab === 'about') {
      panel.querySelector('#ovGithubLink')?.addEventListener('click', () => play('click'));
      const ver = panel.querySelector('#ovVersion');
      const bumpVersion = () => {
        verClicks += 1;
        if (verClickTimer) clearTimeout(verClickTimer);
        verClickTimer = setTimeout(() => { verClicks = 0; }, 1600);
        if (verClicks >= 3) {
          verClicks = 0;
          const egg = panel.querySelector('#ovVerEgg');
          if (egg) egg.hidden = false;
          ctx.unlockEgg('banben');
          play('success');
        }
      };
      ver?.addEventListener('click', bumpVersion);
      ver?.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); bumpVersion(); } });
      panel.querySelector('#ovReplayWelcome')?.addEventListener('click', () => {
        play('click');
        closeSettings();
        window.setTimeout(() => {
          const fn = (window.paperBloom && typeof window.paperBloom.showWelcome === 'function' && window.paperBloom.showWelcome) || (typeof ctx.showWelcome === 'function' ? ctx.showWelcome : null);
          if (typeof fn === 'function') { try { fn(); } catch (err) { console.warn('[settings] 重播启动画面失败：', err); } }
        }, 240);
      });
    }

    if (tab === 'credits') {
      panel.querySelectorAll('.ov-credit[href]').forEach((a) => a.addEventListener('click', () => play('click')));
    }
  }

  /* ------------------------------ 焦点与键盘 ------------------------------ */
  function focusables() {
    if (!panel) return [];
    return Array.from(panel.querySelectorAll('button:not([disabled]), a[href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])'))
      .filter((el) => el.offsetParent !== null || el === document.activeElement);
  }
  function onKeyDown(e) {
    if (!backdrop) return;
    if (document.querySelector('.pb-modal-backdrop:not(.ov-backdrop)')) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeSettings(); return; }
    if (e.key === 'Tab') {
      const list = focusables();
      if (!list.length) return;
      const first = list[0]; const last = list[list.length - 1];
      if (!panel.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  }

  /* ------------------------------ 打开 / 关闭 ------------------------------ */
  function openSettings(initialTab = 'general') {
    const nextTab = normalizeTab(initialTab);
    if (backdrop) {
      if (tab !== nextTab) { tab = nextTab; render(); }
      return;
    }
    closing = false;
    tab = nextTab;
    opener = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
    backdrop = document.createElement('div');
    backdrop.className = 'pb-modal-backdrop ov-backdrop';
    backdrop.innerHTML = `<div class="pb-modal ov-settings" role="dialog" aria-modal="true" aria-labelledby="ov-settings-title"></div>`;
    panel = backdrop.querySelector('.ov-settings');
    document.body.appendChild(backdrop);
    render();
    backdrop.addEventListener('mousedown', (e) => { if (e.target === backdrop) closeSettings(); });
    keyHandler = onKeyDown;
    document.addEventListener('keydown', keyHandler, true);
    window.setTimeout(() => { panel?.querySelector('#ovCloseBtn')?.focus(); }, 40);
    play('click');
  }

  function closeSettings() {
    if (!backdrop || closing) return;
    closing = true;
    const el = backdrop;
    if (keyHandler) { document.removeEventListener('keydown', keyHandler, true); keyHandler = null; }
    backdrop = null;
    panel = null;
    el.classList.add('is-leaving');
    window.setTimeout(() => {
      el.remove();
      closing = false;
      if (opener && typeof opener.focus === 'function' && document.contains(opener)) {
        try { opener.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
      }
      opener = null;
    }, 200);
  }

  function isOpen() { return !!backdrop; }

  return { openSettings, closeSettings, isOpen, open: openSettings, close: closeSettings };
}
