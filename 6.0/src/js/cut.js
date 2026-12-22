/* ==========================================================================
   纸上生花 · 裁剪工坊（craft 维护）
   - createCutter(ctx, options)  可复用裁剪组件（阶段 6 主循环 / 自由裁剪共用）
   - createCutModule(ctx)        自由裁剪页路由模块（#/cut）
   - buildFlowerSvg(meta)        生成透明镂空成品 SVG（<mask>，红纸 #c0392b）
   - svgToDataUrl / svgFromDataUrl  成品 SVG ↔ data URL
   依赖：ctx（CONTRACT.md §2）；不依赖任何外部库与网络资源。
   ========================================================================== */

/* ------------------------------ 常量与数据 ------------------------------ */
const PAPER_R = 100;
const MOTIF_S = 10;
const PAPER_RED = '#c0392b';
const VIEW = 120;
const CN_NUM = { 2: '二', 4: '四', 6: '六', 8: '八' };
const FOLD_VALUES = [2, 4, 6, 8];
const FONT_IDS = ['kai', 'li', 'song', 'hei'];

const FONTS = [
  { id: 'kai', name: '楷体', family: 'KaiTi, STKaiti, Kaiti SC, 楷体, serif', weight: 700 },
  { id: 'li', name: '隶书', family: 'LiSu, STLiti, 隶书, KaiTi, STKaiti, serif', weight: 400 },
  { id: 'song', name: '宋体', family: 'SimSun, Songti SC, STSong, 宋体, serif', weight: 700 },
  { id: 'hei', name: '黑体', family: 'SimHei, Heiti SC, Microsoft YaHei, 黑体, sans-serif', weight: 700 },
];
const FONT_BY_ID = Object.fromEntries(FONTS.map((f) => [f.id, f]));

const STROKE_W = 4.8; // 自由剪刀线宽（viewBox 单位）
const STROKE_MAX = 48; // 最多自由剪线条数
const STROKE_PTS_MAX = 260; // 单条最多采样点
const STROKE_MIN_STEP = 1.6; // 采样最小间距

const RING_OUTER = 90;
const RING_INNER = 85;
const RING_GAP_D =
  `M0,-${RING_OUTER}A${RING_OUTER},${RING_OUTER} 0 1,1 0,${RING_OUTER}A${RING_OUTER},${RING_OUTER} 0 1,1 0,-${RING_OUTER}Z ` +
  `M0,-${RING_INNER}A${RING_INNER},${RING_INNER} 0 1,0 0,${RING_INNER}A${RING_INNER},${RING_INNER} 0 1,0 0,-${RING_INNER}Z`;

/* ------------------------------ 小工具 ------------------------------ */
function fmt(v) {
  const n = Math.round(Number(v) * 100) / 100;
  return Object.is(n, -0) ? '0' : String(n);
}

function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function cleanName(value) {
  return String(value == null ? '' : value)
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 16);
}

function safeFileName(name) {
  const s = String(name == null ? '' : name)
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24);
  return s || '我的窗花';
}

function genFlowerId() {
  return 'm_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
}

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

/* 把图标调用收敛成安全函数：core 未实现或返回空时退回空串，文字按钮仍可用 */
function makeIcon(ctx) {
  return function icon(name, size = 18, cls = '') {
    try {
      if (ctx && typeof ctx.icon === 'function') {
        const s = ctx.icon(name, size, cls);
        if (typeof s === 'string' && s) return s;
      }
    } catch (err) {
      /* ignore */
    }
    return '';
  };
}

function makeSfx(ctx) {
  return function sfx(name) {
    try {
      if (ctx && typeof ctx.playSfx === 'function') ctx.playSfx(name);
    } catch (err) {
      /* ignore */
    }
  };
}

function makeToast(ctx) {
  return function toastMsg(message, type = 'info') {
    try {
      if (ctx && typeof ctx.toast === 'function') ctx.toast(message, type);
    } catch (err) {
      /* ignore */
    }
  };
}

function prefersReducedMotion(ctx) {
  try {
    if (ctx && typeof ctx.motionReduced === 'function') return !!ctx.motionReduced();
  } catch (err) {
    /* ignore */
  }
  try {
    return !!(typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch (err) {
    return false;
  }
}

/* ------------------------------ 纹样库 ------------------------------ */
/* 每个纹样给出以 (x,y) 为中心、尺度 s 的 SVG path；可使用 evenodd（铜钱、月牙的镂空/缺口） */
const MOTIFS = [
  {
    id: 'circle',
    name: '圆点',
    path: (x, y, s) =>
      `M${fmt(x - s)},${fmt(y)}a${fmt(s)},${fmt(s)} 0 1,0 ${fmt(2 * s)},0a${fmt(s)},${fmt(s)} 0 1,0 ${fmt(-2 * s)},0Z`,
  },
  {
    id: 'diamond',
    name: '菱形',
    path: (x, y, s) =>
      `M${fmt(x)},${fmt(y - s)}L${fmt(x + s * 0.78)},${fmt(y)}L${fmt(x)},${fmt(y + s)}L${fmt(x - s * 0.78)},${fmt(y)}Z`,
  },
  {
    id: 'petal',
    name: '花瓣',
    path: (x, y, s) =>
      `M${fmt(x)},${fmt(y - s)}C${fmt(x + s * 0.95)},${fmt(y - s * 0.5)} ${fmt(x + s * 0.72)},${fmt(y + s * 0.5)} ${fmt(x)},${fmt(y + s)}` +
      `C${fmt(x - s * 0.72)},${fmt(y + s * 0.5)} ${fmt(x - s * 0.95)},${fmt(y - s * 0.5)} ${fmt(x)},${fmt(y - s)}Z`,
  },
  {
    id: 'triangle',
    name: '三角',
    path: (x, y, s) =>
      `M${fmt(x)},${fmt(y - s)}L${fmt(x + s * 0.92)},${fmt(y + s * 0.7)}L${fmt(x - s * 0.92)},${fmt(y + s * 0.7)}Z`,
  },
  {
    id: 'coin',
    name: '铜钱',
    path: (x, y, s) => {
      const h = s * 0.38;
      return (
        `M${fmt(x - s)},${fmt(y)}a${fmt(s)},${fmt(s)} 0 1,0 ${fmt(2 * s)},0a${fmt(s)},${fmt(s)} 0 1,0 ${fmt(-2 * s)},0Z ` +
        `M${fmt(x - h)},${fmt(y - h)}h${fmt(2 * h)}v${fmt(2 * h)}h${fmt(-2 * h)}Z`
      );
    },
  },
  {
    id: 'crescent',
    name: '月牙',
    path: (x, y, s) => {
      const cx = x + s * 0.42;
      const cy = y;
      const r2 = s * 0.82;
      return (
        `M${fmt(x - s)},${fmt(y)}a${fmt(s)},${fmt(s)} 0 1,0 ${fmt(2 * s)},0a${fmt(s)},${fmt(s)} 0 1,0 ${fmt(-2 * s)},0Z ` +
        `M${fmt(cx - r2)},${fmt(cy)}a${fmt(r2)},${fmt(r2)} 0 1,0 ${fmt(2 * r2)},0a${fmt(r2)},${fmt(r2)} 0 1,0 ${fmt(-2 * r2)},0Z`
      );
    },
  },
  {
    id: 'drop',
    name: '水滴',
    path: (x, y, s) =>
      `M${fmt(x)},${fmt(y - s)}C${fmt(x + s * 0.86)},${fmt(y - s * 0.12)} ${fmt(x + s * 0.78)},${fmt(y + s * 0.92)} ${fmt(x)},${fmt(y + s)}` +
      `C${fmt(x - s * 0.78)},${fmt(y + s * 0.92)} ${fmt(x - s * 0.86)},${fmt(y - s * 0.12)} ${fmt(x)},${fmt(y - s)}Z`,
  },
  {
    id: 'star',
    name: '星形',
    path: (x, y, s) => {
      const ri = s * 0.44;
      let d = '';
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const rr = i % 2 ? ri : s;
        d += `${i ? 'L' : 'M'}${fmt(x + Math.cos(a) * rr)},${fmt(y + Math.sin(a) * rr)}`;
      }
      return d + 'Z';
    },
  },
  {
    id: 'cloud',
    name: '云纹',
    path: (x, y, s) =>
      `M${fmt(x - s * 0.96)},${fmt(y + s * 0.42)}` +
      `C${fmt(x - s * 1.12)},${fmt(y + s * 0.02)} ${fmt(x - s * 0.76)},${fmt(y - s * 0.22)} ${fmt(x - s * 0.46)},${fmt(y - s * 0.06)}` +
      `C${fmt(x - s * 0.42)},${fmt(y - s * 0.58)} ${fmt(x + s * 0.26)},${fmt(y - s * 0.66)} ${fmt(x + s * 0.4)},${fmt(y - s * 0.16)}` +
      `C${fmt(x + s * 0.76)},${fmt(y - s * 0.32)} ${fmt(x + s * 1.12)},${fmt(y + s * 0.02)} ${fmt(x + s * 0.96)},${fmt(y + s * 0.42)}Z`,
  },
  {
    id: 'ingot',
    name: '元宝',
    path: (x, y, s) =>
      `M${fmt(x - s)},${fmt(y - s * 0.34)}` +
      `Q${fmt(x - s * 0.9)},${fmt(y - s * 0.74)} ${fmt(x - s * 0.48)},${fmt(y - s * 0.56)}` +
      `Q${fmt(x)},${fmt(y - s * 0.02)} ${fmt(x + s * 0.48)},${fmt(y - s * 0.56)}` +
      `Q${fmt(x + s * 0.9)},${fmt(y - s * 0.74)} ${fmt(x + s)},${fmt(y - s * 0.34)}` +
      `Q${fmt(x + s * 0.94)},${fmt(y + s * 0.62)} ${fmt(x + s * 0.46)},${fmt(y + s * 0.62)}` +
      `L${fmt(x - s * 0.46)},${fmt(y + s * 0.62)}` +
      `Q${fmt(x - s * 0.94)},${fmt(y + s * 0.62)} ${fmt(x - s)},${fmt(y - s * 0.34)}Z`,
  },
  {
    id: 'heart',
    name: '桃心',
    path: (x, y, s) =>
      `M${fmt(x)},${fmt(y + s * 0.86)}` +
      `C${fmt(x - s * 1.12)},${fmt(y + s * 0.16)} ${fmt(x - s * 0.96)},${fmt(y - s * 0.84)} ${fmt(x - s * 0.3)},${fmt(y - s * 0.56)}` +
      `C${fmt(x - s * 0.12)},${fmt(y - s * 0.48)} ${fmt(x - s * 0.03)},${fmt(y - s * 0.32)} ${fmt(x)},${fmt(y - s * 0.18)}` +
      `C${fmt(x + s * 0.03)},${fmt(y - s * 0.32)} ${fmt(x + s * 0.12)},${fmt(y - s * 0.48)} ${fmt(x + s * 0.3)},${fmt(y - s * 0.56)}` +
      `C${fmt(x + s * 0.96)},${fmt(y - s * 0.84)} ${fmt(x + s * 1.12)},${fmt(y + s * 0.16)} ${fmt(x)},${fmt(y + s * 0.86)}Z`,
  },
  {
    id: 'gourd',
    name: '葫芦',
    path: (x, y, s) =>
      `M${fmt(x)},${fmt(y - s * 0.95)}` +
      `C${fmt(x + s * 0.42)},${fmt(y - s * 0.95)} ${fmt(x + s * 0.5)},${fmt(y - s * 0.45)} ${fmt(x + s * 0.18)},${fmt(y - s * 0.12)}` +
      `C${fmt(x + s * 0.66)},${fmt(y + s * 0.05)} ${fmt(x + s * 0.78)},${fmt(y + s * 0.42)} ${fmt(x + s * 0.62)},${fmt(y + s * 0.7)}` +
      `C${fmt(x + s * 0.45)},${fmt(y + s * 1.02)} ${fmt(x - s * 0.45)},${fmt(y + s * 1.02)} ${fmt(x - s * 0.62)},${fmt(y + s * 0.7)}` +
      `C${fmt(x - s * 0.78)},${fmt(y + s * 0.42)} ${fmt(x - s * 0.66)},${fmt(y + s * 0.05)} ${fmt(x - s * 0.18)},${fmt(y - s * 0.12)}` +
      `C${fmt(x - s * 0.5)},${fmt(y - s * 0.45)} ${fmt(x - s * 0.42)},${fmt(y - s * 0.95)} ${fmt(x)},${fmt(y - s * 0.95)}Z`,
  },
];
const MOTIF_BY_ID = Object.fromEntries(MOTIFS.map((m) => [m.id, m]));

function motifPath(motifId, x, y, s) {
  const m = MOTIF_BY_ID[motifId];
  if (!m) return '';
  return m.path(x, y, s);
}

/* ------------------------------ meta 规范化 ------------------------------ */
/**
 * 把任意来源的 meta 规整为内部结构：
 * { mode:'fold'|'special', folds, special, font, variant, placed:[{x,y,motifId}], name }
 * 兼容旧版把「囍/单喜」写在 font 里的数据。
 */
export function normalizeMeta(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const mode = src.mode === 'special' ? 'special' : 'fold';
  const folds = FOLD_VALUES.map(Number).includes(Number(src.folds)) ? Number(src.folds) : 4;
  const special = src.special === '喜' ? '喜' : '福';
  let font = FONT_IDS.includes(src.font) ? src.font : '';
  let variant = src.variant === 'dan' ? 'dan' : 'shuang';
  if (src.font === 'shuang') {
    variant = 'shuang';
    font = font || 'song';
  } else if (src.font === 'dan') {
    variant = 'dan';
    font = font || 'song';
  }
  if (!font) font = mode === 'special' && special === '喜' ? 'song' : 'kai';
  const placed = [];
  if (Array.isArray(src.placed)) {
    for (const item of src.placed) {
      if (!item || !MOTIF_BY_ID[item.motifId]) continue;
      const x = Number(item.x);
      const y = Number(item.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      if (Math.abs(x) > 140 || Math.abs(y) > 140) continue;
      placed.push({ x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, motifId: item.motifId });
      if (placed.length >= 48) break;
    }
  }
  const strokes = [];
  if (Array.isArray(src.strokes)) {
    for (const item of src.strokes) {
      const raw = Array.isArray(item) ? item : item && Array.isArray(item.pts) ? item.pts : null;
      if (!raw) continue;
      const pts = [];
      for (const q of raw) {
        const px = Array.isArray(q) ? Number(q[0]) : NaN;
        const py = Array.isArray(q) ? Number(q[1]) : NaN;
        if (!Number.isFinite(px) || !Number.isFinite(py)) continue;
        if (Math.abs(px) > 140 || Math.abs(py) > 140) continue;
        pts.push([Math.round(px * 10) / 10, Math.round(py * 10) / 10]);
        if (pts.length >= STROKE_PTS_MAX) break;
      }
      if (!pts.length) continue;
      strokes.push({ w: STROKE_W, pts });
      if (strokes.length >= STROKE_MAX) break;
    }
  }
  const name = typeof src.name === 'string' ? src.name.slice(0, 24) : '';
  const mirrorVals = [0, 2, 4, 6, 8];
  const mirror = mode === 'special' && mirrorVals.includes(Number(src.mirror)) ? Number(src.mirror) : 0;
  return { mode, folds, special, font, variant, placed, strokes, mirror, name };
}

function strokePathD(pts) {
  if (!Array.isArray(pts) || !pts.length) return '';
  let d = `M${fmt(pts[0][0])},${fmt(pts[0][1])}`;
  for (let i = 1; i < pts.length; i++) d += `L${fmt(pts[i][0])},${fmt(pts[i][1])}`;
  if (pts.length === 1) d += `L${fmt(pts[0][0])},${fmt(pts[0][1])}`;
  return d;
}
function strokeTags(strokes) {
  let out = '';
  for (const st of strokes || []) {
    const d = strokePathD(st && st.pts);
    if (!d) continue;
    out += `<path d="${d}" fill="none" stroke="#000" stroke-width="${fmt(st.w || STROKE_W)}" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
  return out;
}

function specialChar(meta) {
  if (meta.special === '福') return '福';
  return meta.variant === 'dan' ? '喜' : '囍';
}

function specialFontSize(meta) {
  const ch = specialChar(meta);
  if (ch === '囍') return 100;
  if (ch === '喜') return 104;
  return 108;
}

function defaultName(rawMeta) {
  const m = normalizeMeta(rawMeta);
  if (m.mode === 'fold') return `${CN_NUM[m.folds] || m.folds}折团花`;
  if (m.special === '福') return '福字窗花';
  return m.variant === 'shuang' ? '双喜窗花' : '喜字窗花';
}

/** 短摘要（面板/详情用）：如「四折 · 3 处镂空」或「福字 · 楷体 · 2 个花样」 */
export function describeMetaShort(rawMeta) {
  const m = normalizeMeta(rawMeta);
  if (m.mode === 'fold') {
    const base = `${CN_NUM[m.folds] || m.folds}折 · ${m.placed.length} 处镂空`;
    return m.strokes.length ? `${base} · ${m.strokes.length} 道自由剪` : base;
  }
  const font = FONT_BY_ID[m.font] ? FONT_BY_ID[m.font].name : '楷体';
  const base = m.special === '福' ? '福字' : m.variant === 'shuang' ? '双喜' : '单喜';
  const parts = [base, font];
  if (m.placed.length) parts.push(`${m.placed.length} 个花样`);
  return parts.join(' · ');
}

/** 预览弹层里的完整说明 */
function describeMetaFull(rawMeta) {
  return describeMetaShort(rawMeta);
}

/* ------------------------------ SVG 生成 ------------------------------ */
let svgSeq = 0;

/**
 * 生成成品 SVG 字符串：
 * - 圆形红纸 r=100，fill=#c0392b；所有镂空通过 <mask> 真正透明（黑=挖空，白=保留）
 * - 折剪：折数 n 个旋转副本（k*360/n）
 * - 福/喜：外圈留红边，85–90 处开一圈透明细环，字样（福 / 喜 / 囍）镂空；可叠加纹样
 * 注意：输出为严格 XML（可作 data URL / 独立 .svg 打开），全部属性用双引号，文本已转义。
 */
function mirrorTransforms(n) {
  if (!n) return [''];
  const out = [];
  for (let k = 0; k < n; k++) out.push(`rotate(${fmt((k * 360) / n)})${k % 2 ? ' scale(-1,1)' : ''}`);
  return out;
}

function mirrorWrap(markup, n) {
  if (!n || !markup) return markup;
  let out = '';
  for (let k = 0; k < n; k++) {
    const deg = (k * 360) / n;
    const flip = k % 2 ? ' scale(-1,1)' : '';
    out += `<g transform="rotate(${fmt(deg)})${flip}">${markup}</g>`;
  }
  return out;
}

export function buildFlowerSvg(rawMeta) {
  const m = normalizeMeta(rawMeta);
  const maskId = 'pbcut-' + ++svgSeq + '-' + Math.random().toString(36).slice(2, 7);
  let cuts = '';

  const strokeMarkup = strokeTags(m.strokes);
  if (m.mode === 'fold') {
    const n = m.folds;
    for (let k = 0; k < n; k++) {
      const deg = (k * 360) / n;
      const tr = deg ? ` transform="rotate(${fmt(deg)})"` : '';
      for (const item of m.placed) {
        const d = motifPath(item.motifId, item.x, item.y, MOTIF_S);
        if (d) cuts += `<path d="${d}"${tr}/>`;
      }
      if (strokeMarkup) cuts += `<g${tr}>${strokeMarkup}</g>`;
    }
  } else {
    for (const item of m.placed) {
      const d = motifPath(item.motifId, item.x, item.y, MOTIF_S);
      if (d) cuts += `<path d="${d}"/>`;
    }
    if (strokeMarkup) cuts += strokeMarkup;
  }

  let maskInner = '';
  if (m.mode === 'special') {
    const font = FONT_BY_ID[m.font] || FONTS[0];
    const ch = specialChar(m);
    const fontSize = specialFontSize(m);
    maskInner += `<path d="${RING_GAP_D}" fill="#000" fill-rule="evenodd"/>`;
    maskInner +=
      `<text x="0" y="1" text-anchor="middle" dominant-baseline="central" ` +
      `font-family="${esc(font.family)}" font-size="${fontSize}" font-weight="${font.weight}" fill="#000">${esc(ch)}</text>`;
    maskInner += `<g fill="#000" fill-rule="evenodd">${mirrorWrap(cuts, m.mirror)}</g>`;
  } else {
    maskInner += `<g fill="#000" fill-rule="evenodd">${cuts}</g>`;
  }

  const name = m.name || defaultName(m);
  const title = esc(name);

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-${VIEW} -${VIEW} ${VIEW * 2} ${VIEW * 2}" width="480" height="480" role="img" aria-label="${title}">` +
    `<title>${title}</title>` +
    `<defs><mask id="${maskId}" maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse" x="-${VIEW}" y="-${VIEW}" width="${VIEW * 2}" height="${VIEW * 2}">` +
    `<rect x="-${VIEW}" y="-${VIEW}" width="${VIEW * 2}" height="${VIEW * 2}" fill="#fff"/>${maskInner}</mask></defs>` +
    `<g mask="url(#${maskId})"><circle cx="0" cy="0" r="${PAPER_R}" fill="${PAPER_RED}"/></g>` +
    `</svg>`
  );
}

/** SVG 字符串 → data URL（encodeURIComponent + 额外转义 ' ( ) ! *，保证可安全放进属性/URL） */
export function svgToDataUrl(svg) {
  const encoded = encodeURIComponent(String(svg == null ? '' : svg)).replace(
    /[!'()*]/g,
    (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase(),
  );
  return 'data:image/svg+xml;charset=utf-8,' + encoded;
}

/** data URL（encodeURIComponent 或 base64）→ SVG 字符串；非 SVG 返回空串 */
export function svgFromDataUrl(image) {
  if (typeof image !== 'string') return '';
  const src = image.trim();
  const m = /^data:image\/svg\+xml(?:;charset=[^;,]+)?(;base64)?,([\s\S]*)$/i.exec(src);
  if (!m) return '';
  try {
    if (m[1]) {
      const bin = atob(m[2]);
      if (typeof TextDecoder !== 'undefined') {
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return new TextDecoder('utf-8').decode(bytes);
      }
      return decodeURIComponent(escape(bin));
    }
    return decodeURIComponent(m[2]);
  } catch (err) {
    return '';
  }
}

/* ------------------------------ Blob 下载 ------------------------------ */
export function downloadSvgFile(svg, name) {
  if (typeof document === 'undefined') return false;
  try {
    const safe = safeFileName(name);
    const blob = new Blob([String(svg)], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `窗花-${safe}.svg`;
    a.rel = 'noopener';
    a.style.display = 'none';
    (document.body || document.documentElement).appendChild(a);
    a.click();
    window.setTimeout(() => {
      try {
        a.remove();
      } catch (err) {
        /* ignore */
      }
      try {
        URL.revokeObjectURL(url);
      } catch (err) {
        /* ignore */
      }
    }, 1600);
    return true;
  } catch (err) {
    console.error('[纸上生花] 导出 SVG 失败：', err);
    return false;
  }
}

/* ------------------------------ 几何与合法性 ------------------------------ */
const HALF_PI = Math.PI / 2;

function wedgeAngle() {
  return Math.PI / 4;
}

/** 当前模式对应的折扇信息（折剪） */
function foldGeometry(n) {
  const half = Math.PI / n;
  const mid = -HALF_PI;
  const a1 = mid - half;
  const a2 = mid + half;
  const x1 = PAPER_R * Math.cos(a1);
  const y1 = PAPER_R * Math.sin(a1);
  const x2 = PAPER_R * Math.cos(a2);
  const y2 = PAPER_R * Math.sin(a2);
  const large = 2 * half > Math.PI ? 1 : 0;
  const path = `M0,0 L${fmt(x1)},${fmt(y1)} A${PAPER_R},${PAPER_R} 0 ${large} 1 ${fmt(x2)},${fmt(y2)} Z`;
  return { half, mid, path };
}

/**
 * 某个坐标能否放置镂空。
 * 折剪：点在当前折扇内、离外缘留 12 单位红边、尽量不压在折痕线上（靠近扇尖 r<=12 时允许，用来剪中心花心）。
 * 福/喜：只在内圈（r<=78）放置，保证 85–90 的透明细环与 90–100 的外圈红边不被破坏。
 */
function pointValid(mode, folds, x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  const r = Math.hypot(x, y);
  if (mode === 'fold') {
    const half = Math.PI / folds;
    const mid = -HALF_PI;
    let diff = Math.atan2(y, x) - mid;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const ad = Math.abs(diff);
    if (ad > half) return false;
    if (r > 88) return false;
    if (r <= 12) return true;
    return r * Math.sin(half - ad) >= 4;
  }
  return r <= 78;
}

/* ------------------------------ 图标（模块级） ------------------------------ */
function plainIcon(name, size = 16, cls = '') {
  // 兜底：无 ctx.icon 时给一个极简占位（保持布局不塌）
  const a = `width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"${cls ? ` class="${cls}"` : ''}`;
  if (name === 'close') return `<svg ${a}><path d="M6 6l12 12M18 6 6 18"/></svg>`;
  if (name === 'back' || name === 'arrowLeft') return `<svg ${a}><path d="M19 12H5"/><path d="m11 18-6-6 6-6"/></svg>`;
  if (name === 'check') return `<svg ${a}><path d="m5 12 5 5L20 7"/></svg>`;
  return '';
}

/* ==========================================================================
   createCutter(ctx, options)
   options = { mode:'loop'|'free', maxCount, madeCount, onSaved, onCountChange, onCancel?, editing? }
   返回 { mount(el), unmount(), refresh(), newPaper(), isEditing(), getState() }
   ========================================================================== */
export function createCutter(ctx, options) {
  const opts = options && typeof options === 'object' ? options : {};
  const mode = opts.mode === 'loop' ? 'loop' : 'free';
  const ctxObj = ctx || {};
  const icon = makeIcon(ctxObj);
  const sfx = makeSfx(ctxObj);
  const toast = makeToast(ctxObj);
  const instUid = 'c' + Math.random().toString(36).slice(2, 8);

  function maxCount() {
    if (mode !== 'loop') return Infinity;
    const n = Math.floor(Number(opts.maxCount));
    return Number.isFinite(n) && n > 0 ? n : 3;
  }

  /* ---- 挂载期状态 ---- */
  let mounted = false;
  let container = null;
  let root = null;
  let els = {};
  let layoutEl = null;
  let limitEl = null;
  let offState = null;
  let internalSaved = new Set();

  const state = {
    mode: 'fold',
    folds: 4,
    special: '福',
    font: 'kai',
    variant: 'shuang',
    motifId: 'circle',
    mirror: 0,
    placed: [],
    tool: 'stamp', // 'stamp' 纹样印章 / 'free' 自由剪刀（仅 opts.freeScissors）
    strokes: [], // [{ w, pts: [[x,y],...] }] 自由剪刀线
    draft: null, // 正在画的线 { pts }
    history: [],
    hover: null,
    kbCursor: null,
    kbMode: false,
    hint: null,
    editing: null, // { id, context }
    editingName: '',
    prefillName: '',
    preview: null, // { meta, name, svg, dataUrl }
    previewEl: null,
    previewPrevFocus: null,
    pending: null,
    unfolding: false,
    unfoldTimer: null,
    lastCount: 0,
    saving: false,
  };

  /* ------------------------------ 状态读取 ------------------------------ */
  function liveMadeIds() {
    const mf = ctxObj.state && ctxObj.state.mainLoop && ctxObj.state.mainLoop.madeFlowers;
    return Array.isArray(mf) ? mf : null;
  }

  function currentCount() {
    if (mode !== 'loop') return 0;
    const live = liveMadeIds();
    const opt = Number.isFinite(Number(opts.madeCount)) ? Math.max(0, Math.floor(Number(opts.madeCount))) : 0;
    const ids = new Set();
    if (live) {
      for (const id of live) if (typeof id === 'string' && id) ids.add(id);
    } else {
      for (let i = 0; i < opt; i++) ids.add('__opt_' + i);
    }
    for (const id of internalSaved) ids.add(id);
    return ids.size;
  }

  function limitReached() {
    return mode === 'loop' && !state.editing && currentCount() >= maxCount();
  }

  function hasCuts() {
    return state.placed.length > 0 || state.strokes.length > 0;
  }
  function freeEnabled() {
    return opts.freeScissors === true;
  }
  function toolFree() {
    return freeEnabled() && state.tool === 'free';
  }
  function canFinish() {
    if (state.unfolding || state.preview) return false;
    if (limitReached()) return false;
    if (state.mode === 'fold' && !hasCuts()) return false;
    return true;
  }

  function placedLimit() {
    if (state.mode === 'fold') return clamp(Math.floor(64 / state.folds), 6, 20);
    return 20;
  }

  function lookupFlower(id) {
    if (!id) return null;
    try {
      if (typeof ctxObj.getOwnedFlower === 'function') {
        const f = ctxObj.getOwnedFlower(id);
        if (f) return f;
      }
    } catch (err) {
      /* ignore */
    }
    try {
      const list = ctxObj.state && Array.isArray(ctxObj.state.ownedFlowers) ? ctxObj.state.ownedFlowers : [];
      return list.find((f) => f && f.id === id) || null;
    } catch (err) {
      return null;
    }
  }

  function clearPendingRedo(flowerId) {
    try {
      if (typeof ctxObj.update === 'function') {
        ctxObj.update((s) => {
          if (s && s.pendingRedo && (!flowerId || s.pendingRedo.flowerId === flowerId)) s.pendingRedo = null;
        });
        return;
      }
    } catch (err) {
      console.error('[纸上生花] 清除 pendingRedo 失败：', err);
    }
    try {
      if (ctxObj.state && ctxObj.state.pendingRedo && (!flowerId || ctxObj.state.pendingRedo.flowerId === flowerId)) {
        ctxObj.state.pendingRedo = null;
      }
    } catch (err) {
      /* ignore */
    }
  }

  function dispatchFlowersChanged(detail) {
    try {
      if (typeof window !== 'undefined' && typeof window.CustomEvent === 'function') {
        window.dispatchEvent(new CustomEvent('pb:flowers-changed', { detail: detail || {} }));
      }
    } catch (err) {
      /* ignore */
    }
  }

  /* ------------------------------ 当前设计 ------------------------------ */
  function currentMeta() {
    const placed = state.placed.map((p) => ({ x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100, motifId: p.motifId }));
    const strokes = state.strokes.map((st) => ({ w: st.w || STROKE_W, pts: st.pts.map((q) => [Math.round(q[0] * 10) / 10, Math.round(q[1] * 10) / 10]) }));
    if (state.mode === 'fold') {
      const meta = { mode: 'fold', folds: state.folds, placed, name: '' };
      if (strokes.length) meta.strokes = strokes;
      return meta;
    }
    const meta = { mode: 'special', special: state.special, font: state.font, placed, name: '' };
    if (state.mirror) meta.mirror = state.mirror;
    if (strokes.length) meta.strokes = strokes;
    if (state.special === '喜') meta.variant = state.variant;
    return meta;
  }

  function currentTitle() {
    if (state.mode === 'fold') return `${CN_NUM[state.folds] || state.folds}折团花`;
    if (state.special === '福') return '福字窗花';
    return state.variant === 'shuang' ? '双喜窗花' : '喜字窗花';
  }

  function currentSub() {
    if (state.mode === 'fold') return `展开后为 ${state.folds} 个旋转副本`;
    const font = FONT_BY_ID[state.font] ? FONT_BY_ID[state.font].name : '楷体';
    let s = `圆纸镂空 · ${font}`;
    if (state.special === '喜') s += state.variant === 'shuang' ? ' · 囍' : ' · 喜';
    return s;
  }

  function defaultHint() {
    if (limitReached()) return `本轮已保存 ${maxCount()} 张`;
    const sc = freeEnabled() && state.tool === 'free';
    const n = state.placed.length + state.strokes.length;
    if (sc) return n ? `已剪 ${n} 处` : '按住拖动下剪';
    if (state.mode === 'fold') {
      if (!n) return '在红纸上点击下剪';
      return `已剪 ${n} 处`;
    }
    if (!n) return '在红圈内点击下剪';
    return `已剪 ${n} 处`;
  }

  function previewFallbackName() {
    const meta = state.preview ? state.preview.meta : currentMeta();
    if (state.editing && state.editingName) return state.editingName;
    if (state.prefillName) return state.prefillName;
    return defaultName(meta);
  }

  function readPreviewName() {
    const input = state.previewEl ? state.previewEl.querySelector('.cut-preview__input') : null;
    const typed = cleanName(input ? input.value : '');
    return typed || previewFallbackName();
  }

  function resetCuts() {
    state.placed = [];
    state.strokes = [];
    state.draft = null;
    state.history = [];
    state.hover = null;
    state.kbCursor = null;
    state.kbMode = false;
    state.hint = null;
  }

  /* ------------------------------ 读 pendingRedo / editing ------------------------------ */
  function readRedo() {
    const wanted = mode === 'loop' ? 'loop' : 'free';
    const pr = ctxObj.state && ctxObj.state.pendingRedo;
    if (pr && typeof pr.flowerId === 'string' && pr.flowerId) {
      const pctx = pr.context === 'loop' ? 'loop' : 'free';
      if (pctx !== wanted) return null;
      const flower = lookupFlower(pr.flowerId);
      if (!flower || flower.source !== 'made' || !flower.meta || typeof flower.meta !== 'object') {
        // 失效的 pendingRedo（原窗花已被删除或不是自制）：清掉，回到新纸
        clearPendingRedo(pr.flowerId);
        return null;
      }
      return { flower, context: pctx };
    }
    // options.editing 兼容：字符串 id / { flowerId|id, context? } / { flower } / 直接 meta 预填
    const ed = opts.editing;
    if (ed) {
      if (typeof ed === 'string') {
        const flower = lookupFlower(ed);
        if (flower && flower.source === 'made' && flower.meta) return { flower, context: wanted };
        return null;
      }
      if (typeof ed === 'object') {
        let fctx = wanted;
        if (ed.context) fctx = ed.context === 'loop' ? 'loop' : 'free';
        if (fctx !== wanted) return null;
        const inline = ed.flower && typeof ed.flower === 'object' ? ed.flower : null;
        if (inline && inline.meta && typeof inline.meta === 'object') return { flower: inline, context: fctx };
        const fid = ed.flowerId || ed.id || null;
        if (fid) {
          const flower = lookupFlower(fid);
          if (flower && flower.source === 'made' && flower.meta) return { flower, context: fctx };
          return null;
        }
        if (ed.meta || ed.mode) {
          return { flower: { id: null, source: 'made', name: ed.name || '', meta: ed.meta || ed }, context: fctx };
        }
      }
    }
    return null;
  }

  function applyRedo(redo) {
    const flower = redo.flower || {};
    const rawMeta = flower.meta && typeof flower.meta === 'object' ? flower.meta : {};
    const meta = normalizeMeta(rawMeta);
    state.mode = meta.mode;
    state.folds = meta.folds;
    state.special = meta.special;
    state.font = meta.font;
    state.variant = meta.variant;
    state.placed = meta.placed.map((p) => ({ x: p.x, y: p.y, motifId: p.motifId }));
    state.mirror = meta.mirror || 0;
    state.strokes = (meta.strokes || []).map((st) => ({ w: st.w || STROKE_W, pts: st.pts.map((q) => [q[0], q[1]]) }));
    state.draft = null;
    state.tool = 'stamp';
    state.history = [];
    state.hover = null;
    state.kbCursor = null;
    state.kbMode = false;
    state.hint = null;
    state.editingName = cleanName(flower.name || meta.name || '') || defaultName(meta);
    state.prefillName = state.editingName;
    if (flower.id) {
      state.editing = { id: flower.id, context: redo.context === 'loop' ? 'loop' : 'free' };
    } else {
      state.editing = null;
    }
  }

  /* ------------------------------ 初始加载 ------------------------------ */
  function loadInitial() {
    state.mode = 'fold';
    state.folds = 4;
    state.special = '福';
    state.font = 'kai';
    state.variant = 'shuang';
    state.motifId = 'circle';
    state.mirror = 0;
    state.tool = 'stamp';
    state.placed = [];
    state.strokes = [];
    state.draft = null;
    state.history = [];
    state.hover = null;
    state.kbCursor = null;
    state.kbMode = false;
    state.hint = null;
    state.editing = null;
    state.editingName = '';
    state.prefillName = '';
    state.preview = null;
    state.previewEl = null;
    state.pending = null;
    state.unfolding = false;
    state.saving = false;
    internalSaved = new Set();
    const redo = readRedo();
    if (redo) applyRedo(redo);
    state.lastCount = currentCount();
  }

  /* ------------------------------ DOM 模板 ------------------------------ */
  function template() {
    const foldBtns = FOLD_VALUES.map(
      (n) => `<button type="button" class="cut-chip" data-action="fold" data-fold="${n}" aria-pressed="false">${CN_NUM[n]}折</button>`,
    ).join('');
    const specialBtns = ['福', '喜']
      .map(
        (ch) =>
          `<button type="button" class="cut-chip cut-chip--special" data-action="special" data-special="${ch}" aria-pressed="false">${ch}</button>`,
      )
      .join('');
    const fontBtns = FONTS.map(
      (f) =>
        `<button type="button" class="cut-chip cut-chip--sm" data-action="font" data-font="${f.id}" aria-pressed="false">${esc(f.name)}</button>`,
    ).join('');
    const variantBtns =
      `<button type="button" class="cut-chip cut-chip--sm" data-action="variant" data-variant="shuang" aria-pressed="false">双喜（囍）</button>` +
      `<button type="button" class="cut-chip cut-chip--sm" data-action="variant" data-variant="dan" aria-pressed="false">单喜（喜）</button>`;
    const motifBtns = MOTIFS.map(
      (m) =>
        `<button type="button" class="cut-motif" data-action="motif" data-motif="${m.id}" aria-pressed="false" aria-label="花样：${esc(m.name)}">` +
        `<svg class="cut-motif__icon" viewBox="-16 -16 32 32" aria-hidden="true" focusable="false"><path d="${motifPath(m.id, 0, 0, 12)}" fill="currentColor" fill-rule="evenodd"/></svg>` +
        `<span class="cut-motif__name">${esc(m.name)}</span></button>`,
    ).join('');

    const toolRow = freeEnabled()
      ? `<div class="cut-group cut-group--tool"><span class="cut-group__label">工具</span>` +
        `<div class="cut-chips" role="group" aria-label="裁剪工具">` +
        `<button type="button" class="cut-chip cut-chip--tool" data-action="tool" data-tool="stamp" aria-pressed="false">纹样</button>` +
        `<button type="button" class="cut-chip cut-chip--tool" data-action="tool" data-tool="free" aria-pressed="false">自由剪刀</button>` +
        `</div></div>`
      : '';
    return (
      `<div class="cut-redo-banner" hidden>` +
      `${icon('edit', 16) || plainIcon('edit', 16)}` +
      `<span class="cut-redo-banner__text">正在重新制作「<strong class="cut-redo-banner__name"></strong>」</span>` +
      `<button type="button" class="cut-redo-cancel" data-action="redo-cancel">取消重做</button>` +
      `</div>` +
      `<div class="cut-layout">` +
      `<aside class="cut-controls" aria-label="裁剪设置">` +
      (toolRow ? toolRow + `<div class="cut-modes">` : `<div class="cut-modes">`) +
      `<div class="cut-group"><span class="cut-group__label" id="cut-fold-label-${instUid}">折法</span>` +
      `<div class="cut-chips" role="group" aria-labelledby="cut-fold-label-${instUid}">${foldBtns}</div></div>` +
      `<div class="cut-group"><span class="cut-group__label" id="cut-special-label-${instUid}">字样</span>` +
      `<div class="cut-chips" role="group" aria-labelledby="cut-special-label-${instUid}">${specialBtns}</div></div>` +
      `</div>` +
      `<div class="cut-special-opts" hidden>` +
      `<div class="cut-group"><span class="cut-group__label">字体</span>` +
      `<div class="cut-chips cut-chips--sm" role="group" aria-label="字体">${fontBtns}</div></div>` +
      `<div class="cut-group cut-variant-row" hidden><span class="cut-group__label">喜字</span>` +
      `<div class="cut-chips cut-chips--sm" role="group" aria-label="喜字">${variantBtns}</div></div>` +
      `</div>` +
      `<section class="cut-sec" aria-labelledby="cut-sec-motif-${instUid}">` +
      `<h3 class="cut-sec__title" id="cut-sec-motif-${instUid}">花样</h3>` +
      `<div class="cut-motifs" role="group" aria-label="花样">${motifBtns}</div>` +
      `</section>` +
      `</aside>` +
      `<section class="cut-stage" aria-label="纸面">` +
      `<div class="cut-stage__head">` +
      `<div class="cut-stage__titlewrap">` +
      `<span class="cut-stage__name pb-serif" data-cut-title>四折团花</span>` +
      `</div>` +
      `<div class="cut-stage__tools">` +
      `<span class="cut-stage__badge" data-cut-badge>不限数量</span>` +
      `<div class="cut-mirror" data-cut-mirror role="group" aria-label="镜像" hidden>` +
      `<span class="cut-mirror__label">镜像</span>` +
      [0, 2, 4, 6, 8].map((n) => `<button type="button" class="cut-mirror__btn" data-action="mirror" data-mirror="${n}" aria-pressed="false">${n ? n + '倍' : '无'}</button>`).join('') +
      `</div>` +
      `</div>` +
      `</div>` +
      `<div class="cut-paper">` +
      `<svg class="cut-paper__svg" viewBox="-${VIEW} -${VIEW} ${VIEW * 2} ${VIEW * 2}" preserveAspectRatio="xMidYMid meet" tabindex="0" role="application" aria-label="红纸：点击可剪出花样；方向键移动位置，回车放置" aria-describedby="cut-hint-${instUid}"></svg>` +
      `<div class="cut-paper__empty" data-cut-empty aria-hidden="true">在红纸上点击</div>` +
      `</div>` +
      `<div class="cut-stage__foot">` +
      `<p class="cut-status" id="cut-hint-${instUid}" role="status" aria-live="polite">—</p>` +
      `<div class="cut-stage__actions">` +
      `<div class="cut-tools">` +
        `<button type="button" class="cut-tool" data-action="undo" disabled>${icon('back', 15) || plainIcon('back', 15)}<span>撤销</span></button>` +
        `<button type="button" class="cut-tool" data-action="clear" disabled>${icon('trash', 15) || plainIcon('trash', 15)}<span>清空</span></button>` +
        `</div>` +
        `<button type="button" class="pb-btn pb-btn--primary cut-done" data-action="done">${icon('scissors', 18) || plainIcon('scissors', 18)}<span>完成裁剪，预览窗花</span></button>` +
        `</div>` +
        `</div>` +
        `</section>` +
        `</div>` +
        `<div class="cut-limit" hidden>` +
        `<div class="cut-limit__card" role="status">` +
        `<div class="cut-limit__medal" aria-hidden="true">${icon('check', 26) || plainIcon('check', 26)}</div>` +
        `<h3 class="cut-limit__title pb-serif" data-cut-limit-title>本轮已保存 3 张</h3>` +
        `<p class="cut-limit__text">已达本轮上限，可在「我的窗花」查看</p>` +
        `<p class="cut-limit__sub" data-cut-limit-sub>删除一张后可继续裁剪</p>` +
      `<div class="cut-limit__actions">` +
      `<button type="button" class="pb-btn pb-btn--primary cut-mine-btn" data-action="view-mine">${icon('sparkle', 16) || plainIcon('sparkle', 16)}<span>查看我的窗花</span></button>` +
      `</div>` +
      `</div>` +
      `</div>`
    );
  }

  /* ------------------------------ 纸面渲染 ------------------------------ */
  function renderHover() {
    const g = els.hover;
    if (!g) return;
    if (toolFree()) {
      g.innerHTML = '';
      return;
    }
    let target = null;
    if (state.kbMode && state.kbCursor && pointValid(state.mode, state.folds, state.kbCursor.x, state.kbCursor.y)) {
      target = state.kbCursor;
    } else if (state.hover && state.hover.valid) {
      target = state.hover;
    }
    const mirrorN = state.mode === 'special' ? state.mirror || 0 : 0;
    if (!target || state.preview || state.unfolding || limitReached()) {
      // 福 / 喜 镜像：未落点时也先给一个虚影预览（像折数预览一样），选了镜像就能看到排布
      if (!target && !state.preview && !state.unfolding && !limitReached() && mirrorN > 0) {
        const demo = motifPath(state.motifId, 0, -44, MOTIF_S);
        if (demo) {
          let ghost = '';
          for (const tr of mirrorTransforms(mirrorN)) {
            ghost += `<g class="cut-hover__preview is-ghost" transform="${tr}"><path class="cut-hover__shape" d="${demo}" fill-rule="evenodd"/></g>`;
          }
          g.innerHTML = ghost;
          return;
        }
      }
      g.innerHTML = '';
      return;
    }
    const d = motifPath(state.motifId, target.x, target.y, MOTIF_S);
    if (!d) {
      g.innerHTML = '';
      return;
    }
    if (state.mode === 'fold') {
      const n = state.folds;
      let html = '';
      for (let k = 1; k < n; k++) {
        html += `<g class="cut-hover__preview is-ghost" transform="rotate(${fmt((k * 360) / n)})"><path class="cut-hover__shape" d="${d}" fill-rule="evenodd"/></g>`;
      }
      html += `<g class="cut-hover__preview is-active"><path class="cut-hover__shape" d="${d}" fill-rule="evenodd"/></g>`;
      g.innerHTML = html;
    } else if (mirrorN > 0) {
      let html = '';
      mirrorTransforms(mirrorN).forEach((tr, i) => {
        html += `<g class="cut-hover__preview ${i === 0 ? 'is-active' : 'is-ghost'}" transform="${tr}"><path class="cut-hover__shape" d="${d}" fill-rule="evenodd"/></g>`;
      });
      g.innerHTML = html;
    } else {
      g.innerHTML = `<g class="cut-hover__preview is-active"><path class="cut-hover__shape" d="${d}" fill-rule="evenodd"/></g>`;
    }
  }

  function renderPaper() {
    const svg = els.svg;
    if (!svg) return;
    if (!svg.getAttribute('viewBox')) {
      svg.setAttribute('viewBox', `-${VIEW} -${VIEW} ${VIEW * 2} ${VIEW * 2}`);
      svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    }
    const maskId = 'cut-edit-mask-' + instUid;
    let maskInner = '';
    let redShape = '';
    let ghost = '';
    let guides = '';
    let cuts = '';

    if (state.mode === 'fold') {
      const geo = foldGeometry(state.folds);
      const n = state.folds;
      let lines = '';
      for (let k = 0; k < n; k++) {
        const a = geo.mid - geo.half + k * ((Math.PI * 2) / n);
        lines += `<line class="cut-ghost-line" x1="0" y1="0" x2="${fmt(PAPER_R * Math.cos(a))}" y2="${fmt(PAPER_R * Math.sin(a))}"/>`;
      }
      ghost = `<circle class="cut-ghost-ring" cx="0" cy="0" r="${PAPER_R}"/>${lines}`;
      for (const item of state.placed) {
        const d = motifPath(item.motifId, item.x, item.y, MOTIF_S);
        if (d) cuts += `<path d="${d}"/>`;
      }
      cuts += strokeTags(state.strokes);
      maskInner = `<rect x="-${VIEW}" y="-${VIEW}" width="${VIEW * 2}" height="${VIEW * 2}" fill="#fff"/><g fill="#000" fill-rule="evenodd">${cuts}</g>`;
      redShape = `<path class="cut-red-wedge" d="${geo.path}" fill="${PAPER_RED}"/>`;
      guides = `<circle class="cut-pin" cx="0" cy="0" r="3.2"/>`;
    } else {
      const font = FONT_BY_ID[state.font] || FONTS[0];
      const ch = specialChar(state);
      const fs = specialFontSize(state);
      for (const item of state.placed) {
        const d = motifPath(item.motifId, item.x, item.y, MOTIF_S);
        if (d) cuts += `<path d="${d}"/>`;
      }
      cuts += strokeTags(state.strokes);
      maskInner =
        `<rect x="-${VIEW}" y="-${VIEW}" width="${VIEW * 2}" height="${VIEW * 2}" fill="#fff"/>` +
        `<path d="${RING_GAP_D}" fill="#000" fill-rule="evenodd"/>` +
        `<text x="0" y="1" text-anchor="middle" dominant-baseline="central" font-family="${esc(font.family)}" font-size="${fs}" font-weight="${font.weight}" fill="#000">${esc(ch)}</text>` +
        `<g fill="#000" fill-rule="evenodd">${mirrorWrap(cuts, state.mirror || 0)}</g>`;
      redShape = `<circle cx="0" cy="0" r="${PAPER_R}" fill="${PAPER_RED}"/>`;
      guides = '';
    }

    svg.innerHTML =
      `<defs><mask id="${maskId}" maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse" x="-${VIEW}" y="-${VIEW}" width="${VIEW * 2}" height="${VIEW * 2}">${maskInner}</mask></defs>` +
      `<rect class="cut-hit" x="-${VIEW}" y="-${VIEW}" width="${VIEW * 2}" height="${VIEW * 2}" fill="#fff" fill-opacity="0"/>` +
      `<g class="cut-ghost" aria-hidden="true">${ghost}</g>` +
      `<g class="cut-red" mask="url(#${maskId})">${redShape}</g>` +
      `<g class="cut-guides" aria-hidden="true">${guides}</g>` +
      `<g class="cut-hover" aria-hidden="true"></g>` +
      `<g class="cut-draft" aria-hidden="true"></g>`;
    els.hover = svg.querySelector('.cut-hover');
    els.draft = svg.querySelector('.cut-draft');
    renderHover();
    renderDraft();
  }

  function renderDraft() {
    const g = els.draft;
    if (!g) return;
    const d = state.draft ? strokePathD(state.draft.pts) : '';
    g.innerHTML = d ? `<path d="${d}" fill="none" stroke="rgba(255,246,232,.92)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="4 3"/>` : '';
  }

  /* ------------------------------ 整屏同步 ------------------------------ */
  function setHint(text, tone = 'info') {
    state.hint = text ? { text, tone, kb: false } : null;
    renderHint();
  }

  function renderHint() {
    if (!els.status) return;
    const text = state.hint ? state.hint.text : defaultHint();
    const tone = state.hint ? state.hint.tone : 'info';
    if (els.status.textContent !== text) els.status.textContent = text;
    els.status.classList.toggle('is-error', tone === 'error');
    els.status.classList.toggle('is-warn', tone === 'warn');
  }

  function renderAll() {
    if (!mounted || !root) return;
    const count = currentCount();
    const limit = limitReached();
    const busy = state.unfolding;

    root.dataset.cutMode = mode;
    root.dataset.cutEdit = state.editing ? '1' : '0';
    root.dataset.cutTool = state.tool;
    root.dataset.cutMirror = String(state.mode === 'special' ? state.mirror || 0 : 0);
    root.dataset.cutPlaced = String(state.placed.length);
    root.dataset.cutStrokes = String(state.strokes.length);
    root.classList.toggle('is-tool-free', toolFree());
    root.dataset.cutCount = String(count);
    root.dataset.cutLimit = limit ? '1' : '0';
    root.setAttribute('aria-busy', busy ? 'true' : 'false');

    // 折数 / 字样 / 字体 / 喜字样式 / 纹样
    root.querySelectorAll('[data-action="fold"]').forEach((b) => {
      const on = state.mode === 'fold' && Number(b.dataset.fold) === state.folds;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    root.querySelectorAll('[data-action="special"]').forEach((b) => {
      const on = state.mode === 'special' && b.dataset.special === state.special;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    root.querySelectorAll('[data-action="font"]').forEach((b) => {
      const on = state.mode === 'special' && b.dataset.font === state.font;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    root.querySelectorAll('[data-action="variant"]').forEach((b) => {
      const on = state.mode === 'special' && state.special === '喜' && b.dataset.variant === state.variant;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    const freeTool = toolFree();
    const motifSec = root.querySelector('.cut-sec');
    if (motifSec) motifSec.classList.toggle('is-disabled', freeTool);
    root.querySelectorAll('[data-action="motif"]').forEach((b) => {
      const on = b.dataset.motif === state.motifId;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.disabled = freeTool;
      b.setAttribute('aria-disabled', freeTool ? 'true' : 'false');
    });
    root.querySelectorAll('[data-action="tool"]').forEach((b) => {
      const on = (b.dataset.tool === 'free' ? 'free' : 'stamp') === state.tool;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });

    const mirrorBox = root.querySelector('[data-cut-mirror]');
    if (mirrorBox) {
      mirrorBox.hidden = state.mode !== 'special';
      mirrorBox.querySelectorAll('[data-action="mirror"]').forEach((b) => {
        const on = Number(b.dataset.mirror) === (state.mirror || 0);
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }
    const specialOpts = root.querySelector('.cut-special-opts');
    if (specialOpts) specialOpts.hidden = state.mode !== 'special';
    const variantRow = root.querySelector('.cut-variant-row');
    if (variantRow) variantRow.hidden = !(state.mode === 'special' && state.special === '喜');

    // 重做横幅
    if (els.redoBanner) {
      els.redoBanner.hidden = !state.editing;
      if (els.redoName) els.redoName.textContent = state.editing ? state.editingName || '这张窗花' : '';
    }

    // 舞台标题
    if (els.title) els.title.textContent = currentTitle();
    if (els.sub) els.sub.textContent = currentSub();
    if (els.badge) {
      if (mode === 'loop') {
        els.badge.innerHTML = `本轮 <b>${count}</b>/${maxCount()}`;
        els.badge.classList.add('is-loop');
      } else {
        els.badge.textContent = '不限数量';
        els.badge.classList.remove('is-loop');
      }
    }

    // 计数 / 工具按钮
    if (els.undo) els.undo.disabled = state.history.length === 0 || busy || limit;
    if (els.clear) els.clear.disabled = !hasCuts() || busy || limit;
    if (els.done) {
      const can = canFinish();
      els.done.disabled = !can;
      els.done.title = can
        ? ''
        : limit
          ? `本轮已保存 ${maxCount()} 张`
          : state.unfolding || state.preview
            ? '正在展开…'
            : '请先在红纸上剪出';
    }

    // 上限遮罩
    if (limitEl) {
      limitEl.hidden = !limit;
      if (limit) {
        if (els.limitTitle) els.limitTitle.textContent = `本轮已保存 ${maxCount()} 张`;
      }
    }
    if (layoutEl) {
      const inert = limit || busy;
      if ('inert' in layoutEl) layoutEl.inert = inert;
      layoutEl.setAttribute('aria-hidden', inert ? 'true' : 'false');
    }

    // 空纸提示
    if (els.empty) {
      const show = !hasCuts() && !limit && !busy && !state.preview;
      els.empty.hidden = !show;
      els.empty.textContent = toolFree() ? '按住拖动下剪' : state.mode === 'fold' ? '在红纸上点击' : '在红圈内点击';
    }

    // 纸面
    renderPaper();
    renderHint();
  }

  /* ------------------------------ 交互动作 ------------------------------ */
  function setFold(n) {
    n = Number(n);
    if (!FOLD_VALUES.includes(n)) return;
    if (state.mode === 'fold' && state.folds === n) return;
    state.mode = 'fold';
    state.folds = n;
    state.mirror = 0;
    resetCuts();
    renderAll();
    sfx('click');
  }

  function setSpecial(ch) {
    if (ch !== '福' && ch !== '喜') return;
    if (state.mode === 'special' && state.special === ch) return;
    const wasFold = state.mode === 'fold';
    state.mode = 'special';
    state.special = ch;
    state.mirror = 0;
    if (wasFold) resetCuts();
    else {
      state.hover = null;
      state.kbCursor = null;
      state.kbMode = false;
      state.hint = null;
    }
    renderAll();
    sfx('click');
  }

  function setFont(id) {
    if (!FONT_IDS.includes(id) || state.font === id) return;
    state.font = id;
    state.hint = null;
    renderAll();
    sfx('click');
  }

  function setVariant(v) {
    if (v !== 'shuang' && v !== 'dan') return;
    if (state.variant === v) return;
    state.variant = v;
    state.hint = null;
    renderAll();
    sfx('click');
  }

  function setMotif(id) {
    if (toolFree()) return;
    if (!MOTIF_BY_ID[id] || state.motifId === id) return;
    state.motifId = id;
    state.hint = null;
    renderAll();
    sfx('click');
  }

  function setMirror(n) {
    if (state.mode !== 'special') return;
    const v = [0, 2, 4, 6, 8].includes(Number(n)) ? Number(n) : 0;
    if (state.mirror === v) return;
    state.mirror = v;
    state.hint = null;
    renderAll();
    sfx('click');
  }

  function pushHistory() {
    state.history.push({
      placed: state.placed.map((p) => ({ ...p })),
      strokes: state.strokes.map((st) => ({ w: st.w || STROKE_W, pts: st.pts.map((q) => [q[0], q[1]]) })),
    });
    if (state.history.length > 60) state.history.shift();
  }

  function setTool(t) {
    if (!freeEnabled()) return;
    const next = t === 'free' ? 'free' : 'stamp';
    if (state.tool === next) return;
    state.tool = next;
    state.hover = null;
    state.kbMode = false;
    state.draft = null;
    state.hint = null;
    renderAll();
    sfx('click');
  }

  function startDraft(pt) {
    if (!pt || !pointValid(state.mode, state.folds, pt.x, pt.y)) return false;
    state.draft = { pts: [[Math.round(pt.x * 10) / 10, Math.round(pt.y * 10) / 10]] };
    state.hint = null;
    state.kbMode = false;
    renderDraft();
    renderHint();
    return true;
  }
  function extendDraft(pt) {
    if (!state.draft || !pt) return;
    if (!pointValid(state.mode, state.folds, pt.x, pt.y)) return;
    const pts = state.draft.pts;
    const last = pts[pts.length - 1];
    if (Math.hypot(pt.x - last[0], pt.y - last[1]) < STROKE_MIN_STEP) return;
    if (pts.length >= STROKE_PTS_MAX) return;
    pts.push([Math.round(pt.x * 10) / 10, Math.round(pt.y * 10) / 10]);
    renderDraft();
  }
  function endDraft(commit) {
    const d = state.draft;
    state.draft = null;
    if (d && commit && d.pts.length) {
      if (state.strokes.length >= STROKE_MAX) {
        setHint(`最多可剪 ${STROKE_MAX} 道自由线`, 'warn');
        sfx('error');
        renderDraft();
        return;
      }
      pushHistory();
      state.strokes.push({ w: STROKE_W, pts: d.pts });
      state.hint = null;
      renderAll();
      sfx('cut');
      return;
    }
    renderDraft();
    renderHint();
  }

  function placeAt(x, y) {
    if (!mounted || state.unfolding || state.preview) return;
    if (toolFree()) return;
    if (limitReached()) {
      setHint('已达本轮上限，可在「我的窗花」查看', 'warn');
      sfx('error');
      return;
    }
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (!pointValid(state.mode, state.folds, x, y)) {
      setHint(
        state.mode === 'fold' ? '请在红纸范围内点击，避开边缘与折痕' : '请在红圈内点击',
        'error',
      );
      sfx('error');
      return;
    }
    const cap = placedLimit();
    if (state.placed.length >= cap) {
      setHint(`最多可剪 ${cap} 处，请先预览`, 'warn');
      sfx('error');
      return;
    }
    pushHistory();
    state.placed.push({
      x: Math.round(x * 100) / 100,
      y: Math.round(y * 100) / 100,
      motifId: state.motifId,
    });
    const eggMotifs = ['drop', 'star', 'cloud', 'ingot', 'heart', 'gourd'];
    if (eggMotifs.includes(state.motifId)) {
      if (!Array.isArray(state.usedNewMotifs)) state.usedNewMotifs = [];
      if (!state.usedNewMotifs.includes(state.motifId)) state.usedNewMotifs.push(state.motifId);
      if (state.usedNewMotifs.length >= eggMotifs.length && ctx && typeof ctx.unlockEgg === 'function') {
        try { ctx.unlockEgg('xinghuo'); } catch (err) { /* ignore */ }
      }
    }
    state.hint = null;
    renderAll();
    sfx('place');
  }

  function undo() {
    if (state.unfolding || state.preview || limitReached()) return;
    if (!state.history.length || state.draft) return;
    const snap = state.history.pop();
    state.placed = snap.placed || [];
    state.strokes = snap.strokes || [];
    state.hint = null;
    renderAll();
    sfx('remove');
  }

  function clearPlaced() {
    if (state.unfolding || state.preview || limitReached()) return;
    if (!hasCuts() || state.draft) return;
    pushHistory();
    state.placed = [];
    state.strokes = [];
    state.hint = null;
    renderAll();
    sfx('remove');
  }

  function openMine() {
    const opener =
      (typeof ctxObj.openFlowerPanel === 'function' && ctxObj.openFlowerPanel) ||
      (typeof window !== 'undefined' && window.flowerPanel && window.flowerPanel.open);
    if (typeof opener === 'function') {
      try {
        opener.call(ctxObj, { mode: 'view', context: mode === 'loop' ? 'loop' : 'cut' });
        return;
      } catch (err) {
        console.error('[纸上生花] 打开我的窗花失败：', err);
      }
    }
    toast('暂时无法打开「我的窗花」，请稍后再试', 'error');
  }

  function cancelRedo() {
    if (!state.editing || state.unfolding) return;
    const id = state.editing.id;
    state.editing = null;
    state.editingName = '';
    state.prefillName = '';
    state.saving = true;
    try {
      clearPendingRedo(id);
    } finally {
      state.saving = false;
    }
    state.mode = 'fold';
    state.folds = 4;
    state.special = '福';
    state.font = 'kai';
    state.variant = 'shuang';
    resetCuts();
    if (state.unfoldTimer) {
      clearTimeout(state.unfoldTimer);
      state.unfoldTimer = null;
    }
    state.unfolding = false;
    state.pending = null;
    closePreview({ silent: true });
    if (root) root.classList.remove('is-cutting');
    state.lastCount = currentCount();
    renderAll();
    toast('已取消重做', 'info');
  }

  /* ------------------------------ 展开 → 成品预览 ------------------------------ */
  function buildPreview(meta, name) {
    const full = { ...meta, name };
    const svg = buildFlowerSvg(full);
    return { meta: full, name, svg, dataUrl: svgToDataUrl(svg) };
  }

  function finish() {
    if (!mounted || state.unfolding || state.preview) return;
    if (limitReached()) {
      setHint('已达本轮上限，可在「我的窗花」查看', 'warn');
      toast('已达本轮上限，可在「我的窗花」查看', 'info');
      sfx('error');
      return;
    }
    if (state.mode === 'fold' && !hasCuts()) {
      setHint('请先在红纸上剪出', 'error');
      sfx('error');
      return;
    }
    const meta = currentMeta();
    const name = state.editing ? state.editingName || defaultName(meta) : state.prefillName || defaultName(meta);
    const built = buildPreview(meta, name);
    state.pending = built;
    state.unfolding = true;
    state.hint = null;
    if (root) root.classList.add('is-cutting');
    renderAll();
    sfx('cut');
    const reduced = prefersReducedMotion(ctxObj);
    const delay = reduced ? 30 : state.mode === 'fold' ? 460 : 220;
    if (state.unfoldTimer) clearTimeout(state.unfoldTimer);
    state.unfoldTimer = window.setTimeout(() => {
      state.unfoldTimer = null;
      state.unfolding = false;
      if (root) root.classList.remove('is-cutting');
      if (!mounted) return;
      const b = state.pending;
      state.pending = null;
      renderAll();
      if (b) showPreview(b);
    }, delay);
  }

  function showPreview(built) {
    if (!mounted) return;
    state.preview = built;
    const isEditing = !!state.editing;
    const count = currentCount();
    const max = maxCount();
    const meta = built.meta || {};
    const editing = isEditing;
    const animate = !prefersReducedMotion(ctxObj);
    const titleId = 'cut-preview-title-' + instUid;
    const nameId = 'cut-name-' + instUid;
    const el = document.createElement('div');
    el.className = 'cut-preview';
    el.innerHTML =
      `<div class="cut-preview__backdrop" data-action="continue" aria-hidden="true"></div>` +
      `<div class="cut-preview__card" role="dialog" aria-modal="true" aria-labelledby="${titleId}" tabindex="-1">` +
      `<button type="button" class="pb-icon-btn cut-preview__close" data-action="continue" aria-label="关闭预览">${icon('close', 20) || plainIcon('close', 20) || '×'}</button>` +
      `<h2 class="cut-preview__title pb-serif" id="${titleId}">${editing ? '已修改，预览窗花' : '预览窗花'}</h2>` +
      `<div class="cut-preview__stage">` +
      `<div class="cut-preview__window">` +
      `<img class="cut-preview__img${animate ? ' is-unfolding' : ''}" alt="窗花：${esc(built.name)}" draggable="false">` +
      `</div>` +
      `</div>` +
      `<p class="cut-preview__meta">${esc(describeMetaFull(meta))}</p>` +
      `<div class="cut-preview__form">` +
      `<label class="cut-preview__label" for="${nameId}">窗花名称</label>` +
      `<input class="cut-preview__input" id="${nameId}" type="text" maxlength="16" autocomplete="off" spellcheck="false" placeholder="如：四折团花" value="${esc(built.name)}">` +
      `</div>` +
      `<div class="cut-preview__actions">` +
      `<button type="button" class="pb-btn pb-btn--primary cut-save" data-action="save">${icon('check', 18) || plainIcon('check', 18)}<span>${editing ? '保存修改' : '保存到我的窗花'}</span></button>` +
      `<button type="button" class="pb-btn pb-btn--ghost cut-continue" data-action="continue">${icon('edit', 16) || plainIcon('edit', 16)}<span>继续修改</span></button>` +
      `<button type="button" class="pb-btn pb-btn--ghost pb-btn--sm cut-export" data-action="export">${icon('download', 16) || plainIcon('download', 16)}<span>导出 SVG</span></button>` +
      `</div>` +
      `</div>`;
    (document.body || document.documentElement).appendChild(el);
    state.previewEl = el;
    const activeNow = document.activeElement;
    state.previewPrevFocus =
      activeNow && activeNow !== document.body && activeNow.isConnected
        ? activeNow
        : root
          ? root.querySelector('.cut-done')
          : null;
    const img = el.querySelector('.cut-preview__img');
    if (img) img.src = built.dataUrl;
    const input = el.querySelector('.cut-preview__input');
    if (input) {
      input.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') {
          ev.preventDefault();
          ev.stopPropagation();
          saveFlower();
        }
      });
    }
    el.addEventListener('click', onPreviewClick);
    if (root) root.classList.add('is-preview-open');
    try {
      if (typeof opts.onPreviewChange === 'function') {
        opts.onPreviewChange({ svg: built.svg, dataUrl: built.dataUrl, name: built.name });
      }
    } catch (err) {
      console.error('[纸上生花] onPreviewChange 出错：', err);
    }
    sfx('unfold');
    window.setTimeout(() => {
      if (!state.previewEl) return;
      const card = state.previewEl.querySelector('.cut-preview__card');
      if (card && typeof card.focus === 'function') {
        try {
          card.focus({ preventScroll: true });
        } catch (err) {
          /* ignore */
        }
      }
    }, 40);
  }

  function closePreview(o = {}) {
    const el = state.previewEl;
    const had = !!state.preview || !!el;
    state.preview = null;
    state.previewEl = null;
    state.pending = null;
    if (el) {
      el.removeEventListener('click', onPreviewClick);
      if (el.parentNode) el.parentNode.removeChild(el);
    }
    if (root) root.classList.remove('is-preview-open');
    if (had) {
      try {
        if (typeof opts.onPreviewChange === 'function') opts.onPreviewChange(null);
      } catch (err) {
        console.error('[纸上生花] onPreviewChange 出错：', err);
      }
      if (!o.silent) {
        const prev = state.previewPrevFocus;
        state.previewPrevFocus = null;
        if (prev && prev.isConnected && typeof prev.focus === 'function') {
          try {
            prev.focus({ preventScroll: true });
          } catch (err) {
            /* ignore */
          }
        } else if (mounted && root) {
          const done = root.querySelector('.cut-done');
          if (done && !done.disabled && typeof done.focus === 'function') {
            try {
              done.focus({ preventScroll: true });
            } catch (err) {
              /* ignore */
            }
          }
        }
      }
    }
    if (mounted) renderAll();
  }

  function exportFromPreview() {
    if (!state.preview) return;
    const name = readPreviewName();
    const meta = { ...state.preview.meta, name };
    const svg = buildFlowerSvg(meta);
    const ok = downloadSvgFile(svg, name);
    if (ok) {
      sfx('success');
      toast(`已导出「${name}」`, 'success');
    } else {
      sfx('error');
      toast('导出失败，请重试', 'error');
    }
  }

  function ensureRedoRoute(context) {
    try {
      const h = (typeof location !== 'undefined' && location.hash) || '';
      if (context === 'loop') {
        if (!/^#\/learn\/cut(?:[?/]|$)/.test(h) && typeof ctxObj.go === 'function') ctxObj.go('#/learn/cut');
      } else if (!/^#\/cut\/free(?:[?/]|$)/.test(h) && typeof ctxObj.go === 'function') {
        ctxObj.go('#/cut/free');
      }
    } catch (err) {
      /* ignore */
    }
  }

  function saveFlower() {
    if (!state.preview || state.saving) return;
    if (!state.editing && limitReached()) {
      closePreview();
      toast('已达本轮上限，可在「我的窗花」查看', 'info');
      sfx('error');
      renderAll();
      return;
    }
    const preview = state.preview;
    const editing = state.editing ? { ...state.editing } : null;
    const isRedo = !!editing;
    const name = readPreviewName();
    const meta = { ...(preview.meta || {}), name };
    const svg = buildFlowerSvg(meta);
    const image = svgToDataUrl(svg);
    const id = isRedo ? editing.id : genFlowerId();
    const flower = { id, source: 'made', name, image, meta: { ...meta } };

    state.saving = true;
    // 1) 先清 pendingRedo，避免 addOwnedFlower 触发 state 广播 / learn 重挂时又进入编辑态
    if (isRedo) clearPendingRedo(id);
    if (!isRedo) internalSaved.add(id);
    // 2) 立即收掉预览并重置编辑区，保证后续事件/重挂看到干净状态
    closePreview({ silent: true });
    state.preview = null;
    state.previewEl = null;
    state.pending = null;
    if (state.unfoldTimer) {
      clearTimeout(state.unfoldTimer);
      state.unfoldTimer = null;
    }
    state.unfolding = false;
    if (root) root.classList.remove('is-cutting');
    state.editing = null;
    state.editingName = '';
    state.prefillName = '';
    state.placed = [];
    state.history = [];
    state.hover = null;
    state.kbCursor = null;
    state.kbMode = false;
    state.hint = null;

    // 3) 写入 ownedFlowers（同 id 即替换）
    let failed = false;
    try {
      if (typeof ctxObj.addOwnedFlower === 'function') {
        const stored = ctxObj.addOwnedFlower(flower);
        if (stored === null || stored === undefined) {
          // core 拒绝（例如 image 不是 data URL）时再兜底直接改 state，保证不丢作品
          if (typeof ctxObj.update === 'function') {
            ctxObj.update((s) => {
              if (!Array.isArray(s.ownedFlowers)) s.ownedFlowers = [];
              const idx = s.ownedFlowers.findIndex((f) => f.id === id);
              const entry = { id, source: 'made', name, image, meta: flower.meta };
              if (idx >= 0) s.ownedFlowers[idx] = entry;
              else s.ownedFlowers.push(entry);
            });
          } else {
            failed = true;
          }
        }
      } else if (typeof ctxObj.update === 'function') {
        ctxObj.update((s) => {
          if (!Array.isArray(s.ownedFlowers)) s.ownedFlowers = [];
          const idx = s.ownedFlowers.findIndex((f) => f.id === id);
          const entry = { id, source: 'made', name, image, meta: flower.meta };
          if (idx >= 0) s.ownedFlowers[idx] = entry;
          else s.ownedFlowers.push(entry);
        });
      } else {
        failed = true;
      }
    } catch (err) {
      console.error('[纸上生花] 保存窗花失败：', err);
      failed = true;
    }

    if (failed) {
      if (!isRedo) internalSaved.delete(id);
      state.saving = false;
      toast('保存失败，请重试', 'error');
      sfx('error');
      if (mounted) renderAll();
      return;
    }

    // 4) 通知宿主（learn 的 onSaved / 自由页的 onSaved）
    try {
      if (typeof opts.onSaved === 'function') opts.onSaved(flower);
    } catch (err) {
      console.error('[纸上生花] onSaved 处理出错：', err);
    }

    // 5) 数量：重做不增加；新建按 madeFlowers ∪ 本次保存
    const nowCount = currentCount();
    state.lastCount = nowCount;
    state.saving = false;
    try {
      if (typeof opts.onCountChange === 'function') opts.onCountChange(nowCount);
    } catch (err) {
      console.error('[纸上生花] onCountChange 处理出错：', err);
    }

    // 6) 事件 + 路由保障
    dispatchFlowersChanged({ type: 'save', id, redo: isRedo });
    if (isRedo && editing) ensureRedoRoute(editing.context);

    // 7) 界面反馈
    if (mounted) renderAll();
    sfx('success');
    toast(isRedo ? `「${name}」已更新` : `「${name}」已保存`, 'success');
  }

  /* ------------------------------ 键盘 / 指针 ------------------------------ */
  function getFocusable(container) {
    if (!container) return [];
    return Array.from(
      container.querySelectorAll(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((el) => !el.hidden && el.getClientRects().length > 0);
  }

  function trapFocus(e, container) {
    if (!container) return;
    const list = getFocusable(container);
    if (!list.length) {
      e.preventDefault();
      if (typeof container.focus === 'function') container.focus();
      return;
    }
    const first = list[0];
    const last = list[list.length - 1];
    const active = document.activeElement;
    if (!container.contains(active)) {
      e.preventDefault();
      (e.shiftKey ? last : first).focus();
      return;
    }
    if (e.shiftKey && (active === first || active === container)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  }

  function onDocKeydown(e) {
    if (!mounted) {
      cleanup();
      return;
    }
    if (!state.previewEl) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closePreview();
      return;
    }
    if (e.key === 'Tab') {
      trapFocus(e, state.previewEl.querySelector('.cut-preview__card') || state.previewEl);
    }
  }

  function onPreviewClick(e) {
    const target = e.target && e.target.closest ? e.target.closest('[data-action]') : null;
    if (!target || !state.previewEl || !state.previewEl.contains(target)) return;
    const action = target.dataset.action;
    if (action === 'continue') closePreview();
    else if (action === 'export') exportFromPreview();
    else if (action === 'save') saveFlower();
  }

  function toSvgPoint(e) {
    const svg = els.svg;
    if (!svg || !e) return null;
    try {
      const ctm = svg.getScreenCTM && svg.getScreenCTM();
      if (ctm && typeof svg.createSVGPoint === 'function') {
        const pt = svg.createSVGPoint();
        pt.x = e.clientX;
        pt.y = e.clientY;
        const p = pt.matrixTransform(ctm.inverse());
        if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) return { x: p.x, y: p.y };
      }
    } catch (err) {
      /* ignore */
    }
    try {
      const rect = svg.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      return { x: -VIEW + ((e.clientX - rect.left) / rect.width) * VIEW * 2, y: -VIEW + ((e.clientY - rect.top) / rect.height) * VIEW * 2 };
    } catch (err) {
      return null;
    }
  }

  function onSvgPointerDown(e) {
    if (!mounted || !els.svg) return;
    if (!toolFree() || state.preview || state.unfolding || limitReached()) return;
    if (e.button != null && e.button !== 0) return;
    if (state.strokes.length >= STROKE_MAX) {
      setHint(`最多可剪 ${STROKE_MAX} 道自由线`, 'warn');
      sfx('error');
      return;
    }
    const pt = toSvgPoint(e);
    if (!pt) return;
    if (!startDraft(pt)) {
      setHint(state.mode === 'fold' ? '请在红纸范围内下剪' : '请在红圈内下剪', 'error');
      sfx('error');
      return;
    }
    try {
      els.svg.setPointerCapture(e.pointerId);
    } catch (err) {
      /* ignore */
    }
    if (typeof e.preventDefault === 'function') e.preventDefault();
  }

  function onSvgPointerUp(e) {
    if (!mounted || !els.svg) return;
    if (!state.draft) return;
    try {
      els.svg.releasePointerCapture(e.pointerId);
    } catch (err) {
      /* ignore */
    }
    endDraft(true);
  }

  function onSvgPointerCancel() {
    if (!state.draft) return;
    endDraft(false);
  }

  function onSvgPointerMove(e) {
    if (!mounted || !els.svg) return;
    if (toolFree()) {
      if (state.draft) {
        const p = toSvgPoint(e);
        if (p) extendDraft(p);
        if (typeof e.preventDefault === 'function') e.preventDefault();
      }
      return;
    }
    if (state.preview || state.unfolding || limitReached()) {
      if (state.hover) {
        state.hover = null;
        renderHover();
      }
      return;
    }
    if (e.pointerType === 'touch') return;
    const pt = toSvgPoint(e);
    if (!pt) return;
    state.kbMode = false;
    const valid = pointValid(state.mode, state.folds, pt.x, pt.y);
    const prev = state.hover;
    if (prev && prev.valid === valid && Math.abs(prev.x - pt.x) < 0.4 && Math.abs(prev.y - pt.y) < 0.4) {
      els.svg.style.cursor = valid ? 'crosshair' : 'not-allowed';
      return;
    }
    state.hover = { x: pt.x, y: pt.y, valid };
    els.svg.style.cursor = valid ? 'crosshair' : 'not-allowed';
    renderHover();
  }

  function onSvgPointerLeave() {
    if (!mounted || toolFree()) return;
    if (state.hover) {
      state.hover = null;
      if (!state.kbMode) renderHover();
    }
    if (els.svg) els.svg.style.cursor = '';
  }

  function onSvgClick(e) {
    if (!mounted || state.preview || state.unfolding) return;
    if (limitReached() || toolFree()) return;
    const pt = toSvgPoint(e);
    if (!pt) return;
    state.kbMode = false;
    placeAt(pt.x, pt.y);
  }

  function defaultCursor() {
    // 折剪与福喜都选一个稳定合法的初始点（上方中轴 r=58）
    return { x: 0, y: -58 };
  }

  function onSvgKeydown(e) {
    if (!mounted || state.preview || state.unfolding || limitReached() || toolFree()) return;
    const key = e.key;
    const isArrow = key === 'ArrowUp' || key === 'ArrowDown' || key === 'ArrowLeft' || key === 'ArrowRight';
    const isPlace = key === 'Enter' || key === ' ' || key === 'Spacebar';
    if (!isArrow && !isPlace) return;
    e.preventDefault();
    if (isPlace) {
      if (!state.kbCursor) state.kbCursor = defaultCursor();
      state.kbMode = true;
      state.hover = null;
      placeAt(state.kbCursor.x, state.kbCursor.y);
      return;
    }
    if (!state.kbCursor) state.kbCursor = defaultCursor();
    const step = 8;
    let nx = state.kbCursor.x;
    let ny = state.kbCursor.y;
    if (key === 'ArrowUp') ny -= step;
    else if (key === 'ArrowDown') ny += step;
    else if (key === 'ArrowLeft') nx -= step;
    else nx += step;
    if (pointValid(state.mode, state.folds, nx, ny)) {
      state.kbCursor = { x: nx, y: ny };
    } else {
      sfx('error');
    }
    state.kbMode = true;
    state.hover = null;
    const mName = MOTIF_BY_ID[state.motifId] ? MOTIF_BY_ID[state.motifId].name : '花样';
    state.hint = { text: `方向键移动位置，回车放置「${mName}」`, tone: 'info', kb: true };
    renderHint();
    renderHover();
  }

  function onSvgBlur() {
    if (!mounted) return;
    state.kbMode = false;
    state.kbCursor = null;
    state.hover = null;
    if (state.hint && state.hint.kb) {
      state.hint = null;
      renderHint();
    }
    renderHover();
  }

  function onRootClick(e) {
    if (!mounted || !root) return;
    const el = e.target && e.target.closest ? e.target.closest('[data-action]') : null;
    if (!el || !root.contains(el)) return;
    const action = el.dataset.action;
    switch (action) {
      case 'fold':
        if (!state.unfolding) setFold(Number(el.dataset.fold));
        break;
      case 'special':
        if (!state.unfolding) setSpecial(el.dataset.special);
        break;
      case 'font':
        if (!state.unfolding) setFont(el.dataset.font);
        break;
      case 'variant':
        if (!state.unfolding) setVariant(el.dataset.variant);
        break;
      case 'motif':
        if (!state.unfolding && !toolFree()) setMotif(el.dataset.motif);
        break;
      case 'mirror':
        if (!state.unfolding) setMirror(Number(el.dataset.mirror));
        break;
      case 'tool':
        if (!state.unfolding) setTool(el.dataset.tool);
        break;
      case 'undo':
        undo();
        break;
      case 'clear':
        clearPlaced();
        break;
      case 'done':
        finish();
        break;
      case 'redo-cancel':
        cancelRedo();
        break;
      case 'view-mine':
        openMine();
        break;
      default:
        break;
    }
  }

  function onRootPointerDown(e) {
    if (!mounted || !els.svg) return;
    const svg = els.svg;
    // 点击纸面时让 SVG 获得焦点（供方向键继续操作）；不主动抢焦点，避免鼠标操作也出现 focus-visible 描边
    if (e.target === svg || (svg.contains && svg.contains(e.target))) {
      if (document.activeElement !== svg) {
        try {
          svg.focus({ preventScroll: true, focusVisible: false });
        } catch (err) {
          /* 老浏览器忽略 focusVisible 选项，让原生点击聚焦处理 */
        }
      }
    }
  }

  /* ------------------------------ 外部事件 ------------------------------ */
  function onFlowersChanged(ev) {
    if (!mounted) {
      cleanup();
      return;
    }
    if (state.saving) return;
    const detail = ev && ev.detail;
    if (detail && detail.type === 'delete' && detail.id) internalSaved.delete(detail.id);
    refresh();
  }

  function onStateEvent() {
    if (!mounted) {
      cleanup();
      return;
    }
    if (state.saving) return;
    refresh();
  }

  /* ------------------------------ refresh / newPaper ------------------------------ */
  function refresh() {
    if (!mounted || !root) return;
    if (state.saving) return;
    let changed = false;
    // 清理已不存在的已保存记录（如其它入口删除）
    const live = liveMadeIds();
    if (live) {
      for (const id of Array.from(internalSaved)) {
        if (!live.includes(id)) internalSaved.delete(id);
      }
    }
    if (state.editing) {
      const flower = lookupFlower(state.editing.id);
      if (!flower || flower.source !== 'made') {
        // 正在重做的原窗花被删除了
        const id = state.editing.id;
        state.editing = null;
        state.editingName = '';
        state.prefillName = '';
        state.mode = 'fold';
        state.folds = 4;
        state.special = '福';
        state.font = 'kai';
        state.variant = 'shuang';
        resetCuts();
        if (state.unfoldTimer) {
          clearTimeout(state.unfoldTimer);
          state.unfoldTimer = null;
        }
        state.unfolding = false;
        state.pending = null;
        closePreview({ silent: true });
        if (root) root.classList.remove('is-cutting');
        try {
          clearPendingRedo(id);
        } catch (err) {
          /* ignore */
        }
        toast('原窗花已删除，将保存为新窗花', 'info');
        changed = true;
      }
    } else if (!state.preview && !state.previewEl && !state.unfolding && !state.pending) {
      // 若 pendingRedo 在挂载后才出现（例如面板发起重新制作），自动载入
      if (ctxObj.state && ctxObj.state.pendingRedo) {
        const redo = readRedo();
        if (redo && redo.flower && redo.flower.id) {
          applyRedo(redo);
          changed = true;
        }
      }
    }
    const now = currentCount();
    if (now !== state.lastCount) {
      state.lastCount = now;
      changed = true;
      try {
        if (typeof opts.onCountChange === 'function') opts.onCountChange(now);
      } catch (err) {
        console.error('[纸上生花] onCountChange 处理出错：', err);
      }
    }
    if (changed || true) renderAll();
  }

  function newPaper() {
    if (!mounted || !root) return;
    if (state.unfoldTimer) {
      clearTimeout(state.unfoldTimer);
      state.unfoldTimer = null;
    }
    state.saving = false;
    state.unfolding = false;
    state.pending = null;
    closePreview({ silent: true });
    if (state.editing) {
      const id = state.editing.id;
      state.editing = null;
      state.editingName = '';
      state.prefillName = '';
      state.saving = true;
      try {
        clearPendingRedo(id);
      } finally {
        state.saving = false;
      }
    }
    state.mode = 'fold';
    state.folds = 4;
    state.special = '福';
    state.font = 'kai';
    state.variant = 'shuang';
    resetCuts();
    if (root) root.classList.remove('is-cutting');
    state.lastCount = currentCount();
    renderAll();
    sfx('click');
  }

  /* ------------------------------ mount / unmount ------------------------------ */
  let offDocKeydown = null;

  function bindEvents() {
    root.addEventListener('click', onRootClick);
    root.addEventListener('pointerdown', onRootPointerDown);
    const svg = els.svg;
    if (svg) {
      svg.addEventListener('pointerdown', onSvgPointerDown);
      svg.addEventListener('pointermove', onSvgPointerMove);
      svg.addEventListener('pointerup', onSvgPointerUp);
      svg.addEventListener('pointercancel', onSvgPointerCancel);
      svg.addEventListener('pointerleave', onSvgPointerLeave);
      svg.addEventListener('click', onSvgClick);
      svg.addEventListener('keydown', onSvgKeydown);
      svg.addEventListener('blur', onSvgBlur);
    }
    document.addEventListener('keydown', onDocKeydown, true);
    offDocKeydown = () => document.removeEventListener('keydown', onDocKeydown, true);
    window.addEventListener('pb:flowers-changed', onFlowersChanged);
    try {
      if (typeof ctxObj.on === 'function') offState = ctxObj.on('state', onStateEvent);
    } catch (err) {
      offState = null;
    }
  }

  function cleanup() {
    mounted = false;
    if (state.unfoldTimer) {
      clearTimeout(state.unfoldTimer);
      state.unfoldTimer = null;
    }
    state.unfolding = false;
    state.pending = null;
    closePreview({ silent: true });
    if (offDocKeydown) {
      offDocKeydown();
      offDocKeydown = null;
    } else if (typeof document !== 'undefined') {
      document.removeEventListener('keydown', onDocKeydown, true);
    }
    try {
      window.removeEventListener('pb:flowers-changed', onFlowersChanged);
    } catch (err) {
      /* ignore */
    }
    try {
      if (typeof offState === 'function') offState();
    } catch (err) {
      /* ignore */
    }
    offState = null;
    if (root && root.parentNode) root.parentNode.removeChild(root);
    root = null;
    els = {};
    layoutEl = null;
    limitEl = null;
    container = null;
  }

  function mount(el) {
    if (!el || el.nodeType !== 1) throw new Error('createCutter: mount(el) 需要一个容器元素');
    if (mounted || root) cleanup();
    container = el;
    root = document.createElement('div');
    root.className = 'cut-cutter';
    root.dataset.cutMode = mode;
    root.innerHTML = template();
    container.appendChild(root);
    mounted = true;

    els = {
      svg: root.querySelector('.cut-paper__svg'),
      status: root.querySelector('.cut-status'),
      empty: root.querySelector('.cut-paper__empty'),
      done: root.querySelector('.cut-done'),
      undo: root.querySelector('[data-action="undo"]'),
      clear: root.querySelector('[data-action="clear"]'),
      title: root.querySelector('[data-cut-title]'),
      sub: root.querySelector('[data-cut-sub]'),
      badge: root.querySelector('[data-cut-badge]'),
      redoBanner: root.querySelector('.cut-redo-banner'),
      redoName: root.querySelector('.cut-redo-banner__name'),
      limitTitle: root.querySelector('[data-cut-limit-title]'),
      limitSub: root.querySelector('[data-cut-limit-sub]'),
      hover: null,
    };
    layoutEl = root.querySelector('.cut-layout');
    limitEl = root.querySelector('.cut-limit');

    loadInitial();
    bindEvents();
    renderAll();
    return api;
  }

  function unmount() {
    cleanup();
  }

  const api = {
    mount,
    unmount,
    refresh,
    newPaper,
    isEditing: () => !!state.editing,
    getState: () => ({
      mode: state.mode,
      folds: state.folds,
      special: state.special,
      font: state.font,
      variant: state.variant,
      motifId: state.motifId,
      mirror: state.mirror || 0,
      tool: state.tool,
      placed: state.placed.map((p) => ({ ...p })),
      strokes: state.strokes.map((st) => ({ w: st.w, pts: st.pts.map((q) => [q[0], q[1]]) })),
      editing: state.editing ? { ...state.editing } : null,
      count: currentCount(),
      maxCount: maxCount(),
      limit: limitReached(),
      previewOpen: !!state.preview,
      svgOpen: false,
    }),
  };
  return api;
}

/* ==========================================================================
   createCutModule(ctx) —— 自由裁剪页（#/cut，不限数量）
   ========================================================================== */
export function createCutModule(ctx) {
  const ctxObj = ctx || {};
  const icon = makeIcon(ctxObj);
  const sfx = makeSfx(ctxObj);
  const toast = makeToast(ctxObj);

  let page = null;
  let cutter = null;
  let exportBtn = null;
  let mineBtn = null;
  let mineBadge = null;
  let hostEl = null;
  let offState = null;
  let lastSaved = null; // { svg, name }
  let currentPreview = null; // { svg, name }

  function ownedCount() {
    try {
      if (typeof ctxObj.getOwnedFlowers === 'function') {
        const list = ctxObj.getOwnedFlowers();
        if (Array.isArray(list)) return list.length;
      }
    } catch (err) {
      /* ignore */
    }
    try {
      return ctxObj.state && Array.isArray(ctxObj.state.ownedFlowers) ? ctxObj.state.ownedFlowers.length : 0;
    } catch (err) {
      return 0;
    }
  }

  function currentExport() {
    if (currentPreview && currentPreview.svg) return { svg: currentPreview.svg, name: currentPreview.name || '我的窗花' };
    if (lastSaved && lastSaved.svg) return lastSaved;
    return null;
  }

  function syncTopbar() {
    if (!page) return;
    if (mineBadge) mineBadge.textContent = String(ownedCount());
    const cur = currentExport();
    if (exportBtn) {
      const has = !!cur;
      exportBtn.disabled = !has;
      exportBtn.setAttribute('aria-disabled', has ? 'false' : 'true');
      exportBtn.title = has ? `导出「${cur.name}」` : '完成一张窗花后可导出';
    }
  }

  function doExport() {
    const cur = currentExport();
    if (!cur) {
      toast('请先完成一张窗花再导出', 'info');
      return;
    }
    const ok = downloadSvgFile(cur.svg, cur.name);
    if (ok) {
      sfx('success');
      toast(`已导出「${cur.name}」`, 'success');
    } else {
      sfx('error');
      toast('导出失败，请重试', 'error');
    }
  }

  function openMine() {
    try {
      if (typeof ctxObj.openFlowerPanel === 'function') {
        ctxObj.openFlowerPanel({ mode: 'view', context: 'cut', onClose: () => syncTopbar() });
        return;
      }
      if (typeof window !== 'undefined' && window.flowerPanel && typeof window.flowerPanel.open === 'function') {
        window.flowerPanel.open({ mode: 'view', context: 'cut', onClose: () => syncTopbar() });
        return;
      }
    } catch (err) {
      console.error('[纸上生花] 打开我的窗花失败：', err);
    }
    toast('暂时无法打开「我的窗花」，请稍后再试', 'error');
  }

  function goHome() {
    try {
      if (typeof ctxObj.goHome === 'function') {
        ctxObj.goHome();
        return;
      }
      if (typeof ctxObj.go === 'function') ctxObj.go('#/home');
    } catch (err) {
      console.error('[纸上生花] 返回主界面失败：', err);
    }
  }

  function onFlowersChanged() {
    syncTopbar();
  }

  function onPanelClosed() {
    syncTopbar();
  }

  function onPageClick(e) {
    const el = e.target && e.target.closest ? e.target.closest('[data-cut-top]') : null;
    if (!el || !page || !page.contains(el)) return;
    const act = el.dataset.cutTop;
    if (act === 'home') goHome();
    else if (act === 'export') doExport();
    else if (act === 'mine') openMine();
  }

  function pickerHtml() {
    return (
      `<header class="cut-topbar">` +
      `<button type="button" class="pb-btn pb-btn--ghost pb-btn--sm cut-back" data-cut-top="home" aria-label="返回主界面">${icon('back', 17) || plainIcon('back', 17)}<span class="cut-back__label">返回主界面</span></button>` +
      `<div class="cut-topbar__title">` +
      `<h1 class="cut-page-title pb-serif">自由裁剪</h1>` +
      `</div>` +
      `<div class="cut-topbar__actions">` +
      `<button type="button" class="pb-btn pb-btn--sm cut-mine" data-cut-top="mine" aria-label="打开我的窗花">${icon('sparkle', 16) || plainIcon('sparkle', 16)}<span>我的窗花</span><span class="cut-badge" data-cut-mine-count>0</span></button>` +
      `</div>` +
      `</header>` +
      `<main class="cut-page__body pb-scroll">` +
      `<div class="cut-page__inner cut-picker">` +
      `<div class="cut-picker__grid">` +
      `<button type="button" class="cut-mode-card" data-cut-mode="free">` +
      `<span class="cut-mode-card__icon" aria-hidden="true">${icon('scissors', 32) || plainIcon('scissors', 32)}</span>` +
      `<b>自由裁剪</b>` +
      `<span class="cut-mode-card__go" aria-hidden="true">${icon('arrowRight', 20)}</span>` +
      `</button>` +
      `<button type="button" class="cut-mode-card cut-mode-card--workshop" data-cut-mode="workshop">` +
      `<span class="cut-mode-card__icon" aria-hidden="true">${icon('flower', 32) || plainIcon('flower', 32)}</span>` +
      `<b>做一张窗花</b>` +
      `<span class="cut-mode-card__go" aria-hidden="true">${icon('arrowRight', 20)}</span>` +
      `</button>` +
      `</div>` +
      `</div>` +
      `</main>`
    );
  }

  function onPickerClick(e) {
    const el = e.target && e.target.closest ? e.target.closest('[data-cut-top],[data-cut-mode]') : null;
    if (!el || !page || !page.contains(el)) return;
    const mode = el.getAttribute('data-cut-mode');
    if (mode) {
      try {
        sfx('click');
      } catch (err) {
        /* ignore */
      }
      const target = mode === 'workshop' ? '#/workshop' : '#/cut/free';
      if (typeof ctxObj.go === 'function') ctxObj.go(target);
      else window.location.hash = target;
      return;
    }
    const act = el.dataset.cutTop;
    if (act === 'home') goHome();
    else if (act === 'mine') openMine();
  }

  function mount(root, params, route) {
    const host = root && root.nodeType === 1 ? root : document.getElementById('screen') || document.body;
    const isPicker = !(route && route.segs && route.segs[1] === 'free');
    page = document.createElement('div');
    page.className = 'cut-page' + (isPicker ? ' cut-page--picker' : '');
    if (isPicker) {
      page.innerHTML = pickerHtml();
      host.appendChild(page);
      mineBtn = page.querySelector('.cut-mine');
      mineBadge = page.querySelector('[data-cut-mine-count]');
      page.addEventListener('click', onPickerClick);
      window.addEventListener('pb:flowers-changed', onFlowersChanged);
      window.addEventListener('pb:panel-closed', onPanelClosed);
      try {
        if (typeof ctxObj.on === 'function') offState = ctxObj.on('state', onFlowersChanged);
      } catch (err) {
        offState = null;
      }
      syncTopbar();
      return;
    }
    page.innerHTML =
      `<header class="cut-topbar">` +
      `<button type="button" class="pb-btn pb-btn--ghost pb-btn--sm cut-back" data-cut-top="home" aria-label="返回主界面">${icon('back', 17) || plainIcon('back', 17)}<span class="cut-back__label">返回主界面</span></button>` +
      `<div class="cut-topbar__title">` +
      `<h1 class="cut-page-title pb-serif">自由裁剪</h1>` +
      `</div>` +
      `<div class="cut-topbar__actions">` +
      `<button type="button" class="pb-btn pb-btn--ghost pb-btn--sm cut-top-export" data-cut-top="export" aria-label="导出 SVG" aria-disabled="true" disabled>${icon('download', 16) || plainIcon('download', 16)}<span class="cut-export__label">导出 SVG</span></button>` +
      `<button type="button" class="pb-btn pb-btn--sm cut-mine" data-cut-top="mine" aria-label="打开我的窗花">${icon('sparkle', 16) || plainIcon('sparkle', 16)}<span>我的窗花</span><span class="cut-badge" data-cut-mine-count>0</span></button>` +
      `</div>` +
      `</header>` +
      `<main class="cut-page__body pb-scroll">` +
      `<div class="cut-page__inner">` +
      `<div class="cut-page__host" data-cut-host></div>` +
      `</div>` +
      `</main>`;
    host.appendChild(page);
    exportBtn = page.querySelector('.cut-top-export');
    mineBtn = page.querySelector('.cut-mine');
    mineBadge = page.querySelector('[data-cut-mine-count]');
    hostEl = page.querySelector('[data-cut-host]');
    page.addEventListener('click', onPageClick);

    cutter = createCutter(ctxObj, {
      mode: 'free',
      maxCount: Infinity,
      freeScissors: true,
      onSaved: (flower) => {
        const svg = flower && flower.image ? svgFromDataUrl(flower.image) : '';
        if (svg) lastSaved = { svg, name: flower.name || '我的窗花' };
        syncTopbar();
      },
      onPreviewChange: (preview) => {
        currentPreview = preview && preview.svg ? { svg: preview.svg, name: preview.name || '我的窗花' } : null;
        syncTopbar();
      },
    });
    cutter.mount(hostEl);
    try {
      window.__cut = cutter;
    } catch (err) {
      /* ignore */
    }

    window.addEventListener('pb:flowers-changed', onFlowersChanged);
    window.addEventListener('pb:panel-closed', onPanelClosed);
    try {
      if (typeof ctxObj.on === 'function') offState = ctxObj.on('state', onFlowersChanged);
    } catch (err) {
      offState = null;
    }
    syncTopbar();
  }

  function unmount() {
    try {
      window.removeEventListener('pb:flowers-changed', onFlowersChanged);
      window.removeEventListener('pb:panel-closed', onPanelClosed);
    } catch (err) {
      /* ignore */
    }
    try {
      if (typeof offState === 'function') offState();
    } catch (err) {
      /* ignore */
    }
    offState = null;
    if (cutter) {
      try {
        cutter.unmount();
      } catch (err) {
        console.error('[纸上生花] 裁剪器卸载出错：', err);
      }
      cutter = null;
    }
    if (page) {
      page.removeEventListener('click', onPageClick);
      page.removeEventListener('click', onPickerClick);
      if (page.parentNode) page.parentNode.removeChild(page);
      page = null;
    }
    try {
      if (window.__cut) window.__cut = null;
    } catch (err) {
      /* ignore */
    }
    exportBtn = null;
    mineBtn = null;
    mineBadge = null;
    hostEl = null;
    lastSaved = null;
    currentPreview = null;
  }

  return { mount, unmount };
}
