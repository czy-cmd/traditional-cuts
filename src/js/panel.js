/* ==========================================================================
   纸上生花 · 「我的窗花」面板（craft 维护）
   导出：createFlowerPanelController(ctx)
   控制器：{ open(opts), close(reason?), refresh(), isOpen(), destroy() }
   - open/close 不依赖 this，可直接解构；close 幂等；isOpen 返回布尔
   - 挂载：#pb-flower-panel-root（不存在则自建 fixed 层挂 body，z-index 7800；
     低于 confirm 9500 / 设置 8100 / toast 9000，高于裁剪预览 7900）
   - view 模式：卡片放大预览；自制可导出 SVG / 重新制作 / 删除；选择的不可删
   - select 模式：点击卡片即 onSelect(flower) 并关闭；高亮 selectedId；不显示删除/重做/导出
   依赖：ctx（CONTRACT.md §2），无外部依赖。
   ========================================================================== */

const PANEL_HOST_ID = 'pb-flower-panel-root';
const PANEL_Z = '7800';

/* ------------------------------ 小工具 ------------------------------ */
function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function cleanName(value) {
  return String(value == null ? '' : value)
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24);
}

function safeFileName(name) {
  const s = String(name == null ? '' : name)
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24);
  return s || '我的窗花';
}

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

/* data URL → SVG 字符串（仅自制窗花可导出） */
function svgFromDataUrl(image) {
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

/* Blob 下载（file:// 下也可用）；文件名含窗花名称 */
function downloadSvgFile(svg, name) {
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

const CN_NUM = { 2: '二', 4: '四', 6: '六', 8: '八' };
const FONT_NAMES = { kai: '楷体', li: '隶书', song: '宋体', hei: '黑体' };

/* 与 cut.js 的 meta 结构保持一致；这里只做展示用摘要，容错旧数据 */
function describeMadeMeta(rawMeta) {
  const m = rawMeta && typeof rawMeta === 'object' ? rawMeta : {};
  if (m.mode === 'special') {
    const special = m.special === '喜' ? '喜' : '福';
    let base;
    if (special === '福') base = '福字窗花';
    else if (m.variant === 'dan') base = '喜字窗花';
    else if (m.variant === 'shuang') base = '双喜窗花';
    else if (m.font === 'dan') base = '喜字窗花';
    else if (m.font === 'shuang') base = '双喜窗花';
    else base = '喜字窗花';
    let fontKey = m.font;
    if (fontKey === 'dan' || fontKey === 'shuang' || !fontKey) fontKey = 'song';
    const parts = [base, FONT_NAMES[fontKey] || '宋体'];
    const placed = Array.isArray(m.placed) ? m.placed.length : 0;
    if (placed) parts.push(`${placed} 处纹样`);
    return parts.join(' · ');
  }
  const folds = [2, 4, 6, 8].includes(Number(m.folds)) ? Number(m.folds) : 4;
  const placed = Array.isArray(m.placed) ? m.placed.length : 0;
  return `${CN_NUM[folds]}折团花 · ${placed} 处镂空`;
}

/* ==========================================================================
   createFlowerPanelController(ctx)
   ========================================================================== */
export function createFlowerPanelController(ctx) {
  const ctxObj = ctx || {};
  const icon = makeIcon(ctxObj);
  const sfx = makeSfx(ctxObj);
  const toast = makeToast(ctxObj);

  const p = {
    isOpen: false,
    opts: null,
    layer: null,
    host: null,
    ownHost: null,
    detailId: null,
    detailOpenerId: null,
    lastFocus: null,
    mutating: false,
    deleting: false,
  };

  /* ------------------------------ 数据读取 ------------------------------ */
  function stateList() {
    try {
      return ctxObj.state && Array.isArray(ctxObj.state.ownedFlowers) ? ctxObj.state.ownedFlowers : [];
    } catch (err) {
      return [];
    }
  }

  function catalogList() {
    try {
      return Array.isArray(ctxObj.catalog) ? ctxObj.catalog : [];
    } catch (err) {
      return [];
    }
  }

  /** 拥有窗花合并数组；优先 ctx.getOwnedFlowers()，缺失时用 state + catalog 兜底 */
  function allFlowers() {
    let list = null;
    try {
      if (typeof ctxObj.getOwnedFlowers === 'function') list = ctxObj.getOwnedFlowers();
    } catch (err) {
      list = null;
    }
    if (!Array.isArray(list)) {
      list = [];
      const cat = catalogList();
      for (const o of stateList()) {
        if (!o || !o.id) continue;
        if (o.source === 'chosen') {
          const c = cat.find((x) => x && x.id === o.id);
          if (c) list.push({ ...c, source: 'chosen' });
        } else if (o.source === 'made') {
          list.push({
            id: o.id,
            name: o.name || '我的窗花',
            image: o.image || '',
            source: 'made',
            meaning: '自制',
            region: '',
            desc: '亲手剪出的窗花。',
            meta: o.meta || {},
          });
        }
      }
    }
    return list.filter((f) => f && typeof f.id === 'string' && f.id);
  }

  function applyFilter(all) {
    const filter = p.opts && typeof p.opts.filter === 'function' ? p.opts.filter : null;
    if (!filter) return all;
    try {
      return all.filter((f) => {
        try {
          return !!filter(f);
        } catch (err) {
          return false;
        }
      });
    } catch (err) {
      console.error('[纸上生花] 窗花筛选出错：', err);
      return all;
    }
  }

  function visibleFlowers(all) {
    return applyFilter(Array.isArray(all) ? all : allFlowers());
  }

  function findVisible(id) {
    if (!id) return null;
    const all = allFlowers();
    return visibleFlowers(all).find((f) => f.id === id) || all.find((f) => f.id === id) || null;
  }

  /* ------------------------------ 挂载层 ------------------------------ */
  function ensureLayer() {
    if (p.layer && p.layer.isConnected) return p.layer;
    let host = document.getElementById(PANEL_HOST_ID);
    if (!host) {
      host = document.createElement('div');
      host.id = PANEL_HOST_ID;
      host.className = 'panel-host';
      // 自建兜底容器：固定层 + 低于 confirm/settings/toast；关闭时宿主 pointer-events:none 不挡页面
      host.style.cssText = `position:fixed;inset:0;z-index:${PANEL_Z};pointer-events:none;`;
      (document.body || document.documentElement).appendChild(host);
      p.ownHost = host;
    }
    let layer = host.querySelector(':scope > .panel-layer');
    if (!layer) {
      layer = document.createElement('div');
      layer.className = 'panel-layer';
      layer.hidden = true;
      layer.style.pointerEvents = 'auto';
      host.appendChild(layer);
      layer.addEventListener('click', onLayerClick);
    }
    p.host = host;
    p.layer = layer;
    return layer;
  }

  /* ------------------------------ 关闭/打开 ------------------------------ */
  function getOtherModalOpen() {
    try {
      const list = document.querySelectorAll('.pb-modal-backdrop, .ov-backdrop');
      for (const el of list) {
        if (p.layer && p.layer.contains(el)) continue;
        const cs = window.getComputedStyle(el);
        if (cs.display !== 'none' && cs.visibility !== 'hidden' && !el.hidden) return true;
      }
    } catch (err) {
      /* ignore */
    }
    return false;
  }

  function focusTarget(el) {
    if (!el || typeof el.focus !== 'function') return;
    try {
      el.focus({ preventScroll: true });
    } catch (err) {
      try {
        el.focus();
      } catch (e2) {
        /* ignore */
      }
    }
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function' && document.activeElement !== el) {
      window.requestAnimationFrame(() => {
        if (el.isConnected && document.activeElement !== el) {
          try {
            el.focus({ preventScroll: true });
          } catch (err) {
            /* ignore */
          }
        }
      });
    }
  }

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
    if (!p.isOpen || !p.layer) return;
    // 若上层还有 confirm / 设置弹层，让它们处理键盘（面板保持打开）
    if (getOtherModalOpen()) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (p.detailId) closeDetail();
      else api.close('esc');
      return;
    }
    if (e.key === 'Tab') {
      const container = p.detailId ? p.layer.querySelector('.panel-detail__card') : p.layer.querySelector('.panel-dialog');
      trapFocus(e, container);
    }
  }

  function bindDocKeys() {
    if (typeof document === 'undefined') return;
    document.addEventListener('keydown', onDocKeydown, true);
  }

  function unbindDocKeys() {
    if (typeof document === 'undefined') return;
    document.removeEventListener('keydown', onDocKeydown, true);
  }

  function normalizeOpts(raw) {
    let o = raw;
    if (typeof o === 'string') o = { mode: o };
    if (!o || typeof o !== 'object') o = {};
    return {
      mode: o.mode === 'select' ? 'select' : 'view',
      filter: typeof o.filter === 'function' ? o.filter : null,
      selectedId: o.selectedId != null ? String(o.selectedId) : null,
      onSelect: typeof o.onSelect === 'function' ? o.onSelect : null,
      onClose: typeof o.onClose === 'function' ? o.onClose : null,
      title: typeof o.title === 'string' && o.title.trim() ? o.title.trim().slice(0, 24) : '',
      context: o.context === 'loop' ? 'loop' : o.context === 'house' ? 'house' : 'cut',
    };
  }

  function open(rawOpts) {
    const opts = normalizeOpts(rawOpts);
    if (!p.isOpen) {
      const active = typeof document !== 'undefined' ? document.activeElement : null;
      p.lastFocus = active && active !== document.body && typeof active.focus === 'function' ? active : null;
    }
    p.isOpen = true;
    p.opts = opts;
    p.detailId = null;
    p.detailOpenerId = null;
    ensureLayer();
    bindDocKeys();
    render({ focus: true });
    return api;
  }

  function close(reason) {
    const wasOpen = p.isOpen;
    p.isOpen = false;
    p.detailId = null;
    p.detailOpenerId = null;
    unbindDocKeys();
    if (p.layer) {
      p.layer.hidden = true;
      p.layer.classList.remove('is-open');
      p.layer.innerHTML = '';
    }
    const prev = p.lastFocus;
    p.lastFocus = null;
    const opts = p.opts;
    p.opts = null;
    if (!wasOpen) return;
    if (prev && prev.isConnected && typeof prev.focus === 'function') {
      try {
        prev.focus({ preventScroll: true });
      } catch (err) {
        /* ignore */
      }
    }
    try {
      if (opts && typeof opts.onClose === 'function') opts.onClose(reason || 'close');
    } catch (err) {
      console.error('[纸上生花] 面板 onClose 出错：', err);
    }
    try {
      if (typeof window !== 'undefined' && typeof window.CustomEvent === 'function') {
        window.dispatchEvent(new CustomEvent('pb:panel-closed', { detail: { reason: reason || 'close', mode: opts ? opts.mode : 'view' } }));
      }
    } catch (err) {
      /* ignore */
    }
  }

  /* ------------------------------ 渲染：卡片 / 详情 / 空状态 ------------------------------ */
  function tagFor(f) {
    return f.source === 'made'
      ? '<span class="pb-tag pb-tag--red panel-tag">自制的</span>'
      : '<span class="pb-tag panel-tag">选择的</span>';
  }

  function thumbFor(f) {
    const made = f.source === 'made';
    const img = typeof f.image === 'string' ? f.image : '';
    const cls = made ? 'panel-card__thumb--made' : 'panel-card__thumb--chosen';
    const fallback = `<span class="panel-card__noimg" aria-hidden="true">${icon('scissors', 30) || '✂'}</span>`;
    return (
      `<span class="panel-card__thumb ${cls}">` +
      (img ? `<img src="${esc(img)}" alt="窗花：${esc(f.name || '未命名')}" draggable="false">` : fallback) +
      `</span>`
    );
  }

  function cardView(f) {
    const made = f.source === 'made';
    const name = f.name || '未命名窗花';
    const actions = made
      ? `<div class="panel-card__actions">` +
        `<button type="button" class="panel-act" data-panel-action="export" data-id="${esc(f.id)}" aria-label="导出 SVG：${esc(name)}">导出 SVG</button>` +
        `<button type="button" class="panel-act" data-panel-action="redo" data-id="${esc(f.id)}" aria-label="重新制作：${esc(name)}">重新制作</button>` +
        `<button type="button" class="panel-act panel-act--danger" data-panel-action="delete" data-id="${esc(f.id)}" aria-label="删除：${esc(name)}">删除</button>` +
        `</div>`
      : `<div class="panel-card__note">${icon('lock', 12) || ''}<span>选择的窗花不可删除</span></div>`;
    return (
      `<article class="panel-card${made ? ' panel-card--made' : ' panel-card--chosen'}" data-flower-id="${esc(f.id)}">` +
      `<button type="button" class="panel-card__open" data-panel-action="preview" data-id="${esc(f.id)}" aria-label="放大预览：${esc(name)}">` +
      thumbFor(f) +
      `<span class="panel-card__info"><span class="panel-card__name pb-serif">${esc(name)}</span><span class="panel-card__tags">${tagFor(f)}</span></span>` +
      `</button>` +
      actions +
      `</article>`
    );
  }

  function cardSelect(f, selected) {
    const name = f.name || '未命名窗花';
    const made = f.source === 'made';
    return (
      `<button type="button" class="panel-card panel-card--select ${made ? 'panel-card--made' : 'panel-card--chosen'}${selected ? ' is-selected' : ''}" data-flower-id="${esc(f.id)}" data-panel-action="select" data-id="${esc(f.id)}" aria-pressed="${selected ? 'true' : 'false'}" aria-label="${selected ? '已选中，再次点击确认' : '选择窗花'}：${esc(name)}">` +
      thumbFor(f) +
      `<span class="panel-card__info"><span class="panel-card__name pb-serif">${esc(name)}</span><span class="panel-card__tags">${tagFor(f)}${selected ? `<span class="panel-card__picked">${icon('check', 12) || '✓'}<span>当前选择</span></span>` : ''}</span></span>` +
      (selected ? `<span class="panel-card__check" aria-hidden="true">${icon('check', 16) || '✓'}</span>` : '') +
      `</button>`
    );
  }

  function emptyView() {
    const opts = p.opts || {};
    const sel = opts.mode === 'select';
    const filtered = !!opts.filter;
    const sub = sel
      ? filtered
        ? '当前条件下没有可选的窗花。可以先去「自由裁剪」剪一张，或回到主循环挑选喜欢的窗花。'
        : '可以先去「自由裁剪」亲手剪一张，或回到主循环挑选喜欢的窗花。'
      : '去「自由裁剪」剪一张喜欢的窗花，或从主循环的「选窗花」里带一张回来。';
    return (
      `<div class="panel-empty">` +
      `<div class="panel-empty__art" aria-hidden="true"><span class="panel-empty__ring"></span>${icon('scissors', 40) || '✂'}</div>` +
      `<p class="panel-empty__text pb-serif">还没有窗花，去选择或裁剪一个吧。</p>` +
      `<p class="panel-empty__sub">${esc(sub)}</p>` +
      `<div class="panel-empty__actions">` +
      `<button type="button" class="pb-btn pb-btn--primary" data-panel-action="go-cut">${icon('scissors', 16) || ''}<span>去自由裁剪</span></button>` +
      `<button type="button" class="pb-btn pb-btn--ghost" data-panel-action="close">${icon('close', 16) || ''}<span>关闭</span></button>` +
      `</div>` +
      `</div>`
    );
  }

  function detailView(f) {
    const made = f.source === 'made';
    const name = f.name || '未命名窗花';
    let body = '';
    if (made) {
      body = `<p class="panel-detail__desc">这是你亲手剪出的窗花，已收进「我的窗花」。可以导出 SVG、重新制作，也可以贴到「我的房子」的窗上。</p>`;
    } else {
      const bits = [];
      if (f.meaning && f.meaning !== '自制') bits.push(`<p class="panel-detail__fact"><span class="panel-detail__fact-k">寓意</span><span>${esc(f.meaning)}</span></p>`);
      if (f.region) bits.push(`<p class="panel-detail__fact"><span class="panel-detail__fact-k">常见地区</span><span>${esc(f.region)}</span></p>`);
      if (f.desc) bits.push(`<p class="panel-detail__desc">${esc(f.desc)}</p>`);
      if (!bits.length) bits.push(`<p class="panel-detail__desc">这是从窗花图册里选中的窗花，可一直用于贴窗。</p>`);
      body = bits.join('');
    }
    const summary = made ? describeMadeMeta(f.meta) : '';
    const metaTag = summary ? `<span class="pb-tag panel-tag panel-tag--soft">${esc(summary)}</span>` : '';
    let actions;
    if (made) {
      actions =
        `<button type="button" class="pb-btn pb-btn--primary panel-detail__btn" data-panel-action="export" data-id="${esc(f.id)}">${icon('download', 16) || ''}<span>导出 SVG</span></button>` +
        `<button type="button" class="pb-btn pb-btn--ghost panel-detail__btn" data-panel-action="redo" data-id="${esc(f.id)}">${icon('edit', 16) || ''}<span>重新制作</span></button>` +
        `<button type="button" class="pb-btn pb-btn--danger panel-detail__btn" data-panel-action="delete" data-id="${esc(f.id)}">${icon('trash', 16) || ''}<span>删除</span></button>` +
        `<button type="button" class="pb-btn pb-btn--ghost panel-detail__btn panel-detail__btn--done" data-panel-action="close-detail"><span>关闭</span></button>`;
    } else {
      actions =
        `<p class="panel-detail__locked">${icon('lock', 14) || ''}<span>选择的窗花不可删除，可一直用于贴窗。</span></p>` +
        `<button type="button" class="pb-btn pb-btn--primary panel-detail__btn" data-panel-action="close-detail"><span>关闭</span></button>`;
    }
    const imgHtml = f.image
      ? `<img class="panel-detail__img" src="${esc(f.image)}" alt="窗花：${esc(name)}" draggable="false">`
      : `<span class="panel-card__noimg" aria-hidden="true">${icon('scissors', 36) || '✂'}</span>`;
    return (
      `<div class="panel-detail" role="dialog" aria-modal="true" aria-labelledby="panel-detail-title">` +
      `<div class="panel-detail__backdrop" data-panel-action="close-detail" aria-hidden="true"></div>` +
      `<div class="panel-detail__card${made ? ' is-made' : ' is-chosen'}" tabindex="-1">` +
      `<button type="button" class="pb-icon-btn panel-detail__close" data-panel-action="close-detail" aria-label="关闭放大预览">${icon('close', 20) || '×'}</button>` +
      `<div class="panel-detail__window${made ? ' panel-detail__window--made' : ' panel-detail__window--chosen'}"><div class="panel-detail__frame">${imgHtml}</div></div>` +
      `<div class="panel-detail__info">` +
      `<p class="pb-eyebrow">${made ? '自制窗花' : '选择的窗花'}</p>` +
      `<h3 class="panel-detail__title pb-serif" id="panel-detail-title">${esc(name)}</h3>` +
      `<div class="panel-detail__tags">${tagFor(f)}${metaTag}</div>` +
      body +
      `<div class="panel-detail__actions">${actions}</div>` +
      `</div>` +
      `</div>` +
      `</div>`
    );
  }

  function render(o = {}) {
    const layer = p.layer;
    if (!layer || !p.isOpen || !p.opts) return;
    const opts = p.opts;
    const mode = opts.mode;
    const all = allFlowers();
    const list = visibleFlowers(all);
    if (p.detailId && !list.some((f) => f.id === p.detailId)) {
      p.detailId = null;
      p.detailOpenerId = null;
    }
    const countChosen = all.filter((f) => f.source === 'chosen').length;
    const countMade = all.filter((f) => f.source === 'made').length;
    const title = opts.title || (mode === 'select' ? '选择窗花' : '我的窗花');
    let sub;
    if (mode === 'select') {
      sub = list.length ? `${list.length} 张可选 · 点击卡片即可选中并返回` : '暂无可选的窗花';
    } else {
      sub = all.length ? `共 ${all.length} 张 · 选择的 ${countChosen} 张 · 自制的 ${countMade} 张` : '还没有收藏';
    }
    let grid = '';
    if (list.length) {
      grid =
        `<div class="panel-grid">` +
        list.map((f) => (mode === 'select' ? cardSelect(f, opts.selectedId === f.id) : cardView(f))).join('') +
        `</div>`;
    } else {
      grid = emptyView();
    }
    const footHint =
      mode === 'select' ? '点击一张窗花即选中并返回；按 Esc 可取消。' : '自制窗花可导出 SVG、重新制作或删除；选择的窗花不可删除。';
    const detail = p.detailId ? detailView(list.find((f) => f.id === p.detailId)) : '';
    layer.innerHTML =
      `<div class="panel-backdrop" data-panel-action="close" aria-hidden="true"></div>` +
      `<section class="panel-dialog" role="dialog" aria-modal="true" aria-labelledby="panel-title" tabindex="-1">` +
      `<header class="panel-head">` +
      `<div class="panel-head__text">` +
      `<p class="pb-eyebrow">${mode === 'select' ? '纸上生花 · 选一张窗花' : '纸上生花 · 窗花册'}</p>` +
      `<h2 class="panel-title pb-serif" id="panel-title">${esc(title)}</h2>` +
      `<p class="panel-sub">${esc(sub)}</p>` +
      `</div>` +
      `<button type="button" class="pb-icon-btn panel-close" data-panel-action="close" aria-label="${mode === 'select' ? '取消选择' : '关闭我的窗花'}">${icon('close', 20) || '×'}</button>` +
      `</header>` +
      `<div class="panel-body pb-scroll">${grid}</div>` +
      (list.length
        ? `<footer class="panel-foot">` +
          `<p class="panel-foot__hint">${icon('info', 14) || ''}<span>${esc(footHint)}</span></p>` +
          `<button type="button" class="pb-btn pb-btn--ghost pb-btn--sm panel-foot__close" data-panel-action="close">${mode === 'select' ? '取消' : '关闭'}</button>` +
          `</footer>`
        : '') +
      `</section>` +
      detail;
    layer.hidden = false;
    layer.classList.add('is-open');
    if (o.focus !== false) {
      let target = null;
      if (p.detailId) target = layer.querySelector('.panel-detail__close') || layer.querySelector('.panel-detail__card');
      else target = layer.querySelector('.panel-dialog');
      focusTarget(target);
    }
  }

  /* ------------------------------ 交互动作 ------------------------------ */
  function openDetail(id) {
    const f = findVisible(id);
    if (!f) return;
    p.detailId = f.id;
    p.detailOpenerId = f.id;
    render({ focus: true });
    sfx('click');
  }

  function closeDetail() {
    if (!p.detailId) return;
    const id = p.detailId;
    p.detailId = null;
    p.detailOpenerId = null;
    render({ focus: false });
    if (!p.layer) return;
    let target = null;
    const buttons = Array.from(p.layer.querySelectorAll('[data-panel-action="preview"]'));
    target = buttons.find((b) => b.dataset.id === id) || null;
    if (!target) target = p.layer.querySelector('.panel-dialog');
    focusTarget(target);
  }

  function chooseFlower(id) {
    const f = findVisible(id);
    if (!f) return;
    const onSelect = p.opts ? p.opts.onSelect : null;
    sfx('click');
    api.close('select');
    if (typeof onSelect === 'function') {
      try {
        onSelect(f);
      } catch (err) {
        console.error('[纸上生花] onSelect 处理出错：', err);
      }
    }
  }

  function redoFlower(id) {
    const f = findVisible(id);
    if (!f || f.source !== 'made') return;
    const context = p.opts ? p.opts.context : 'cut';
    const target = context === 'loop' ? 'loop' : 'free';
    sfx('click');
    api.close('redo');
    if (typeof ctxObj.requestRedo === 'function') {
      try {
        ctxObj.requestRedo(f.id, target);
        return;
      } catch (err) {
        console.error('[纸上生花] requestRedo 出错：', err);
      }
    }
    // 兜底：直接写 pendingRedo 并跳转
    try {
      if (typeof ctxObj.update === 'function') {
        ctxObj.update((s) => {
          s.pendingRedo = { flowerId: f.id, context: target };
        });
      }
    } catch (err) {
      console.error('[纸上生花] 写入 pendingRedo 失败：', err);
    }
    try {
      if (typeof ctxObj.go === 'function') ctxObj.go(target === 'loop' ? '#/learn/cut' : '#/cut');
    } catch (err) {
      /* ignore */
    }
  }

  function exportFlower(id) {
    const f = findVisible(id);
    if (!f) return;
    if (f.source !== 'made') {
      toast('选择的窗花是照片，没有可导出的 SVG 文件', 'info');
      return;
    }
    const svg = svgFromDataUrl(f.image);
    if (!svg) {
      sfx('error');
      toast('这张窗花没有可导出的 SVG 文件', 'error');
      return;
    }
    const name = cleanName(f.name) || '我的窗花';
    const ok = downloadSvgFile(svg, name);
    if (ok) {
      sfx('success');
      toast(`已导出「${name}」.svg`, 'success');
    } else {
      sfx('error');
      toast('导出没有成功，请再试一次', 'error');
    }
  }

  function confirmDialog(options) {
    try {
      if (typeof ctxObj.confirm === 'function') {
        const r = ctxObj.confirm(options);
        if (r && typeof r.then === 'function') return r.then((v) => !!v).catch(() => false);
        return Promise.resolve(!!r);
      }
    } catch (err) {
      console.error('[纸上生花] 确认弹层出错：', err);
    }
    try {
      return Promise.resolve(window.confirm(`${options.title}\n\n${options.message}`));
    } catch (err) {
      return Promise.resolve(false);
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

  async function deleteFlower(id) {
    if (p.deleting) return;
    const f = findVisible(id);
    if (!f) return;
    if (f.source !== 'made') {
      toast('选择的窗花不可删除', 'info');
      return;
    }
    const name = cleanName(f.name) || '未命名窗花';
    p.deleting = true;
    let ok = false;
    try {
      ok = await confirmDialog({
        title: '删除这张窗花？',
        message: `将删除自制窗花「${name}」，删除后无法恢复；它在本轮裁剪记录与房子里的贴花也会一并移除。`,
        okText: '删除',
        cancelText: '取消',
        danger: true,
      });
    } finally {
      p.deleting = false;
    }
    if (!ok || !p.isOpen) return;
    // 二次确认仍然存在（可能刚被别处删除）
    if (!allFlowers().some((x) => x.id === id)) {
      if (p.detailId === id) {
        p.detailId = null;
        p.detailOpenerId = null;
      }
      render({ focus: true });
      return;
    }
    p.mutating = true;
    let removed = false;
    try {
      if (typeof ctxObj.removeOwnedFlower === 'function') {
        removed = ctxObj.removeOwnedFlower(id) !== false;
      }
    } catch (err) {
      console.error('[纸上生花] 删除窗花失败：', err);
      removed = false;
    }
    if (!removed) {
      // 兜底：直接改 state（选择项不允许删除）
      try {
        if (typeof ctxObj.update === 'function' && typeof ctxObj.removeOwnedFlower !== 'function') {
          ctxObj.update((s) => {
            s.ownedFlowers = (s.ownedFlowers || []).filter((x) => x.id !== id);
            if (s.mainLoop && Array.isArray(s.mainLoop.madeFlowers)) s.mainLoop.madeFlowers = s.mainLoop.madeFlowers.filter((fid) => fid !== id);
            if (s.pendingRedo && s.pendingRedo.flowerId === id) s.pendingRedo = null;
          });
          removed = true;
        }
      } catch (err) {
        console.error('[纸上生花] 删除窗花兜底失败：', err);
      }
    }
    if (!removed) {
      p.mutating = false;
      sfx('error');
      toast('删除没有成功，请再试一次', 'error');
      render({ focus: true });
      return;
    }
    // 幂等：保证 mainLoop.madeFlowers 中已移除（core.removeOwnedFlower 已处理；兜底防旧版 core）
    try {
      const mf = ctxObj.state && ctxObj.state.mainLoop && ctxObj.state.mainLoop.madeFlowers;
      if (Array.isArray(mf) && mf.includes(id) && typeof ctxObj.update === 'function') {
        ctxObj.update((s) => {
          if (s.mainLoop && Array.isArray(s.mainLoop.madeFlowers)) s.mainLoop.madeFlowers = s.mainLoop.madeFlowers.filter((fid) => fid !== id);
        });
      }
    } catch (err) {
      /* ignore */
    }
    if (p.detailId === id) {
      p.detailId = null;
      p.detailOpenerId = null;
    }
    dispatchFlowersChanged({ type: 'delete', id });
    if (p.isOpen) render({ focus: true });
    p.mutating = false;
    sfx('remove');
    toast(`已删除「${name}」`, 'success');
  }

  function goCut() {
    api.close('go-cut');
    try {
      if (typeof ctxObj.go === 'function') {
        ctxObj.go('#/cut');
        return;
      }
      if (typeof ctxObj.goHome === 'function') ctxObj.goHome();
    } catch (err) {
      console.error('[纸上生花] 跳转自由裁剪失败：', err);
    }
  }

  function onLayerClick(e) {
    const el = e.target && e.target.closest ? e.target.closest('[data-panel-action]') : null;
    if (!el || !p.layer || !p.layer.contains(el)) return;
    const action = el.dataset.panelAction;
    const id = el.dataset.id || null;
    if (action === 'close') {
      api.close('close');
    } else if (action === 'close-detail') {
      closeDetail();
    } else if (action === 'preview') {
      openDetail(id);
    } else if (action === 'select') {
      chooseFlower(id);
    } else if (action === 'export') {
      exportFlower(id);
    } else if (action === 'redo') {
      redoFlower(id);
    } else if (action === 'delete') {
      deleteFlower(id);
    } else if (action === 'go-cut') {
      goCut();
    }
  }

  /* ------------------------------ 外部变化（其它入口增删窗花） ------------------------------ */
  function onExternalChange() {
    if (!p.isOpen || p.mutating) return;
    if (p.layer) render({ focus: true });
  }

  let offOwned = null;
  let offState = null;
  try {
    if (typeof ctxObj.on === 'function') offOwned = ctxObj.on('owned-changed', onExternalChange);
  } catch (err) {
    offOwned = null;
  }
  try {
    if (typeof ctxObj.on === 'function') offState = ctxObj.on('state', onExternalChange);
  } catch (err) {
    offState = null;
  }
  try {
    if (typeof window !== 'undefined') window.addEventListener('pb:flowers-changed', onExternalChange);
  } catch (err) {
    /* ignore */
  }

  /* ------------------------------ 控制器接口 ------------------------------ */
  function refresh() {
    if (p.isOpen && p.layer) render({ focus: false });
  }

  function isOpen() {
    return !!p.isOpen;
  }

  function getState() {
    if (!p.isOpen || !p.opts) return { open: false, mode: null, detailId: null, list: [], all: 0, selectedId: null };
    const all = allFlowers();
    return {
      open: true,
      mode: p.opts.mode,
      context: p.opts.context,
      detailId: p.detailId,
      selectedId: p.opts.selectedId,
      list: visibleFlowers(all).map((f) => ({ id: f.id, name: f.name || '', source: f.source || '' })),
      all: all.length,
    };
  }

  function destroy() {
    api.close('destroy');
    try {
      if (typeof offOwned === 'function') offOwned();
    } catch (err) {
      /* ignore */
    }
    offOwned = null;
    try {
      if (typeof offState === 'function') offState();
    } catch (err) {
      /* ignore */
    }
    offState = null;
    try {
      if (typeof window !== 'undefined') window.removeEventListener('pb:flowers-changed', onExternalChange);
    } catch (err) {
      /* ignore */
    }
    if (p.layer) {
      p.layer.removeEventListener('click', onLayerClick);
      if (p.layer.parentNode) p.layer.parentNode.removeChild(p.layer);
      p.layer = null;
    }
    if (p.ownHost && p.ownHost.parentNode) p.ownHost.parentNode.removeChild(p.ownHost);
    p.ownHost = null;
    p.host = null;
  }

  const api = { open, close, refresh, isOpen, destroy, getState };

  // 兜底：若 app 尚未把 openFlowerPanel/closeFlowerPanel 挂到 ctx，则自动挂上（core 已有则不动）
  try {
    if (typeof ctxObj.openFlowerPanel !== 'function') ctxObj.openFlowerPanel = (opts) => api.open(opts);
    if (typeof ctxObj.closeFlowerPanel !== 'function') ctxObj.closeFlowerPanel = () => api.close();
  } catch (err) {
    /* ignore */
  }

  return api;
}
