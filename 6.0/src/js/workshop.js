/* ==========================================================================
   纸上生花 · 窗花工坊「做一张窗花」（6 步：纸 / 折 / 样 / 剪 / 展 / 成）
   - 导出：createWorkshopModule(ctx) → { mount(rootEl, params, route), unmount() }
   - 纯本地：不联网、不写 localStorage 新 key；保存只走 ctx.addOwnedFlower
   - 图形全部由代码生成（内联 SVG）；透明底 480×480；保存为 data:image/svg+xml
   - 数据属性 / 调试接口：见文件末尾与交付说明
   ========================================================================== */

/* ------------------------------ 数据 ------------------------------ */
const PAPERS = [
  { id: 'zhusha', name: '朱砂红', short: '朱砂', color: '#c0392b', deep: '#96271f', desc: '正红沉稳，传统剪纸最常用的底色。', fleck: false },
  { id: 'sajin', name: '洒金红', short: '洒金', color: '#b3261e', deep: '#8a1a15', desc: '红底洒金箔，喜庆里添一点贵气。', fleck: true },
  { id: 'jiangzi', name: '绛紫', short: '绛紫', color: '#7d2e46', deep: '#5a1f32', desc: '偏紫的深红，安静雅致，衬得花纹更沉。', fleck: false },
  { id: 'dianqing', name: '靛青', short: '靛青', color: '#274472', deep: '#1a3054', desc: '蓝靛底色，像青花与夜雨。', fleck: false },
  { id: 'songyan', name: '松烟墨', short: '松烟', color: '#2c292b', deep: '#141213', desc: '松烟入纸，墨底洒金。', fleck: true },
  { id: 'zhuqing', name: '竹青', short: '竹青', color: '#2f6b57', deep: '#1f4a3c', desc: '青绿如竹，清透精神。', fleck: false },
];
const PAPER_BY_ID = Object.fromEntries(PAPERS.map((p) => [p.id, p]));

const FOLDS = [
  { n: 2, name: '对折', sub: '二折', angle: '180°', sym: '两瓣对称', desc: '对折一次，两瓣对称；最简洁，适合双鱼。' },
  { n: 4, name: '四折', sub: '四折', angle: '90°', sym: '四瓣对称', desc: '对折两次，四瓣对称；最经典的团花折法。' },
  { n: 6, name: '六折', sub: '六折', angle: '60°', sym: '六瓣对称', desc: '六瓣对称，比四折更密、更热闹。' },
  { n: 8, name: '八折', sub: '八折', angle: '45°', sym: '八瓣团花', desc: '八瓣团花，最繁复，展开像一朵小烟花。' },
];
const FOLD_BY_N = Object.fromEntries(FOLDS.map((f) => [f.n, f]));

const MOTIFS = [
  { id: 'tuanhua', name: '团花', meaning: '团圆美满', cutName: '团花瓣', desc: '层层花瓣围成一圈，取“团团圆圆”的好意头。' },
  { id: 'shuangyu', name: '双鱼', meaning: '年年有余', cutName: '鱼形', desc: '鱼戏莲叶间，取“余”与“鱼”同音，年年有余。' },
  { id: 'hudie', name: '蝴蝶', meaning: '福迭而至', cutName: '蝶翼', desc: '蝶翼轻展，寓意福气叠叠而来。' },
  { id: 'meihua', name: '梅花', meaning: '五福临门', cutName: '梅朵', desc: '梅开五瓣，象征五福临门、凌寒留香。' },
  { id: 'lianhua', name: '莲花', meaning: '连年有余', cutName: '莲瓣', desc: '莲开并蒂，寓意连年有余、清雅自守。' },
  { id: 'ruyi', name: '如意', meaning: '福到如意', cutName: '如意云', desc: '如意云头卷起，取“福到如意、事事顺心”。' },
];
const MOTIF_BY_ID = Object.fromEntries(MOTIFS.map((m) => [m.id, m]));

const CUT_DEFS = [
  { key: 'center', name: '花心', hint: '中心圆 + 花心瓣' },
  { key: 'inner', name: '内圈', hint: '一圈小圆点' },
  { key: 'main', name: '主纹', hint: '纹样主形' },
  { key: 'rim', name: '边角', hint: '花边缺口 + 边点' },
];

const STEP_LABELS = ['纸', '折', '样', '剪', '展', '成'];
const STEP_TITLES = ['选一张纸', '折出对称', '挑一个纹样', '落剪成形', '展开窗花', '落成与保存'];
const STEP_KICKERS = ['第 1 步 · 选纸', '第 2 步 · 折纸', '第 3 步 · 画样', '第 4 步 · 落剪', '第 5 步 · 展开', '第 6 步 · 落成'];
const GOLD = '#edc57e';
const GOLD_LIGHT = '#f7e6c2';
const INK = '#3a2418';
const C = 240;
const V = 480;
const R_PAPER = 194;
const FAN_R = 180;
const CUT_RADII = [28, 80, 132, 174];

let svgSeq = 0;

/* ------------------------------ 小工具 ------------------------------ */
function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
function nf(v) {
  const n = Math.round(Number(v) * 100) / 100;
  return Object.is(n, -0) ? '0' : String(n);
}
function pt(cx, cy, r, deg) {
  const a = ((deg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
}
function topPt(r, deg = 0) {
  return pt(C, C, r, deg);
}
function ring(n, offsetDeg, fn) {
  const step = 360 / n;
  let out = '';
  for (let i = 0; i < n; i++) {
    out += `<g transform="rotate(${nf(i * step + (offsetDeg || 0))} ${C} ${C})">${fn(i)}</g>`;
  }
  return out;
}
function mirror(s) {
  return s + `<g transform="translate(${2 * C},0) scale(-1,1)">${s}</g>`;
}
function svgToDataUrl(svg) {
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(String(svg || ''));
}
function safeFileName(name) {
  const s = String(name == null ? '' : name)
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24);
  return s || '我的窗花';
}
function triggerDownload(blob, filename) {
  if (typeof document === 'undefined') return false;
  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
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
    console.error('[workshop] 下载失败：', err);
    return false;
  }
}
/* SVG → PNG Blob（透明底，2x = 960×960）；失败 resolve(null) */
function svgToPngBlob(svg, size = 960) {
  return new Promise((resolve) => {
    try {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          const g = canvas.getContext('2d');
          g.clearRect(0, 0, size, size);
          g.drawImage(img, 0, 0, size, size);
          if (typeof canvas.toBlob === 'function') {
            canvas.toBlob((blob) => resolve(blob || null), 'image/png');
          } else {
            const bin = atob(canvas.toDataURL('image/png').split(',')[1] || '');
            const bytes = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
            resolve(new Blob([bytes], { type: 'image/png' }));
          }
        } catch (err) {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = svgToDataUrl(svg);
    } catch (err) {
      resolve(null);
    }
  });
}

/* ------------------------------ 剪纸基础形 ------------------------------ */
// 纸边：2N 个柔和扇贝边；对 N 折严格旋转对称
function basePath(N = 4) {
  const lobes = Math.max(2, N * 2);
  let d = '';
  for (let deg = 0; deg <= 360; deg += 3) {
    const a = (deg * Math.PI) / 180;
    const r = R_PAPER - 6 + 6 * Math.cos(lobes * a);
    const x = C + r * Math.cos(a - Math.PI / 2);
    const y = C + r * Math.sin(a - Math.PI / 2);
    d += (deg === 0 ? 'M' : 'L') + nf(x) + ',' + nf(y);
  }
  return d + 'Z';
}
// 花瓣 / 叶片：中心 (cx,cy)，沿竖直方向 ±len/2，最大半宽 wid
function leaf(cx, cy, len, wid, rot = 0, pointy = false) {
  const h = len / 2;
  const w = wid;
  let d;
  if (pointy) {
    d = `M${nf(cx)},${nf(cy - h)} C${nf(cx + w * 0.9)},${nf(cy - h * 0.45)} ${nf(cx + w)},${nf(cy + h * 0.25)} ${nf(cx)},${nf(cy + h)} C${nf(cx - w)},${nf(cy + h * 0.25)} ${nf(cx - w * 0.9)},${nf(cy - h * 0.45)} ${nf(cx)},${nf(cy - h)} Z`;
  } else {
    d = `M${nf(cx)},${nf(cy - h)} C${nf(cx + w)},${nf(cy - h * 0.35)} ${nf(cx + w)},${nf(cy + h * 0.35)} ${nf(cx)},${nf(cy + h)} C${nf(cx - w)},${nf(cy + h * 0.35)} ${nf(cx - w)},${nf(cy - h * 0.35)} ${nf(cx)},${nf(cy - h)} Z`;
  }
  return `<path d="${d}"${rot ? ` transform="rotate(${nf(rot)} ${nf(cx)} ${nf(cy)})"` : ''}/>`;
}

/* ------------------------------ 第 1 刀：花心 ------------------------------ */
function centerCuts(motifId, N) {
  let s = `<circle cx="${C}" cy="${C}" r="11"/>`;
  switch (motifId) {
    case 'tuanhua':
      s += ring(N, 0, () => leaf(C, C - 35, 24, 8.5));
      break;
    case 'shuangyu':
      s += ring(N, 0, () => `<circle cx="${C}" cy="${C - 33}" r="5.6"/>`);
      s += ring(N, 180 / N, () => `<circle cx="${C}" cy="${C - 47}" r="3"/>`);
      break;
    case 'hudie':
      s += ring(N, 0, () => `<circle cx="${C}" cy="${C - 29}" r="3.6"/>`);
      s += ring(N, 180 / N, () => leaf(C, C - 43, 16, 5.5));
      break;
    case 'meihua':
      s += ring(N, 0, () => leaf(C, C - 36, 20, 7));
      break;
    case 'lianhua':
      s += `<circle cx="${C}" cy="${C}" r="15"/>`;
      s += ring(N, 0, () => `<circle cx="${C}" cy="${C - 36}" r="4.4"/>`);
      break;
    case 'ruyi':
    default:
      s += ring(N, 0, () => leaf(C, C - 35, 22, 8));
      break;
  }
  return s;
}

/* ------------------------------ 第 3 刀：主纹 ------------------------------ */
function fishPath(cx, y) {
  return (
    `M${nf(cx - 36)},${nf(y)} C${nf(cx - 30)},${nf(y - 16)} ${nf(cx - 10)},${nf(y - 20)} ${nf(cx + 8)},${nf(y - 13)} ` +
    `L${nf(cx + 22)},${nf(y - 22)} L${nf(cx + 36)},${nf(y - 25)} L${nf(cx + 30)},${nf(y)} L${nf(cx + 36)},${nf(y + 25)} ` +
    `L${nf(cx + 22)},${nf(y + 22)} L${nf(cx + 8)},${nf(y + 13)} C${nf(cx - 10)},${nf(y + 20)} ${nf(cx - 30)},${nf(y + 16)} ${nf(cx - 36)},${nf(y)} Z`
  );
}
function butterflyLeft(cx, y) {
  const upper = `M${nf(cx)},${nf(y + 4)} C${nf(cx - 8)},${nf(y - 26)} ${nf(cx - 32)},${nf(y - 36)} ${nf(cx - 43)},${nf(y - 22)} C${nf(cx - 50)},${nf(y - 9)} ${nf(cx - 32)},${nf(y + 3)} ${nf(cx)},${nf(y + 6)} Z`;
  const lower = `M${nf(cx)},${nf(y + 5)} C${nf(cx - 12)},${nf(y + 11)} ${nf(cx - 28)},${nf(y + 21)} ${nf(cx - 21)},${nf(y + 31)} C${nf(cx - 12)},${nf(y + 38)} ${nf(cx - 3)},${nf(y + 25)} ${nf(cx)},${nf(y + 11)} Z`;
  return upper + lower;
}
function blossom(cx, cy, pr = 16, rx = 11, ry = 15) {
  let s = '';
  for (let k = 0; k < 5; k++) {
    s += `<ellipse cx="${nf(cx)}" cy="${nf(cy - pr)}" rx="${rx}" ry="${ry}" transform="rotate(${k * 72} ${nf(cx)} ${nf(cy)})"/>`;
  }
  return s;
}
function ruyiUnit(cx, y) {
  return (
    `M${nf(cx)},${nf(y + 30)} C${nf(cx - 8)},${nf(y + 21)} ${nf(cx - 25)},${nf(y + 17)} ${nf(cx - 31)},${nf(y + 2)} ` +
    `C${nf(cx - 37)},${nf(y - 12)} ${nf(cx - 27)},${nf(y - 27)} ${nf(cx - 14)},${nf(y - 25)} C${nf(cx - 6)},${nf(y - 24)} ${nf(cx - 2)},${nf(y - 18)} ${nf(cx)},${nf(y - 10)} ` +
    `C${nf(cx + 2)},${nf(y - 18)} ${nf(cx + 6)},${nf(y - 24)} ${nf(cx + 14)},${nf(y - 25)} C${nf(cx + 27)},${nf(y - 27)} ${nf(cx + 37)},${nf(y - 12)} ${nf(cx + 31)},${nf(y + 2)} ` +
    `C${nf(cx + 25)},${nf(y + 17)} ${nf(cx + 8)},${nf(y + 21)} ${nf(cx)},${nf(y + 30)} Z`
  );
}
function mainCuts(motifId, N) {
  switch (motifId) {
    case 'shuangyu': {
      const y = C - 142;
      return (
        ring(N, 0, () => `<path d="${fishPath(C, y)}"/>`) +
        ring(N, 180 / N, () => `<circle cx="${C}" cy="${C - 100}" r="4.4"/><circle cx="${C + 10}" cy="${C - 113}" r="2.5"/>`)
      );
    }
    case 'hudie': {
      const y = C - 140;
      return ring(N, 0, () => mirror(butterflyLeft(C, y)));
    }
    case 'meihua': {
      return (
        ring(N, 0, () => blossom(C, C - 140)) +
        ring(N, 180 / N, () => `<circle cx="${C}" cy="${C - 104}" r="5"/><circle cx="${C}" cy="${C - 118}" r="2.6"/>`)
      );
    }
    case 'lianhua': {
      const y = C - 140;
      const unit =
        `<g transform="rotate(-34 ${C} ${nf(y)})">${leaf(C, y, 50, 15, 0, true)}</g>` +
        leaf(C, y, 64, 20, 0, true) +
        `<g transform="rotate(34 ${C} ${nf(y)})">${leaf(C, y, 50, 15, 0, true)}</g>`;
      return ring(N, 0, () => unit) + ring(N, 180 / N, () => `<circle cx="${C}" cy="${C - 100}" r="4"/><circle cx="${C + 9}" cy="${C - 112}" r="2.4"/>`);
    }
    case 'ruyi': {
      const y = C - 136;
      return ring(N, 0, () => ruyiUnit(C, y));
    }
    case 'tuanhua':
    default: {
      return (
        ring(N, 0, () => leaf(C, C - 140, 68, 23)) +
        ring(N, 180 / N, () => leaf(C, C - 152, 28, 9))
      );
    }
  }
}

/* 纸面“留白”小岛（在镂空里留一小块纸：鱼眼、蝶身、梅花心、如意心） */
function mainIslands(motifId, N) {
  switch (motifId) {
    case 'shuangyu': {
      const y = C - 142;
      return ring(
        N,
        0,
        () =>
          `<circle cx="${nf(C - 24)}" cy="${nf(y - 4)}" r="5.2" fill="#fff"/>` +
          `<circle cx="${nf(C - 6)}" cy="${nf(y + 1)}" r="2.4" fill="#fff"/>` +
          `<circle cx="${nf(C + 6)}" cy="${nf(y - 3)}" r="2.4" fill="#fff"/>`,
      );
    }
    case 'hudie': {
      const y = C - 140;
      const half =
        `<ellipse cx="${nf(C)}" cy="${nf(y + 3)}" rx="4.6" ry="18" fill="#fff"/>` +
        `<path d="M${nf(C - 3)},${nf(y - 17)} C${nf(C - 10)},${nf(y - 27)} ${nf(C - 18)},${nf(y - 33)} ${nf(C - 27)},${nf(y - 35)}" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round"/>` +
        `<circle cx="${nf(C - 30)}" cy="${nf(y - 16)}" r="3.4" fill="#fff"/><circle cx="${nf(C - 24)}" cy="${nf(y + 17)}" r="2.8" fill="#fff"/>`;
      return ring(N, 0, () => half + `<g transform="translate(${2 * C},0) scale(-1,1)">${half}</g>`);
    }
    case 'meihua':
      return ring(N, 0, () => `<circle cx="${C}" cy="${C - 140}" r="6.6" fill="#fff"/>`);
    case 'ruyi':
      return ring(N, 0, () => `<circle cx="${C}" cy="${C - 140}" r="6" fill="#fff"/>`);
    default:
      return '';
  }
}

/* 纸面金彩细节（只在 mask 白色区域显示） */
function mainDecor(motifId, N) {
  switch (motifId) {
    case 'shuangyu': {
      const y = C - 142;
      return ring(
        N,
        0,
        () =>
          `<circle cx="${nf(C - 24)}" cy="${nf(y - 4)}" r="5.2" fill="${GOLD_LIGHT}"/>` +
          `<circle cx="${nf(C - 23.4)}" cy="${nf(y - 4)}" r="2.1" fill="${INK}"/>` +
          `<circle cx="${nf(C - 6)}" cy="${nf(y + 1)}" r="2.4" fill="${GOLD}"/>` +
          `<circle cx="${nf(C + 6)}" cy="${nf(y - 3)}" r="2.4" fill="${GOLD}"/>`,
      );
    }
    case 'hudie': {
      const y = C - 140;
      const half =
        `<ellipse cx="${nf(C)}" cy="${nf(y + 3)}" rx="3.6" ry="16" fill="${GOLD}"/>` +
        `<circle cx="${nf(C)}" cy="${nf(y - 8)}" r="1.7" fill="${INK}"/><circle cx="${nf(C)}" cy="${nf(y + 1)}" r="1.7" fill="${INK}"/><circle cx="${nf(C)}" cy="${nf(y + 10)}" r="1.7" fill="${INK}"/>` +
        `<path d="M${nf(C - 3)},${nf(y - 17)} C${nf(C - 10)},${nf(y - 27)} ${nf(C - 18)},${nf(y - 33)} ${nf(C - 27)},${nf(y - 35)}" fill="none" stroke="${GOLD}" stroke-width="2.6" stroke-linecap="round"/>` +
        `<circle cx="${nf(C - 30)}" cy="${nf(y - 16)}" r="3.4" fill="${GOLD}"/><circle cx="${nf(C - 24)}" cy="${nf(y + 17)}" r="2.8" fill="${GOLD}"/>`;
      return ring(N, 0, () => half + `<g transform="translate(${2 * C},0) scale(-1,1)">${half}</g>`);
    }
    case 'meihua':
      return ring(
        N,
        0,
        () =>
          `<circle cx="${C}" cy="${C - 140}" r="6.6" fill="${GOLD_LIGHT}"/>` +
          `<circle cx="${C}" cy="${C - 140}" r="2.8" fill="#b33325"/>` +
          `<circle cx="${C}" cy="${C - 146}" r="1.4" fill="${GOLD}"/><circle cx="${C - 5}" cy="${C - 138}" r="1.4" fill="${GOLD}"/><circle cx="${C + 5}" cy="${C - 138}" r="1.4" fill="${GOLD}"/>`,
      );
    case 'ruyi':
      return ring(
        N,
        0,
        () =>
          `<circle cx="${C}" cy="${C - 140}" r="6" fill="${GOLD_LIGHT}"/><circle cx="${C}" cy="${C - 140}" r="2.6" fill="#b33325"/>` +
          `<path d="M${C - 9},${C - 126} Q${C},${C - 134} ${C + 9},${C - 126}" fill="none" stroke="${GOLD}" stroke-width="2" opacity=".85"/>`,
      );
    case 'tuanhua':
      return ring(N, 180 / N, () => `<circle cx="${C}" cy="${C - 113}" r="2.6" fill="${GOLD}" opacity=".9"/>`);
    case 'lianhua':
      return ring(N, 180 / N, () => `<circle cx="${C}" cy="${C - 116}" r="2.4" fill="${GOLD}" opacity=".9"/>`);
    default:
      return '';
  }
}

/* 洒金：固定种子金箔点（每次生成一致） */
function flecks() {
  let seed = 20261219;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  let s = '';
  for (let i = 0; i < 34; i++) {
    const r = 26 + rnd() * 152;
    const deg = rnd() * 360;
    const [x, y] = pt(C, C, r, deg);
    const rad = 0.9 + rnd() * 1.7;
    s += `<circle cx="${nf(x)}" cy="${nf(y)}" r="${nf(rad)}" fill="${i % 3 === 0 ? '#f9e7bd' : '#e7bd6d'}" opacity="${i % 4 === 0 ? 0.9 : 0.62}"/>`;
  }
  for (let i = 0; i < 8; i++) {
    const r = 40 + rnd() * 130;
    const deg = rnd() * 360;
    const [x, y] = pt(C, C, r, deg);
    s += `<rect x="${nf(x - 1.7)}" y="${nf(y - 1.7)}" width="3.4" height="3.4" fill="#e8c27a" opacity=".75" transform="rotate(45 ${nf(x)} ${nf(y)})"/>`;
  }
  return s;
}

/* ------------------------------ 完整窗花 SVG ------------------------------ */
function flowerSvg({ paper, fold, motif, cuts, label } = {}) {
  const p = paper || PAPERS[0];
  const N = Number(fold) || 4;
  const m = motif || MOTIFS[0];
  const cut = Array.isArray(cuts) ? cuts : [true, true, true, true];
  const c1 = !!cut[0];
  const c2 = !!cut[1];
  const c3 = !!cut[2];
  const c4 = !!cut[3];
  const uid = 'w' + ++svgSeq;
  const base = basePath(N);

  let holes = '';
  if (c1) holes += centerCuts(m.id, N);
  if (c2) {
    holes += ring(N, 0, () => `<circle cx="${C}" cy="${C - 76}" r="6.2"/>`);
    holes += ring(N, 180 / N, () => `<circle cx="${C}" cy="${C - 95}" r="3.2"/>`);
  }
  if (c3) holes += mainCuts(m.id, N);
  if (c4) {
    holes += ring(N * 2, 90 / N, () => `<circle cx="${C}" cy="${C - 190}" r="7.6"/>`);
    holes += ring(N * 2, 90 / N, () => `<circle cx="${C}" cy="${C - 176}" r="3.4"/>`);
  }

  const islands = c3 ? mainIslands(m.id, N) : '';
  const decor = c3 ? mainDecor(m.id, N) : '';
  const gold = p.fleck
    ? `<g>${flecks()}</g><path d="${base}" fill="none" stroke="#e8c47c" stroke-width="2.6" opacity=".85"/>`
    : '';
  const aria = `${m.name}窗花 · ${p.name} · ${FOLD_BY_N[N]?.name || N + '折'}${c1 || c2 || c3 || c4 ? ' · 已剪 ' + cut.filter(Boolean).length + ' 刀' : ''}`;

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${V} ${V}" width="${V}" height="${V}" role="img" aria-label="${esc(label || aria)}" data-ws-svg="${esc(m.id)}">` +
    `<defs>` +
    `<mask id="m${uid}" maskUnits="userSpaceOnUse" x="0" y="0" width="${V}" height="${V}">` +
    `<rect width="${V}" height="${V}" fill="#000"/>` +
    `<path d="${base}" fill="#fff"/>` +
    `<g fill="#000">${holes}</g>` +
    `${islands ? `<g>${islands}</g>` : ''}` +
    `</mask>` +
    `<radialGradient id="g${uid}" cx="42%" cy="36%" r="74%">` +
    `<stop offset="0" stop-color="#fff" stop-opacity=".24"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".2"/>` +
    `</radialGradient>` +
    `</defs>` +
    `<g mask="url(#m${uid})">` +
    `<rect width="${V}" height="${V}" fill="${p.color}"/>` +
    `<rect width="${V}" height="${V}" fill="url(#g${uid})"/>` +
    `${gold}` +
    `<path d="${base}" fill="none" stroke="rgba(0,0,0,.16)" stroke-width="2"/>` +
    `${decor}` +
    `</g>` +
    `</svg>`
  );
}

/* 单张纸样（选纸舞台） */
function paperSampleSvg(paper) {
  const p = paper || PAPERS[0];
  const N = 4;
  const base = basePath(N);
  const uid = 'p' + ++svgSeq;
  const aria = `${p.name}纸样`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${V} ${V}" width="${V}" height="${V}" role="img" aria-label="${esc(aria)}">` +
    `<defs><radialGradient id="g${uid}" cx="42%" cy="36%" r="74%"><stop offset="0" stop-color="#fff" stop-opacity=".26"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".22"/></radialGradient></defs>` +
    `<path d="${base}" fill="${p.color}"/>` +
    `<path d="${base}" fill="url(#g${uid})"/>` +
    `${p.fleck ? `<g>${flecks()}</g><path d="${base}" fill="none" stroke="#e8c47c" stroke-width="2.6" opacity=".85"/>` : ''}` +
    `<path d="${base}" fill="none" stroke="rgba(0,0,0,.16)" stroke-width="2"/>` +
    `</svg>`
  );
}

/* 折纸扇形（第 2 / 4 步舞台，第 5 步展开前的小扇） */
function fanSvg(paper, fold) {
  const p = paper || PAPERS[0];
  const N = Number(fold) || 4;
  const half = 180 / N;
  const uid = 'f' + ++svgSeq;
  const a = pt(C, C, FAN_R, -half);
  const b = pt(C, C, FAN_R, half);
  const sector = `M${C},${C} L${nf(a[0])},${nf(a[1])} A${FAN_R},${FAN_R} 0 0 1 ${nf(b[0])},${nf(b[1])} Z`;
  const arc = (r) => {
    const p1 = pt(C, C, r, -half);
    const p2 = pt(C, C, r, half);
    return `M${nf(p1[0])},${nf(p1[1])} A${r},${r} 0 0 1 ${nf(p2[0])},${nf(p2[1])}`;
  };
  // 扇形里的金箔点（限制在扇形内）
  let spark = '';
  if (p.fleck) {
    for (let i = 0; i < 10; i++) {
      const r = 44 + ((i * 37) % 118);
      const deg = (((i * 53) % 100) / 100 - 0.5) * 1.5 * half;
      const [x, y] = pt(C, C, r, deg);
      spark += `<circle cx="${nf(x)}" cy="${nf(y)}" r="${nf(1.2 + (i % 3) * 0.5)}" fill="#f6e0ac" opacity=".8"/>`;
    }
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${V} ${V}" width="${V}" height="${V}" role="img" aria-label="${esc(`${FOLD_BY_N[N]?.name || N + '折'}折叠后的扇形`)}">` +
    `<defs><radialGradient id="g${uid}" cx="42%" cy="36%" r="74%"><stop offset="0" stop-color="#fff" stop-opacity=".24"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".2"/></radialGradient></defs>` +
    // 展开前的整张纸虚线轮廓
    `<circle cx="${C}" cy="${C}" r="${FAN_R}" fill="none" stroke="rgba(139,90,43,.26)" stroke-width="1.6" stroke-dasharray="4 8"/>` +
    // 折线辅助
    `<path d="${arc(74)}" fill="none" stroke="rgba(255,246,232,.34)" stroke-width="1.4" stroke-dasharray="4 7"/>` +
    `<path d="${arc(122)}" fill="none" stroke="rgba(255,246,232,.34)" stroke-width="1.4" stroke-dasharray="4 7"/>` +
    `<path d="${arc(164)}" fill="none" stroke="rgba(255,246,232,.34)" stroke-width="1.4" stroke-dasharray="4 7"/>` +
    // 扇形纸
    `<path d="${sector}" fill="${p.color}"/>` +
    `<path d="${sector}" fill="url(#g${uid})"/>` +
    `${spark}` +
    // 折线（两条边）+ 中心引导线
    `<path d="M${C},${C} L${nf(a[0])},${nf(a[1])}" fill="none" stroke="rgba(255,246,232,.72)" stroke-width="2.2" stroke-dasharray="7 5"/>` +
    `<path d="M${C},${C} L${nf(b[0])},${nf(b[1])}" fill="none" stroke="rgba(255,246,232,.72)" stroke-width="2.2" stroke-dasharray="7 5"/>` +
    `<path d="M${C},${C - 16} L${C},${C - 172}" fill="none" stroke="rgba(255,246,232,.3)" stroke-width="1.2" stroke-dasharray="2 6"/>` +
    // 外弧
    `<path d="${sector}" fill="none" stroke="${p.deep}" stroke-width="2" opacity=".55"/>` +
    // 角度小弧 + 轴心
    `<path d="M${nf(pt(C, C, 46, -half)[0])},${nf(pt(C, C, 46, -half)[1])} A46,46 0 0 1 ${nf(pt(C, C, 46, half)[0])},${nf(pt(C, C, 46, half)[1])}" fill="none" stroke="${GOLD}" stroke-width="2.4" stroke-linecap="round"/>` +
    `<circle cx="${C}" cy="${C}" r="7" fill="${p.deep}" opacity=".75"/><circle cx="${C}" cy="${C}" r="3.2" fill="${GOLD_LIGHT}"/>` +
    `</svg>`
  );
}

/* 折数示意小图（折纸卡片） */
function foldDiagramSvg(fold, paper) {
  const p = paper || PAPERS[0];
  const N = Number(fold) || 4;
  const half = 180 / N;
  const cx = 50;
  const cy = 50;
  const r = 40;
  let sectors = '';
  for (let i = 0; i < N; i++) {
    const a0 = i * (360 / N) - half;
    const a1 = i * (360 / N) + half;
    const p0 = pt(cx, cy, r, a0);
    const p1 = pt(cx, cy, r, a1);
    const isTop = i === 0;
    sectors += `<path d="M${cx},${cy} L${nf(p0[0])},${nf(p0[1])} A${r},${r} 0 0 1 ${nf(p1[0])},${nf(p1[1])} Z" fill="${isTop ? p.color : 'rgba(139,90,43,.12)'}" stroke="rgba(139,90,43,.38)" stroke-width="1"/>`;
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100" aria-hidden="true" focusable="false">` +
    `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="rgba(139,90,43,.42)" stroke-width="1.4"/>` +
    `${sectors}` +
    `<circle cx="${cx}" cy="${cy}" r="2.6" fill="${p.deep}" opacity=".8"/>` +
    `</svg>`
  );
}

/* 第 4 步下剪点图形 */
function cutShapeSvg(i, done) {
  const cut = done
    ? `fill="#3a2b22" fill-opacity=".78" stroke="#f6e3bd" stroke-width="1.4"`
    : `fill="rgba(192,57,43,.08)" stroke="#8b5a2b" stroke-width="2" stroke-dasharray="3.6 3.2"`;
  let shape = '';
  if (i === 0) shape = `<circle cx="0" cy="0" r="12" ${cut}/>`;
  else if (i === 1) shape = `<circle cx="-7" cy="0" r="5.2" ${cut}/><circle cx="7" cy="0" r="5.2" ${cut}/>`;
  else if (i === 2) shape = `<path d="M0,-14 C8,-7 8,5 0,14 C-8,5 -8,-7 0,-14 Z" ${cut}/>`;
  else shape = `<path d="M0,-11 L12,9 L-12,9 Z" ${cut}/>`;
  return `<svg class="ws-cutpoint__shape" viewBox="-20 -20 40 40" width="40" height="40" aria-hidden="true" focusable="false">${shape}</svg>`;
}

/* ------------------------------ 模块 ------------------------------ */
export function createWorkshopModule(ctx) {
  const ctxObj = ctx || {};
  const icon = (name, size) => (typeof ctxObj.icon === 'function' ? ctxObj.icon(name, size || 16) : '');
  const play = (name) => {
    try {
      if (typeof ctxObj.playSfx === 'function') ctxObj.playSfx(name);
    } catch (err) {
      /* ignore */
    }
  };
  const toast = (msg, type) => {
    try {
      if (typeof ctxObj.toast === 'function') ctxObj.toast(msg, type || 'info');
    } catch (err) {
      /* ignore */
    }
  };
  const escFn = (s) => (typeof ctxObj.esc === 'function' ? ctxObj.esc(String(s == null ? '' : s)) : esc(s));
  const reduced = () => {
    try {
      if (typeof ctxObj.motionReduced === 'function') return !!ctxObj.motionReduced();
    } catch (err) {
      /* ignore */
    }
    return !!(document.body && document.body.classList.contains('pb-reduce-motion'));
  };

  function freshState(step = 1) {
    return {
      step,
      paperId: 'zhusha',
      fold: 4,
      motifId: 'tuanhua',
      cuts: [false, false, false, false],
      name: '',
      nameTouched: false,
      savedId: '',
      savedSig: '',
      savedName: '',
    };
  }
  let st = freshState(1);
  let page = null;
  let bodyEl = null;
  let stageEl = null;
  let panelEl = null;
  let stepperEl = null;
  let offState = null;
  let timers = new Set();
  let keyHandler = null;
  let mounted = false;

  const paper = () => PAPER_BY_ID[st.paperId] || PAPERS[0];
  const foldDef = () => FOLD_BY_N[st.fold] || FOLD_BY_N[4];
  const motif = () => MOTIF_BY_ID[st.motifId] || MOTIFS[0];
  const cutCount = () => st.cuts.reduce((n, v) => n + (v ? 1 : 0), 0);
  const defaultName = () => `${motif().name}·${paper().short}`;
  const cleanName = (v) =>
    String(v == null ? '' : v)
      .replace(/[\u0000-\u001f\u007f]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 24);
  function currentName() {
    return cleanName(st.name) || defaultName();
  }
  function signature() {
    return [st.paperId, st.fold, st.motifId, st.cuts.map((c) => (c ? '1' : '0')).join(''), currentName()].join('|');
  }
  function isSaved() {
    return !!(st.savedId && st.savedSig && st.savedSig === signature());
  }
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
  function myFlowers() {
    try {
      if (typeof ctxObj.getOwnedFlowers === 'function') {
        const list = ctxObj.getOwnedFlowers();
        if (Array.isArray(list)) return list;
      }
    } catch (err) {
      /* ignore */
    }
    try {
      return ctxObj.state && Array.isArray(ctxObj.state.ownedFlowers) ? ctxObj.state.ownedFlowers : [];
    } catch (err) {
      return [];
    }
  }
  function addTimer(fn, ms) {
    const id = window.setTimeout(() => {
      timers.delete(id);
      try {
        fn();
      } catch (err) {
        console.error('[workshop] timer error:', err);
      }
    }, ms);
    timers.add(id);
    return id;
  }
  function clearTimers() {
    timers.forEach((id) => window.clearTimeout(id));
    timers.clear();
  }
  function buildSvg(opts = {}) {
    const useAll = !!opts.allCuts;
    const cuts = useAll ? [true, true, true, true] : st.cuts.slice();
    return flowerSvg({ paper: paper(), fold: st.fold, motif: motif(), cuts });
  }
  function buildDataUrl() {
    return svgToDataUrl(buildSvg());
  }
  function setRootData() {
    if (!page) return;
    page.dataset.wsStep = String(st.step);
    page.dataset.wsCuts = String(cutCount());
    page.dataset.wsSaved = isSaved() ? '1' : '0';
  }
  function syncOwned() {
    if (!page) return;
    const n = ownedCount();
    page.querySelectorAll('[data-ws-owned-count]').forEach((el) => {
      el.textContent = String(n);
    });
  }

  /* ------------------------------ 渲染：公共片段 ------------------------------ */
  function stepperHtml() {
    return STEP_LABELS.map((lab, i) => {
      const n = i + 1;
      const cls = n === st.step ? 'is-current' : n < st.step ? 'is-done' : '';
      const state = n === st.step ? 'step' : n < st.step ? 'done' : 'todo';
      return (
        `<li class="ws-step ${cls}" data-ws-stepnav="${n}" ${n === st.step ? 'aria-current="step"' : ''}>` +
        `<span class="ws-step__no" aria-hidden="true">${n < st.step ? '✓' : n}</span>` +
        `<span class="ws-step__label">${escFn(lab)}</span>` +
        `<span class="ws-sr">${state === 'step' ? '（当前步骤）' : state === 'done' ? '（已完成）' : ''}</span>` +
        `</li>`
      );
    }).join('');
  }

  function stageWrap(caption, inner, extraClass = '') {
    void caption;
    return `<div class="ws-stage__inner ${extraClass}">${inner}</div>`;
  }

  /* ------------------------------ 渲染：各步舞台 ------------------------------ */
  function isInkCombo() {
    return st.paperId === 'songyan' && Number(st.fold) === 8 && st.motifId === 'shuangyu';
  }
  function inkSeal() {
    return isInkCombo() ? `<span class="ws-ink-seal" title="松烟墨 · 八折 · 双鱼">藏</span>` : '';
  }

  function stageForStep() {
    const p = paper();
    const m = motif();
    switch (st.step) {
      case 1:
        return stageWrap(
          '',
          `<div class="ws-paper-stage">` +
            `<div class="ws-paper-big ws-paper-big--${p.id}">${paperSampleSvg(p)}</div>` +
            `</div>`,
        );
      case 2:
        return stageWrap(
          '',
          `<div class="ws-fold-stage">` +
            `<div class="ws-fan-box">${fanSvg(p, st.fold)}</div>` +
            `</div>`,
        );
      case 3: {
        const preview = flowerSvg({ paper: p, fold: st.fold, motif: m, cuts: [true, true, true, true] });
        return stageWrap(
          '',
          `<div class="ws-sample-stage">` +
            `<div class="ws-flower-box">${preview}</div>` +
            `</div>`,
        );
      }
      case 4:
        return stageWrap(
          '',
          `<div class="ws-cut-stage">` +
            `<div class="ws-fan-wrap" data-ws-fan>` +
            `${fanSvg(p, st.fold)}` +
            cutButtonsHtml() +
            `</div>` +
            `</div>`,
        );
      case 5: {
        const svg = buildSvg();
        const dataUrl = svgToDataUrl(svg);
        const isRed = reduced();
        return stageWrap(
          '',
          `<div class="ws-unfold ${isRed ? 'is-static' : ''}" data-ws-unfold-stage>` +
            `<div class="ws-unfold__fan">${fanSvg(p, st.fold)}</div>` +
            `<div class="ws-unfold__result"><img data-ws-result src="${escFn(dataUrl)}" alt="${escFn(`${currentName()}：${m.name}窗花，${p.name}，${foldDef().name}，已剪 ${cutCount()} 刀`)}" draggable="false" /></div>` +
            `</div>` +
            `<div class="ws-result-cap"><b>${escFn(currentName())}</b>${inkSeal()}</div>`,
        );
      }
      case 6:
      default: {
        const svg = buildSvg();
        const dataUrl = svgToDataUrl(svg);
        return stageWrap(
          '',
          `<div class="ws-final-stage">` +
            `<div class="ws-flower-box ws-flower-box--final"><img data-ws-result src="${escFn(dataUrl)}" alt="${escFn(`${currentName()}：${m.name}窗花，${p.name}，${foldDef().name}`)}" draggable="false" /></div>` +
            `<div class="ws-result-cap"><b data-ws-name-preview>${escFn(currentName())}</b>${inkSeal()}</div>` +
            `</div>`,
        );
      }
    }
  }

  /* ------------------------------ 渲染：各步面板 ------------------------------ */
  function choiceBtn(attr, value, active, inner, extra = '') {
    return (
      `<button type="button" class="ws-choice ${active ? 'is-selected' : ''} ${extra}" ${attr}="${escFn(value)}" aria-pressed="${active ? 'true' : 'false'}">` +
      inner +
      // 选中角标
      `<span class="ws-choice__tick" aria-hidden="true">${active ? '✓' : ''}</span>` +
      `</button>`
    );
  }

  function panelForStep() {
    const f = foldDef();
    const m = motif();
    const c = cutCount();
    switch (st.step) {
      case 1: {
        const cards = PAPERS.map((x) =>
          choiceBtn(
            'data-ws-paper',
            x.id,
            st.paperId === x.id,
            `<span class="ws-paper-swatch ws-paper-swatch--${x.id}">${paperSampleSvg(x)}</span>` +
              `<span class="ws-choice__body"><span class="ws-choice__name">${escFn(x.name)}</span></span>`,
            'ws-choice--paper',
          ),
        ).join('');
        return (
          `<h2 class="ws-panel__title" id="ws-step-title" tabindex="-1">${STEP_TITLES[0]}</h2>` +
          `<div class="ws-grid ws-grid--paper" role="group" aria-label="选择纸色">${cards}</div>` +
          `<div class="ws-actions"><button type="button" class="pb-btn pb-btn--primary ws-btn ws-btn--primary" data-ws-next>下一步：折纸 ${icon('arrowRight', 16)}</button></div>`
        );
      }
      case 2: {
        const cards = FOLDS.map((x) =>
          choiceBtn(
            'data-ws-fold',
            x.n,
            st.fold === x.n,
            `<span class="ws-fold-thumb">${foldDiagramSvg(x.n, paper())}</span>` +
              `<span class="ws-choice__body"><span class="ws-choice__name">${escFn(x.name)} <small>${escFn(x.angle)}</small></span></span>`,
            'ws-choice--fold',
          ),
        ).join('');
        return (
          `<h2 class="ws-panel__title" id="ws-step-title" tabindex="-1">${STEP_TITLES[1]}</h2>` +
          `<div class="ws-grid ws-grid--fold" role="group" aria-label="选择折数">${cards}</div>` +
          `<div class="ws-actions">` +
          `<button type="button" class="pb-btn pb-btn--ghost ws-btn" data-ws-prev>${icon('back', 15)} 上一步</button>` +
          `<button type="button" class="pb-btn pb-btn--primary ws-btn ws-btn--primary" data-ws-next>下一步：画样 ${icon('arrowRight', 16)}</button>` +
          `</div>`
        );
      }
      case 3: {
        const cards = MOTIFS.map((x) => {
          const mini = flowerSvg({ paper: paper(), fold: 4, motif: x, cuts: [true, true, true, true], label: `${x.name}纹样` });
          return choiceBtn(
            'data-ws-motif',
            x.id,
            st.motifId === x.id,
            `<span class="ws-motif__thumb">${mini}</span>` +
              `<span class="ws-choice__body"><span class="ws-choice__name">${escFn(x.name)}</span><span class="ws-choice__meaning">${escFn(x.meaning)}</span></span>`,
            'ws-choice--motif',
          );
        }).join('');
        return (
          `<h2 class="ws-panel__title" id="ws-step-title" tabindex="-1">${STEP_TITLES[2]}</h2>` +
          `<div class="ws-grid ws-grid--motif" role="group" aria-label="选择纹样">${cards}</div>` +
          `<div class="ws-actions">` +
          `<button type="button" class="pb-btn pb-btn--ghost ws-btn" data-ws-prev>${icon('back', 15)} 上一步</button>` +
          `<button type="button" class="pb-btn pb-btn--primary ws-btn ws-btn--primary" data-ws-next>下一步：落剪 ${icon('arrowRight', 16)}</button>` +
          `</div>`
        );
      }
      case 4: {
        const rows = CUT_DEFS.map((d, i) => {
          const done = !!st.cuts[i];
          const name = i === 2 ? `${d.name} · ${m.cutName}` : d.name;
          return (
            `<li class="ws-cutrow ${done ? 'is-done' : ''}" data-ws-cutrow="${i}">` +
            `<span class="ws-cutrow__no" aria-hidden="true">${done ? '✓' : i + 1}</span>` +
            `<span class="ws-cutrow__body"><b>${escFn(name)}</b></span>` +
            `<span class="ws-cutrow__state">${done ? '已剪' : '待剪'}</span>` +
            `</li>`
          );
        }).join('');
        const enough = c >= 3;
        return (
          `<h2 class="ws-panel__title" id="ws-step-title" tabindex="-1">${STEP_TITLES[3]}</h2>` +
          `<div class="ws-cut-hud">` +
          `<div class="ws-cut-progress" role="status" aria-live="polite"><b data-ws-cut-count>已剪 ${c} / 4 刀</b></div>` +
          `<div class="ws-cut-bar" aria-hidden="true"><i style="width:${(c / 4) * 100}%"></i></div>` +
          `</div>` +
          `<ul class="ws-cutrows" aria-label="四刀对应纹饰">${rows}</ul>` +
          `<div class="ws-actions">` +
          `<button type="button" class="pb-btn pb-btn--ghost ws-btn" data-ws-prev>${icon('back', 15)} 上一步</button>` +
          `<button type="button" class="pb-btn pb-btn--primary ws-btn ws-btn--primary ws-unfold-btn" data-ws-unfold ${enough ? '' : 'disabled'} aria-disabled="${enough ? 'false' : 'true'}">${enough ? '展开窗花' : `展开窗花（还差 ${3 - c} 刀）`} ${icon('arrowRight', 16)}</button>` +
          `</div>`
        );
      }
      case 5:
        return (
          `<h2 class="ws-panel__title" id="ws-step-title" tabindex="-1">${STEP_TITLES[4]}</h2>` +
          summaryHtml() +
          `<div class="ws-actions">` +
          `<button type="button" class="pb-btn pb-btn--ghost ws-btn" data-ws-prev>${icon('back', 15)} 返回落剪</button>` +
          `<button type="button" class="pb-btn pb-btn--primary ws-btn ws-btn--primary" data-ws-next>下一步：落成 ${icon('arrowRight', 16)}</button>` +
          `</div>`
        );
      case 6:
      default: {
        const saved = isSaved();
        const name = currentName();
        const own = ownedCount();
        return (
          `<h2 class="ws-panel__title" id="ws-step-title" tabindex="-1">${STEP_TITLES[5]}</h2>` +
          `<div class="ws-field">` +
          `<label class="ws-field__label" for="wsNameInput">窗花名字</label>` +
          `<div class="ws-field__row">` +
          `<input id="wsNameInput" class="ws-input" type="text" data-ws-name maxlength="24" value="${escFn(name)}" placeholder="${escFn(defaultName())}" autocomplete="off" spellcheck="false" ${saved ? 'disabled' : ''} />` +
          `<span class="ws-count" data-ws-name-count>${Array.from(name).length} / 24</span>` +
          `</div>` +
          `</div>` +
          summaryHtml() +
          `<div class="ws-saved-note ${saved ? 'is-on' : ''}" data-ws-saved-note role="status">${saved ? `${icon('check', 15)} 已保存到「我的窗花」${own ? `（共 ${own} 张）` : ''}` : ''}</div>` +
          `<div class="ws-actions ws-actions--final">` +
          `<button type="button" class="pb-btn pb-btn--primary ws-btn ws-btn--primary ws-save-btn" data-ws-save ${saved ? 'disabled aria-disabled="true"' : ''}>${saved ? `${icon('check', 16)} 已保存到我的窗花` : `${icon('heart', 16)} 保存到我的窗花`}</button>` +
          `<button type="button" class="pb-btn pb-btn--ghost ws-btn ws-house-btn" data-ws-house>${icon('house', 16)} 去我的房子贴窗花</button>` +
          `<div class="ws-actions__sub">` +
          `<button type="button" class="pb-btn pb-btn--ghost ws-btn ws-btn--sm" data-ws-prev>${icon('back', 14)} 上一步</button>` +
          `<button type="button" class="pb-btn pb-btn--ghost ws-btn ws-btn--sm" data-ws-again>${icon('redo', 14)} 再做一张</button>` +
          `<button type="button" class="pb-btn pb-btn--ghost ws-btn ws-btn--sm" data-ws-export="svg">${icon('download', 14)} 导出 SVG</button>` +
          `<button type="button" class="pb-btn pb-btn--ghost ws-btn ws-btn--sm" data-ws-export="png">${icon('download', 14)} 导出 PNG</button>` +
          `</div>` +
          `</div>`
        );
      }
    }
  }

  function summaryHtml() {
    const p = paper();
    const f = foldDef();
    const m = motif();
    const c = cutCount();
    const rows = [
      ['纸', `${p.name}`],
      ['折', `${f.name} · ${f.angle}`],
      ['纹样', `${m.name} · ${m.meaning}`],
      ['落剪', `已剪 ${c} / 4 刀`],
    ];
    return (
      `<dl class="ws-summary">` +
      rows.map(([k, v]) => `<div class="ws-summary__row"><dt>${escFn(k)}</dt><dd>${escFn(v)}</dd></div>`).join('') +
      `</dl>`
    );
  }

  function cutButtonsHtml() {
    return CUT_DEFS.map((d, i) => {
      const done = !!st.cuts[i];
      const top = ((C - CUT_RADII[i]) / V) * 100;
      const name = i === 2 ? `${d.name} · ${motif().cutName}` : d.name;
      return (
        `<button type="button" class="ws-cutpoint ${done ? 'is-cut' : ''}" data-ws-cut="${i}" data-ws-cutpoint="${i}" style="left:50%;top:${nf(top)}%" ` +
        `aria-label="第 ${i + 1} 刀 · ${escFn(name)}${done ? '（已剪）' : '（点击或按 Enter 下剪）'}" ${done ? 'disabled' : ''}>` +
        `${cutShapeSvg(i, done)}` +
        `<span class="ws-cutpoint__no ${done ? 'ws-cutpoint__no--done' : ''}" aria-hidden="true">${done ? '✓' : i + 1}</span>` +
        `</button>`
      );
    }).join('');
  }

  /* ------------------------------ 渲染总入口 ------------------------------ */
  function renderStep(opts = {}) {
    if (!page || !bodyEl || !stageEl || !panelEl || !stepperEl) return;
    setRootData();
    if (st.step >= 5 && isInkCombo() && ctx && typeof ctx.unlockEgg === 'function') {
      try { ctx.unlockEgg('songyan'); } catch (err) { /* ignore */ }
    }
    stepperEl.innerHTML = stepperHtml();
    stageEl.innerHTML = stageForStep();
    panelEl.innerHTML = panelForStep();
    syncOwned();
    // 第 5 步：进入时播放展开动画（尊重 reduced-motion）
    if (st.step === 5) {
      const u = stageEl.querySelector('[data-ws-unfold-stage]');
      if (u && !reduced()) {
        u.classList.remove('is-anim');
        // 下一帧加类，确保从初始状态开始播放
        window.requestAnimationFrame(() => {
          if (u.isConnected) u.classList.add('is-anim');
        });
        play('unfold');
      } else {
        play('unfold');
      }
    }
    if (!opts.keepFocus) {
      const h = panelEl.querySelector('#ws-step-title');
      if (h && typeof h.focus === 'function') {
        try {
          h.focus({ preventScroll: true });
        } catch (err) {
          /* ignore */
        }
      }
    }
    // 更新分步滚动到顶部
    if (bodyEl) bodyEl.scrollTop = 0;
  }

  /* ------------------------------ 状态变更 ------------------------------ */
  function invalidateIfChanged() {
    // signature 不匹配时 isSaved() 自然为 false；这里只同步根 data 与提示
    setRootData();
  }
  function selectPaper(id) {
    if (!PAPER_BY_ID[id] || st.paperId === id) return;
    st.paperId = id;
    if (!st.nameTouched) st.name = defaultName();
    play('click');
    invalidateIfChanged();
    renderStep();
  }
  function selectFold(n) {
    const f = Number(n);
    if (!FOLD_BY_N[f] || st.fold === f) return;
    st.fold = f;
    if (!st.nameTouched) st.name = defaultName();
    play('click');
    invalidateIfChanged();
    renderStep();
  }
  function selectMotif(id) {
    if (!MOTIF_BY_ID[id] || st.motifId === id) return;
    st.motifId = id;
    if (!st.nameTouched) st.name = defaultName();
    play('click');
    invalidateIfChanged();
    renderStep();
  }
  function goStep(n, opts = {}) {
    const next = Math.max(1, Math.min(6, Number(n) || 1));
    const from = st.step;
    st.step = next;
    if (next === 6) {
      if (!st.nameTouched || !st.name) {
        st.name = defaultName();
      }
    }
    if (!opts.silent) play('click');
    renderStep();
    void from;
  }
  function resetFlow() {
    st = freshState(1);
    clearTimers();
    play('click');
    renderStep();
  }

  /* 下剪：允许任意未剪点；每点对应一层纹饰；至少 3 刀才可展开 */
  function cutAt(i, opts = {}) {
    const idx = Number(i);
    if (!Number.isFinite(idx) || idx < 0 || idx > 3) return false;
    if (st.step !== 4 || st.cuts[idx]) return false;
    st.cuts[idx] = true;
    if (!st.nameTouched) st.name = defaultName();
    play('cut');
    if (cutCount() === 3) play('success');
    setRootData();
    if (opts.fromKey) {
      // 键盘 1–4：整步重渲染后聚焦下一个可剪点或展开按钮
      renderStep({ keepFocus: true });
      focusNextCutOrUnfold();
    } else {
      updateCutUI();
      if (opts.focus !== false) focusNextCutOrUnfold();
    }
    return true;
  }
  function focusNextCutOrUnfold() {
    if (!page) return;
    const next = page.querySelector('.ws-cutpoint:not(.is-cut):not([disabled])');
    if (next) {
      try {
        next.focus({ preventScroll: true });
      } catch (err) {
        /* ignore */
      }
      return;
    }
    const unfold = page.querySelector('[data-ws-unfold]');
    if (unfold && !unfold.disabled) {
      try {
        unfold.focus({ preventScroll: true });
      } catch (err) {
        /* ignore */
      }
    }
  }
  function updateCutUI() {
    if (!page || st.step !== 4) return;
    const c = cutCount();
    const m = motif();
    // 下剪点按钮
    page.querySelectorAll('.ws-cutpoint').forEach((btn) => {
      const i = Number(btn.dataset.wsCut);
      const done = !!st.cuts[i];
      btn.classList.toggle('is-cut', done);
      btn.disabled = done;
      const name = i === 2 ? `${CUT_DEFS[i].name} · ${m.cutName}` : CUT_DEFS[i].name;
      btn.setAttribute('aria-label', `第 ${i + 1} 刀 · ${name}${done ? '（已剪）' : '（点击或按 Enter 下剪）'}`);
      btn.innerHTML = `${cutShapeSvg(i, done)}<span class="ws-cutpoint__no ${done ? 'ws-cutpoint__no--done' : ''}" aria-hidden="true">${done ? '✓' : i + 1}</span>`;
      if (done && !btn.dataset.anim) {
        btn.dataset.anim = '1';
        btn.classList.remove('just-cut');
        // 重启动画
        void btn.offsetWidth;
        btn.classList.add('just-cut');
      }
    });
    // 进度
    page.querySelectorAll('[data-ws-cut-count]').forEach((el) => {
      el.textContent = `已剪 ${c} / 4 刀`;
    });
    const bar = page.querySelector('.ws-cut-bar i');
    if (bar) bar.style.width = `${(c / 4) * 100}%`;
    // 行状态
    page.querySelectorAll('[data-ws-cutrow]').forEach((row) => {
      const i = Number(row.dataset.wsCutrow);
      const done = !!st.cuts[i];
      row.classList.toggle('is-done', done);
      const no = row.querySelector('.ws-cutrow__no');
      const state = row.querySelector('.ws-cutrow__state');
      if (no) no.textContent = done ? '✓' : String(i + 1);
      if (state) state.textContent = done ? '已剪' : '待剪';
    });
    // 展开按钮
    const unfold = page.querySelector('[data-ws-unfold]');
    if (unfold) {
      unfold.disabled = c < 3;
      unfold.setAttribute('aria-disabled', c < 3 ? 'true' : 'false');
      unfold.innerHTML = `${c >= 3 ? '展开窗花' : `展开窗花（还差 ${3 - c} 刀）`} ${icon('arrowRight', 16)}`;
    }
    // 舞台说明
    const cap = stageEl && stageEl.querySelector('.ws-stage__cap');
    if (cap) cap.textContent = `落剪 · ${foldDef().name}扇形（${foldDef().angle}） · 已剪 ${c} / 4 刀`;
    syncOwned();
  }

  /* 保存 */
  function saveCurrent() {
    if (isSaved()) {
      const list = myFlowers();
      const found = list.find((f) => f.id === st.savedId);
      return { ok: true, entry: found || null, already: true };
    }
    const name = currentName();
    st.name = name;
    const p = paper();
    const m = motif();
    const svg = buildSvg();
    const image = svgToDataUrl(svg);
    const list = myFlowers();
    let id = '';
    for (let attempt = 0; attempt < 6; attempt++) {
      id = `ws_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
      if (!list.some((f) => f && f.id === id)) break;
    }
    const meta = {
      workshop: true,
      paper: p.id,
      paperName: p.name,
      fold: st.fold,
      motif: m.id,
      motifName: m.name,
      meaning: m.meaning,
      cuts: cutCount(),
      cutLayers: st.cuts.map((x) => !!x),
      name,
    };
    try {
      const entry =
        typeof ctxObj.addOwnedFlower === 'function'
          ? ctxObj.addOwnedFlower({ id, source: 'made', name, image, meta })
          : null;
      const verify = myFlowers().find((f) => f && f.id === id);
      if (!entry || !verify) throw new Error('addOwnedFlower returned empty');
      if (typeof verify.image !== 'string' || !verify.image.startsWith('data:image/')) throw new Error('bad image');
      st.savedId = id;
      st.savedSig = signature();
      st.savedName = name;
      st.name = name;
      st.nameTouched = true;
      syncOwned();
      setRootData();
      syncSavedUI();
      return { ok: true, entry: verify, already: false };
    } catch (err) {
      console.error('[workshop] 保存失败：', err);
      return { ok: false, error: err };
    }
  }
  function doSaveClick() {
    if (isSaved()) {
      play('click');
      return;
    }
    const res = saveCurrent();
    if (res.ok) {
      play('success');
      toast('已保存到我的窗花', 'success');
      syncSavedUI();
      // 焦点：保存按钮已禁用，移到「去我的房子」或标题
      const houseBtn = page && page.querySelector('[data-ws-house]');
      if (houseBtn) {
        try {
          houseBtn.focus({ preventScroll: true });
        } catch (err) {
          /* ignore */
        }
      }
      // 更新名字预览
      const np = page && page.querySelector('[data-ws-name-preview]');
      if (np) np.textContent = currentName();
    } else {
      play('error');
      toast('保存失败，请再试一次', 'error');
    }
  }
  function syncSavedUI() {
    if (!page || st.step !== 6) return;
    const saved = isSaved();
    const own = ownedCount();
    const saveBtn = page.querySelector('[data-ws-save]');
    const input = page.querySelector('[data-ws-name]');
    const note = page.querySelector('[data-ws-saved-note]');
    if (saveBtn) {
      saveBtn.disabled = saved;
      saveBtn.setAttribute('aria-disabled', saved ? 'true' : 'false');
      saveBtn.innerHTML = saved ? `${icon('check', 16)} 已保存到我的窗花` : `${icon('heart', 16)} 保存到我的窗花`;
    }
    if (input) input.disabled = saved;
    if (note) {
      note.classList.toggle('is-on', saved);
      note.innerHTML = saved ? `${icon('check', 15)} 已保存到「我的窗花」${own ? `（现在共 ${own} 张）` : ''}` : '';
    }
    syncOwned();
    setRootData();
  }
  function doHouseClick() {
    play('click');
    let res = { ok: true, already: true };
    if (!isSaved()) res = saveCurrent();
    if (!res.ok) {
      play('error');
      toast('保存失败，先别去房子，请再试一次', 'error');
      return;
    }
    if (!res.already) {
      play('success');
      toast('已保存到我的窗花', 'success');
    }
    toast('去我的房子，点窗位就能贴', 'info');
    try {
      if (typeof ctxObj.go === 'function') {
        ctxObj.go('#/house');
      } else {
        window.location.hash = '#/house';
      }
    } catch (err) {
      console.error('[workshop] 跳转我的房子失败：', err);
    }
  }

  /* ------------------------------ 导出（SVG / PNG） ------------------------------ */
  let lastExport = null;
  async function exportFile(kind, opts = {}) {
    const k = kind === 'png' ? 'png' : 'svg';
    const name = currentName();
    const safe = safeFileName(name);
    const svg = buildSvg();
    if (k === 'svg') {
      const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
      const filename = `窗花-${safe}.svg`;
      const downloaded = opts.download === false ? false : triggerDownload(blob, filename);
      lastExport = { kind: 'svg', name, filename, size: blob.size, downloaded };
      return { ok: true, ...lastExport };
    }
    const blob = await svgToPngBlob(svg, 960);
    if (!blob) {
      lastExport = { kind: 'png', name, ok: false };
      return { ok: false, kind: 'png', name };
    }
    const filename = `窗花-${safe}.png`;
    const downloaded = opts.download === false ? false : triggerDownload(blob, filename);
    lastExport = { kind: 'png', name, filename, size: blob.size, downloaded };
    return { ok: true, ...lastExport };
  }
  async function doExportClick(kind) {
    play('click');
    const res = await exportFile(kind);
    if (res.ok) {
      play('success');
      toast(`已导出「${res.filename}」`, 'success');
    } else {
      play('error');
      toast('导出失败，请再试一次', 'error');
    }
    return res;
  }

  /* ------------------------------ 载入待重做（来自「我的窗花」重新制作） ------------------------------ */
  function consumeRedo() {
    const pr = ctxObj.state && ctxObj.state.pendingRedo;
    if (!pr || pr.context !== 'workshop' || typeof pr.flowerId !== 'string' || !pr.flowerId) return false;
    const f = myFlowers().find((x) => x && x.id === pr.flowerId);
    const meta = f && f.meta && typeof f.meta === 'object' ? f.meta : null;
    let ok = false;
    if (f && f.source === 'made' && meta && meta.workshop === true) {
      const pid = PAPER_BY_ID[meta.paper] ? meta.paper : (PAPERS.find((x) => x.name === meta.paperName) || PAPERS[0]).id;
      const fold = FOLD_BY_N[Number(meta.fold)] ? Number(meta.fold) : 4;
      const mid = MOTIF_BY_ID[meta.motif] ? meta.motif : (MOTIFS.find((x) => x.name === meta.motifName) || MOTIFS[0]).id;
      let cuts;
      if (Array.isArray(meta.cutLayers) && meta.cutLayers.length === 4) cuts = meta.cutLayers.map((v) => !!v);
      else {
        const n = Math.max(0, Math.min(4, Number(meta.cuts) || 0));
        cuts = [0, 1, 2, 3].map((i) => i < n);
      }
      const nm = cleanName(f.name || meta.name || '');
      st = freshState(6);
      st.paperId = pid;
      st.fold = fold;
      st.motifId = mid;
      st.cuts = cuts;
      st.name = nm || defaultName();
      st.nameTouched = !!nm;
      ok = true;
    }
    try {
      if (typeof ctxObj.update === 'function') {
        ctxObj.update((s) => {
          if (s && s.pendingRedo && s.pendingRedo.flowerId === pr.flowerId && s.pendingRedo.context === 'workshop') s.pendingRedo = null;
        });
      } else if (ctxObj.state && ctxObj.state.pendingRedo) {
        ctxObj.state.pendingRedo = null;
      }
    } catch (err) {
      /* ignore */
    }
    return ok;
  }
  function onStateEvent() {
    if (!page) return;
    syncOwned();
  }

  /* ------------------------------ 事件 ------------------------------ */
  function onClick(e) {
    const t = e.target && e.target.closest ? e.target.closest('button, [data-ws-back]') : null;
    if (!t || !page || !page.contains(t)) return;
    // 顶部返回
    if (t.hasAttribute('data-ws-back')) {
      play('click');
      try {
        if (typeof ctxObj.go === 'function') ctxObj.go('#/home');
        else window.location.hash = '#/home';
      } catch (err) {
        console.error('[workshop] 返回主界面失败：', err);
      }
      return;
    }
    // 选纸 / 折 / 纹样
    if (t.dataset.wsPaper) {
      selectPaper(t.dataset.wsPaper);
      return;
    }
    if (t.dataset.wsFold) {
      selectFold(t.dataset.wsFold);
      return;
    }
    if (t.dataset.wsMotif) {
      selectMotif(t.dataset.wsMotif);
      return;
    }
    // 下剪点
    if (t.hasAttribute('data-ws-cut')) {
      cutAt(t.dataset.wsCut);
      return;
    }
    // 下一步
    if (t.hasAttribute('data-ws-next')) {
      if (st.step >= 1 && st.step <= 5) goStep(st.step + 1);
      return;
    }
    // 上一步
    if (t.hasAttribute('data-ws-prev')) {
      if (st.step > 1) goStep(st.step - 1);
      return;
    }
    // 展开
    if (t.hasAttribute('data-ws-unfold')) {
      if (cutCount() >= 3) {
        play('click');
        goStep(5, { silent: true });
      }
      return;
    }
    // 保存
    if (t.hasAttribute('data-ws-save')) {
      doSaveClick();
      return;
    }
    // 去我的房子
    if (t.hasAttribute('data-ws-house')) {
      doHouseClick();
      return;
    }
    // 再做一张
    if (t.hasAttribute('data-ws-again')) {
      resetFlow();
      return;
    }
    // 导出 SVG / PNG
    if (t.hasAttribute('data-ws-export')) {
      doExportClick(t.getAttribute('data-ws-export') === 'png' ? 'png' : 'svg');
      return;
    }
  }

  function onInput(e) {
    const t = e.target;
    if (!t || !t.matches || !t.matches('[data-ws-name]')) return;
    if (isSaved()) return;
    const raw = String(t.value || '').slice(0, 24);
    // 不立刻 trim，保留输入中的空格；长度按字符计
    st.name = raw;
    st.nameTouched = true;
    const cnt = page && page.querySelector('[data-ws-name-count]');
    if (cnt) cnt.textContent = `${Array.from(raw).length} / 24`;
    const np = page && page.querySelector('[data-ws-name-preview]');
    if (np) np.textContent = cleanName(raw) || defaultName();
    setRootData();
  }
  function onBlur(e) {
    const t = e.target;
    if (!t || !t.matches || !t.matches('[data-ws-name]')) return;
    if (isSaved()) return;
    const cleaned = cleanName(t.value);
    // 清掉首尾空格/控制字符，但保留用户输入；为空则回落默认名
    st.name = cleaned || defaultName();
    if (!cleaned) st.nameTouched = false;
    t.value = st.name;
    const cnt = page && page.querySelector('[data-ws-name-count]');
    if (cnt) cnt.textContent = `${Array.from(st.name).length} / 24`;
    const np = page && page.querySelector('[data-ws-name-preview]');
    if (np) np.textContent = st.name;
    setRootData();
  }
  function onKeyDown(e) {
    if (!page || st.step !== 4) return;
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    const map = { '1': 0, '2': 1, '3': 2, '4': 3 };
    if (Object.prototype.hasOwnProperty.call(map, e.key)) {
      const idx = map[e.key];
      if (!st.cuts[idx]) {
        e.preventDefault();
        cutAt(idx, { fromKey: true });
      }
    }
  }

  /* ------------------------------ 生命周期 ------------------------------ */
  function mount(root, params, route) {
    const host = root && root.nodeType === 1 ? root : document.getElementById('screen') || document.body;
    st = freshState(1);
    st.name = defaultName();
    mounted = true;
    page = document.createElement('div');
    page.className = 'workshop';
    page.dataset.wsStep = '1';
    page.dataset.wsCuts = '0';
    page.dataset.wsSaved = '0';
    page.innerHTML =
      `<header class="ws-topbar">` +
      `<button type="button" class="pb-btn pb-btn--ghost pb-btn--sm ws-back" data-ws-back aria-label="返回主界面">${icon('back', 17) || '←'}<span class="ws-back__label">返回主界面</span></button>` +
      `<div class="ws-title"><h1 class="ws-title__h1">做一张窗花</h1></div>` +
      `<div class="ws-topbar__meta"><span class="ws-owned" title="已经保存的窗花数量">我的窗花 <b data-ws-owned-count>${ownedCount()}</b></span></div>` +
      `</header>` +
      `<ol class="ws-steps" aria-label="制作步骤">${stepperHtml()}</ol>` +
      `<main class="ws-body pb-scroll">` +
      `<div class="ws-layout">` +
      `<section class="ws-stage" aria-label="纸样与窗花预览">` +
      `<div class="ws-stage__art" data-ws-stage></div>` +
      `</section>` +
      `<section class="ws-panel" aria-label="当前步骤操作">` +
      `<div class="ws-panel__inner" data-ws-panel></div>` +
      `</section>` +
      `</div>` +
      `</main>`;
    host.appendChild(page);
    bodyEl = page.querySelector('.ws-body');
    stageEl = page.querySelector('[data-ws-stage]');
    panelEl = page.querySelector('[data-ws-panel]');
    stepperEl = page.querySelector('.ws-steps');
    page.addEventListener('click', onClick);
    page.addEventListener('input', onInput);
    page.addEventListener('focusout', onBlur);
    document.addEventListener('keydown', onKeyDown);
    keyHandler = onKeyDown;
    try {
      if (typeof ctxObj.on === 'function') offState = ctxObj.on('state', onStateEvent);
    } catch (err) {
      offState = null;
    }
    if (consumeRedo()) toast('已载入，保存为新窗花', 'info');
    renderStep();
    // 调试接口
    window.__workshop = {
      getState() {
        return {
          step: st.step,
          paper: st.paperId,
          paperName: paper().name,
          fold: st.fold,
          motif: st.motifId,
          motifName: motif().name,
          cuts: st.cuts.slice(),
          cutCount: cutCount(),
          name: currentName(),
          defaultName: defaultName(),
          saved: isSaved(),
          savedId: st.savedId || null,
          ownedCount: ownedCount(),
          canUnfold: cutCount() >= 3,
        };
      },
      buildSvg() {
        return buildSvg();
      },
      buildDataUrl() {
        return buildDataUrl();
      },
      goStep(n) {
        if (page) goStep(n, { silent: true });
      },
      reset() {
        if (page) resetFlow();
      },
      exportFile(kind, exportOpts) {
        return exportFile(kind, exportOpts);
      },
      lastExport() {
        return lastExport ? { ...lastExport } : null;
      },
    };
    void params;
    void route;
  }

  function unmount() {
    mounted = false;
    clearTimers();
    try {
      if (typeof offState === 'function') offState();
    } catch (err) {
      /* ignore */
    }
    offState = null;
    if (keyHandler) {
      document.removeEventListener('keydown', keyHandler);
      keyHandler = null;
    }
    if (page) {
      page.removeEventListener('click', onClick);
      page.removeEventListener('input', onInput);
      page.removeEventListener('focusout', onBlur);
      if (page.parentNode) page.parentNode.removeChild(page);
    }
    page = null;
    bodyEl = null;
    stageEl = null;
    panelEl = null;
    stepperEl = null;
  }

  return { mount, unmount };
}
