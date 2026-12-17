/* ==========================================================================
   纸上生花 · 我的房子（#/house）
   --------------------------------------------------------------------------
   全屏 3D 雨夜四合院 + 窗位挂载点：
   - 引擎：window.PaperBloomHouse3D.mount(container, options)（src/house3d/）
   - 状态：只通过 ctx 读写（ctx.getHouseSlots / addHouseSlot / placeFlowerInSlot …），
           不直接碰 localStorage
   - 交互：点空窗位 → 打开「我的窗花」选择面板；点已贴窗位 → 替换 / 取下 / 移除窗位；
           同一窗花可重复贴；添加/移除窗位；重置房子（二次确认）；贴满庆祝
   - 兜底：3D 加载中显示进度；WebGL 不可用 / 上下文丢失时显示降级卡片，可重试或返回
   ========================================================================== */

const FALLBACK_VIEWS = [
  { key: 'house', label: '全景' },
  { key: 'hall', label: '正房' },
  { key: 'east', label: '东厢' },
  { key: 'moon', label: '月洞门' },
  { key: 'overview', label: '鸟瞰' },
];

const VIEW_ICONS = {
  house: 'eye',
  hall: 'house',
  east: 'grid',
  moon: 'sparkle',
  overview: 'zoom',
};

/** 新增某个窗位后最适合查看它的视角 */
const VIEW_FOR_MOUNT = {
  hall_west: 'hall',
  hall_center: 'hall',
  hall_east: 'house',
  hall_study: 'house',
  hall_living: 'house',
  east_north: 'east',
  east_middle: 'east',
  east_south: 'east',
  moon_gate: 'moon',
};

const REASONS = {
  webgl: {
    icon: 'lock',
    title: '3D 场景暂时无法加载',
    text: '当前浏览器或设备未能启用 WebGL，雨夜四合院暂时无法显示。',
    tip: '可以点击「重新加载 3D」再试一次，或换用支持 WebGL 的浏览器（Chrome / Edge 等）。你的窗花与房子进度都已保存。',
  },
  context: {
    icon: 'info',
    title: '3D 场景暂时中断',
    text: '显卡渲染上下文意外丢失，可能是切换应用或内存不足导致的。',
    tip: '点击「重新加载 3D」即可恢复；你的窗花与房子进度都已保存。',
  },
  missing: {
    icon: 'info',
    title: '3D 引擎未能载入',
    text: '四合院 3D 场景脚本没有随页面一起载入，暂时无法显示。',
    tip: '请重新打开页面；如果你的窗花已经贴好，它们都保存在本机，不会丢失。',
  },
  unknown: {
    icon: 'info',
    title: '3D 场景加载遇到问题',
    text: '渲染雨夜四合院时出了点小状况。',
    tip: '点击「重新加载 3D」再试一次；你的窗花与房子进度都已保存。',
  },
};

function localEsc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function noop() {}

export function createHouseModule(ctx) {
  const esc = (s) => (typeof ctx.esc === 'function' ? ctx.esc(s) : localEsc(s));
  const ic = (name, size = 16) => (typeof ctx.icon === 'function' ? ctx.icon(name, size) : '');
  const sfx = (name) => {
    try {
      if (typeof ctx.playSfx === 'function') ctx.playSfx(name);
    } catch {
      /* ignore */
    }
  };
  const toast = (msg, type = 'info') => {
    try {
      if (typeof ctx.toast === 'function') ctx.toast(msg, type);
    } catch {
      /* ignore */
    }
  };
  const isReduced = () => {
    try {
      return typeof ctx.motionReduced === 'function' ? !!ctx.motionReduced() : false;
    } catch {
      return false;
    }
  };
  const isPanelOpen = () => {
    try {
      return !!document.querySelector('#pb-flower-panel-root .panel-layer.is-open');
    } catch {
      return false;
    }
  };
  const isConfirmOpen = () => {
    try {
      return !!document.querySelector('.pb-modal-backdrop');
    } catch {
      return false;
    }
  };

  /* ------------------------------ 状态读取 / 写入（只经 ctx） ------------------------------ */
  function getSlots() {
    let list = null;
    if (typeof ctx.getHouseSlots === 'function') list = ctx.getHouseSlots();
    if (!Array.isArray(list)) list = ctx.state && Array.isArray(ctx.state.houseSlots) ? ctx.state.houseSlots : [];
    return list.filter((s) => s && s.mountId).map((s) => ({ ...s }));
  }

  function getFlowers() {
    let list = [];
    try {
      if (typeof ctx.getOwnedFlowers === 'function') list = ctx.getOwnedFlowers() || [];
    } catch {
      list = [];
    }
    const map = {};
    for (const f of Array.isArray(list) ? list : []) {
      if (!f || f.id == null) continue;
      // 3D 贴花、标记圆钉、选中条统一使用透明底窗花图（window_f*.webp / 自制 SVG），
      // 避免在 3D 贴花正中央叠一张白底小照片；图鉴与面板仍由 core 使用原照片，互不影响。
      const decalImage = f.decalImage || f.windowImage || f.image || '';
      map[String(f.id)] = {
        id: String(f.id),
        name: f.name || '窗花',
        image: decalImage,
        ...(decalImage ? { decalImage } : {}),
      };
    }
    return map;
  }

  function getAvailableMounts() {
    try {
      if (typeof ctx.getAvailableMounts === 'function') return ctx.getAvailableMounts() || [];
    } catch {
      /* ignore */
    }
    const used = new Set(getSlots().map((s) => s.mountId));
    const all = (window.PaperBloomHouse3D && window.PaperBloomHouse3D.MOUNT_POINTS) || [];
    return all.filter((m) => !used.has(m.mountId));
  }

  function apiPlace(slotId, flowerId) {
    if (typeof ctx.placeFlowerInSlot === 'function') {
      const r = ctx.placeFlowerInSlot(slotId, flowerId || null);
      return r !== false;
    }
    const r = ctx.update((s) => {
      const t = (s.houseSlots || []).find((x) => x.id === slotId);
      if (!t) return false;
      t.flowerId = flowerId || null;
      return true;
    });
    return r !== false;
  }

  function apiRemoveFlower(slotId) {
    if (typeof ctx.removeFlowerFromSlot === 'function') return ctx.removeFlowerFromSlot(slotId) !== false;
    return apiPlace(slotId, null);
  }

  function apiAddSlot(mountId) {
    if (typeof ctx.addHouseSlot === 'function') return ctx.addHouseSlot(mountId);
    // 兜底：自行按 s<n> 递增生成 id
    const slots = getSlots();
    const used = new Set(slots.map((s) => s.mountId));
    const all = (window.PaperBloomHouse3D && window.PaperBloomHouse3D.MOUNT_POINTS) || [];
    const mount = all.find((m) => m.mountId === mountId && !used.has(m.mountId)) || all.find((m) => !used.has(m.mountId));
    if (!mount) return null;
    let maxN = 0;
    for (const s of slots) {
      const n = parseInt(String(s.id).replace(/[^0-9]/g, ''), 10);
      if (Number.isFinite(n) && n > maxN) maxN = n;
    }
    const slot = { id: 's' + (maxN + 1), mountId: mount.mountId, label: mount.label || mount.mountId, flowerId: null };
    ctx.update((s) => {
      s.houseSlots = s.houseSlots || [];
      s.houseSlots.push(slot);
    });
    return slot;
  }

  function apiRemoveSlot(slotId) {
    if (typeof ctx.removeHouseSlot === 'function') return ctx.removeHouseSlot(slotId) !== false;
    const r = ctx.update((s) => {
      s.houseSlots = (s.houseSlots || []).filter((x) => x.id !== slotId);
      return true;
    });
    return r !== false;
  }

  function apiResetHouse() {
    if (typeof ctx.resetHouse === 'function') {
      ctx.resetHouse();
      return;
    }
    const defs = typeof ctx.defaultHouseSlots === 'function' ? ctx.defaultHouseSlots() : [];
    if (defs && defs.length) {
      ctx.update((s) => {
        s.houseSlots = defs.map((d) => ({ ...d, flowerId: null }));
      });
    }
  }

  /* ------------------------------ 模块内部状态 ------------------------------ */
  let hostRoot = null;
  let rootEl = null;
  let els = {};
  let mounted = false;
  let engine = null;
  let engineReady = false;
  let engineFailed = false;
  let selectedMountId = null;
  let removing = false;
  let autoRotate = false;
  let currentView = 'house';
  let lastFull = null;
  let mountAt = 0;
  let unmounting = false;
  const timers = new Set();
  const unsubs = [];
  let motionMq = null;

  function later(fn, ms) {
    const id = window.setTimeout(() => {
      timers.delete(id);
      if (mounted) fn();
    }, ms);
    timers.add(id);
    return id;
  }

  /* ------------------------------ DOM 构建 ------------------------------ */
  function buildDom(root) {
    const views = (window.PaperBloomHouse3D && window.PaperBloomHouse3D.VIEW_PRESETS) || FALLBACK_VIEWS;
    const html = `
<section class="house-screen" data-house-screen aria-label="我的房子：江南雨夜四合院">
  <div class="house-stage" data-house-stage></div>
  <div class="house-vignette" aria-hidden="true"></div>

  <div class="house-loading" data-house-loading role="status" aria-live="polite">
    <div class="house-loading__seal" aria-hidden="true">剪</div>
    <h2 class="house-loading__title">正在点亮雨夜的四合院…</h2>
    <div class="house-loading__bar" aria-hidden="true"><i data-house-loading-bar></i></div>
    <p class="house-loading__sub"><span data-house-loading-pct>0%</span> · 正在展开窗纸、瓦片与一池灯火</p>
  </div>

  <header class="house-top">
    <div class="house-top__left">
      <button type="button" class="house-iconbtn" data-act="back" aria-label="返回主界面" title="返回主界面">${ic('back', 20)}</button>
      <div class="house-brand">
        <p class="house-eyebrow">我的房子</p>
        <h1 class="house-title">江南雨夜四合院</h1>
      </div>
    </div>
    <div class="house-top__right">
      <div class="house-progress" data-house-progress role="status" aria-live="polite" aria-label="贴窗花进度">
        <span class="house-progress__label">已贴</span>
        <span class="house-progress__num"><span data-house-filled>0</span><i> / <span data-house-total>6</span></i></span>
        <span class="house-progress__bar" aria-hidden="true"><i data-house-progress-bar></i></span>
      </div>
      <button type="button" class="house-toggle" data-act="autorotate" data-house-toggle aria-pressed="false" aria-label="自动旋转视角" title="自动旋转">
        ${ic('motion', 16)}<span class="house-toggle__text">自动旋转</span>
      </button>
    </div>
  </header>

  <nav class="house-views" data-house-views aria-label="视角切换"></nav>

  <p class="house-hint"><span class="house-hint__dot"></span>点击金色窗位贴窗花 · 拖动旋转 · 滚轮 / 双指缩放</p>

  <div class="house-modehint" data-house-modehint role="status" hidden>
    ${ic('info', 15)}<span>点选要移除的窗位；再点一次「取消移除」或按 Esc 退出</span>
  </div>

  <div class="house-actions" data-house-actions>
    <button type="button" class="house-action" data-act="add" aria-label="添加窗花位" title="添加窗花位">${ic('plus', 16)}<span>添加窗位</span></button>
    <button type="button" class="house-action" data-act="remove-mode" data-house-removebtn aria-pressed="false" aria-label="移除窗位" title="移除窗位">${ic('minus', 16)}<span>移除窗位</span></button>
    <button type="button" class="house-action house-action--danger" data-act="reset" aria-label="重置房子" title="重置房子">${ic('reset', 16)}<span>重置房子</span></button>
  </div>

  <div class="house-selection" data-house-selection role="region" aria-label="窗位操作" hidden></div>

  <div class="house-fallback" data-house-fallback hidden></div>

  <div class="house-sr" role="status" aria-live="polite" data-house-announcer></div>
</section>`;
    root.insertAdjacentHTML('beforeend', html);
    rootEl = root.querySelector('.house-screen');
    els = {
      stage: rootEl.querySelector('[data-house-stage]'),
      loading: rootEl.querySelector('[data-house-loading]'),
      loadingBar: rootEl.querySelector('[data-house-loading-bar]'),
      loadingPct: rootEl.querySelector('[data-house-loading-pct]'),
      progress: rootEl.querySelector('[data-house-progress]'),
      filled: rootEl.querySelector('[data-house-filled]'),
      total: rootEl.querySelector('[data-house-total]'),
      progressBar: rootEl.querySelector('[data-house-progress-bar]'),
      toggleBtn: rootEl.querySelector('[data-house-toggle]'),
      views: rootEl.querySelector('[data-house-views]'),
      modeHint: rootEl.querySelector('[data-house-modehint]'),
      addBtn: rootEl.querySelector('[data-act="add"]'),
      removeBtn: rootEl.querySelector('[data-house-removebtn]'),
      resetBtn: rootEl.querySelector('[data-act="reset"]'),
      selection: rootEl.querySelector('[data-house-selection]'),
      fallback: rootEl.querySelector('[data-house-fallback]'),
      announcer: rootEl.querySelector('[data-house-announcer]'),
    };

    els.views.innerHTML = views
      .map(
        (v) =>
          `<button type="button" class="house-view" data-act="view" data-view="${esc(v.key)}" aria-pressed="false" aria-label="切换到${esc(v.label)}视角">${ic(VIEW_ICONS[v.key] || 'eye', 15)}<span>${esc(v.label)}</span></button>`,
      )
      .join('');
  }

  function viewLabel(key) {
    if (!key) return '';
    const views = (window.PaperBloomHouse3D && window.PaperBloomHouse3D.VIEW_PRESETS) || FALLBACK_VIEWS;
    return (views.find((v) => v.key === key) || {}).label || key;
  }

  function announce(msg) {
    if (!els.announcer) return;
    els.announcer.textContent = '';
    later(() => {
      if (els.announcer) els.announcer.textContent = String(msg || '');
    }, 30);
  }

  /* ------------------------------ 引擎生命周期 ------------------------------ */
  function handleProgress(ratio) {
    const r = Math.max(0, Math.min(1, Number(ratio) || 0));
    if (els.loadingBar) els.loadingBar.style.width = Math.round(10 + r * 90) + '%';
    if (els.loadingPct) els.loadingPct.textContent = Math.round(r * 100) + '%';
  }

  function handleReady() {
    if (!mounted || unmounting) return;
    engineReady = true;
    engineFailed = false;
    if (rootEl) rootEl.dataset.ready = '1';
    if (els.loadingBar) els.loadingBar.style.width = '100%';
    if (els.loadingPct) els.loadingPct.textContent = '100%';
    const wait = Math.max(0, 420 - (performance.now() - mountAt));
    later(() => {
      if (els.loading) els.loading.classList.add('is-done');
      if (rootEl) rootEl.dataset.loading = 'done';
      if (rootEl) rootEl.dataset.fallback = '';
    }, wait);
    currentView = (engine && engine.getView && engine.getView()) || currentView;
    updateViewsUI();
    announce('雨夜四合院已就绪，点击金色窗位贴窗花');
  }

  function handleViewChange(key) {
    currentView = key || null;
    updateViewsUI();
    if (!key && !removing) {
      // 用户拖动/缩放了视角：只清除激活态，不打扰
    }
  }

  function handleError(err) {
    const code = err && err.code ? String(err.code) : 'unknown';
    console.error('[house] 3D 场景错误：', err);
    engineFailed = true;
    engineReady = false;
    const kind = code === 'context-lost' ? 'context' : code === 'webgl-unavailable' || code === 'bad-container' || code === 'build-failed' ? 'webgl' : 'unknown';
    showFallback(kind);
  }

  function mountEngine() {
    const P = window.PaperBloomHouse3D;
    if (!P || typeof P.mount !== 'function') {
      engine = null;
      engineFailed = true;
      showFallback('missing');
      return;
    }
    engineFailed = false;
    engineReady = false;
    let handle = null;
    try {
      handle = P.mount(els.stage, {
        slots: getSlots(),
        flowers: getFlowers(),
        selectedMountId,
        view: 'house',
        autoRotate: autoRotate && !isReduced(),
        reducedMotion: isReduced(),
        onSlotSelect: handleSlotSelect,
        onBackgroundClick: handleBackgroundClick,
        onProgress: handleProgress,
        onReady: handleReady,
        onError: handleError,
        onViewChange: handleViewChange,
      });
    } catch (err) {
      console.error('[house] 启动 3D 引擎失败：', err);
      handle = null;
    }
    if (!handle) {
      engine = null;
      engineFailed = true;
      showFallback('webgl');
      return;
    }
    engine = handle;
    engine.setSelected(selectedMountId);
    if (rootEl) rootEl.dataset.engine = '1';
  }

  function showLoading() {
    engineReady = false;
    if (rootEl) rootEl.dataset.ready = '';
    if (rootEl) rootEl.dataset.loading = 'loading';
    if (els.loading) els.loading.classList.remove('is-done');
    handleProgress(0);
  }

  function hideLoading() {
    if (els.loading) els.loading.classList.add('is-done');
    if (rootEl) rootEl.dataset.loading = 'done';
  }

  function showFallback(kind) {
    const cfg = REASONS[kind] || REASONS.unknown;
    engineReady = false;
    hideLoading();
    if (rootEl) {
      rootEl.dataset.fallback = kind;
      rootEl.dataset.ready = '';
    }
    if (!els.fallback) return;
    els.fallback.innerHTML = `
      <div class="house-fallback__card" role="alert">
        <span class="house-fallback__seal" aria-hidden="true">${ic(cfg.icon, 26)}</span>
        <h2 class="house-fallback__title">${esc(cfg.title)}</h2>
        <p class="house-fallback__text">${esc(cfg.text)}</p>
        <p class="house-fallback__tip">${esc(cfg.tip)}</p>
        <div class="house-fallback__actions">
          <button type="button" class="house-fallback__btn house-fallback__btn--primary" data-act="fb-retry">${ic('reset', 16)}<span>重新加载 3D</span></button>
          <button type="button" class="house-fallback__btn" data-act="fb-home">${ic('home', 16)}<span>返回主界面</span></button>
        </div>
      </div>`;
    els.fallback.hidden = false;
    announce(cfg.title);
  }

  function hideFallback() {
    if (els.fallback) {
      els.fallback.hidden = true;
      els.fallback.innerHTML = '';
    }
    if (rootEl) rootEl.dataset.fallback = '';
  }

  function retryEngine() {
    hideFallback();
    showLoading();
    try {
      if (engine && typeof engine.destroy === 'function') engine.destroy();
    } catch {
      /* ignore */
    }
    engine = null;
    if (rootEl) rootEl.dataset.engine = '';
    try {
      els.stage.innerHTML = '';
    } catch {
      /* ignore */
    }
    currentView = 'house';
    selectedMountId = getSlots().some((s) => s.mountId === selectedMountId) ? selectedMountId : null;
    mountAt = performance.now();
    mountEngine();
    updateViewsUI();
  }

  /* ------------------------------ UI 同步 ------------------------------ */
  function updateProgressUI(slots) {
    const total = slots.length;
    const filled = slots.filter((s) => s.flowerId).length;
    if (els.filled) els.filled.textContent = String(filled);
    if (els.total) els.total.textContent = String(total);
    if (els.progressBar) els.progressBar.style.width = total ? Math.round((filled / total) * 100) + '%' : '0%';
    if (els.progress) {
      els.progress.classList.toggle('is-full', total > 0 && filled === total);
      els.progress.setAttribute('aria-label', `贴窗花进度：已贴 ${filled} / ${total}`);
    }
    if (rootEl) {
      rootEl.dataset.filled = String(filled);
      rootEl.dataset.total = String(total);
      rootEl.classList.toggle('is-full', total > 0 && filled === total);
    }
  }

  function updateViewsUI() {
    if (!els.views) return;
    const btns = els.views.querySelectorAll('.house-view');
    btns.forEach((b) => {
      const active = !!currentView && b.dataset.view === currentView;
      b.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function updateAutoRotateUI() {
    if (!els.toggleBtn) return;
    const reduced = isReduced();
    const on = autoRotate && !reduced;
    els.toggleBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    els.toggleBtn.disabled = reduced;
    els.toggleBtn.setAttribute('aria-disabled', reduced ? 'true' : 'false');
    els.toggleBtn.title = reduced ? '已开启减少动效，自动旋转不可用' : on ? '关闭自动旋转' : '自动旋转';
    els.toggleBtn.setAttribute('aria-label', reduced ? '自动旋转（已开启减少动效，不可用）' : on ? '关闭自动旋转' : '开启自动旋转');
  }

  function updateActionUI(slots) {
    const avail = getAvailableMounts();
    if (els.addBtn) {
      const none = !avail.length;
      els.addBtn.disabled = none;
      els.addBtn.setAttribute('aria-disabled', none ? 'true' : 'false');
      els.addBtn.title = none ? '9 个窗位已全部添加' : `添加窗花位（还可添加 ${avail.length} 个）`;
    }
    if (els.removeBtn) {
      const onlyOne = slots.length <= 1;
      els.removeBtn.disabled = onlyOne && !removing;
      els.removeBtn.setAttribute('aria-disabled', onlyOne && !removing ? 'true' : 'false');
      if (onlyOne && !removing) els.removeBtn.title = '至少保留一个窗位';
    }
  }

  function updateModeUI() {
    if (!rootEl) return;
    rootEl.classList.toggle('is-removing', removing);
    if (els.removeBtn) {
      els.removeBtn.classList.toggle('is-active', removing);
      els.removeBtn.setAttribute('aria-pressed', removing ? 'true' : 'false');
      els.removeBtn.setAttribute('aria-label', removing ? '取消移除窗位' : '移除窗位');
      els.removeBtn.innerHTML = `${ic(removing ? 'close' : 'minus', 16)}<span>${removing ? '取消移除' : '移除窗位'}</span>`;
      if (!removing) els.removeBtn.title = '移除窗位';
    }
    if (els.modeHint) els.modeHint.hidden = !removing;
  }

  function updateSelectionUI(slots, flowers) {
    if (!els.selection) return;
    const slot = !removing && selectedMountId ? slots.find((s) => s.mountId === selectedMountId) : null;
    if (!slot) {
      els.selection.hidden = true;
      els.selection.innerHTML = '';
      return;
    }
    const label = slot.label || slot.mountId;
    const hasFlower = !!slot.flowerId;
    const flower = hasFlower ? flowers[slot.flowerId] || null : null;
    const canRemoveSlot = slots.length > 1;
    const thumb = hasFlower
      ? flower && flower.image
        ? `<span class="house-sel-thumb"><img src="${esc(flower.image)}" alt=""></span>`
        : `<span class="house-sel-thumb"><span class="house-marker__fallback">花</span></span>`
      : `<span class="house-sel-thumb is-empty" aria-hidden="true">${ic('plus', 18)}</span>`;
    const sub = hasFlower
      ? flower
        ? `已贴 <em>《${esc(flower.name || '窗花')}》</em>`
        : '已贴窗花'
      : '空窗位 · 选一张窗花贴上';
    const btns = hasFlower
      ? `
        <button type="button" class="house-selbtn house-selbtn--primary" data-act="replace">${ic('edit', 14)}<span>替换窗花</span></button>
        <button type="button" class="house-selbtn" data-act="remove-flower">${ic('trash', 14)}<span>取下窗花</span></button>
        <button type="button" class="house-selbtn house-selbtn--danger" data-act="remove-slot" ${canRemoveSlot ? '' : 'disabled'} title="${canRemoveSlot ? '移除这个窗位' : '至少保留一个窗位'}">${ic('minus', 14)}<span>移除窗位</span></button>
        <button type="button" class="house-selbtn house-selbtn--icon" data-act="close" aria-label="取消选中" title="取消选中">${ic('close', 15)}</button>`
      : `
        <button type="button" class="house-selbtn house-selbtn--primary" data-act="place">${ic('sparkle', 14)}<span>贴窗花</span></button>
        <button type="button" class="house-selbtn house-selbtn--danger" data-act="remove-slot" ${canRemoveSlot ? '' : 'disabled'} title="${canRemoveSlot ? '移除这个窗位' : '至少保留一个窗位'}">${ic('minus', 14)}<span>移除窗位</span></button>
        <button type="button" class="house-selbtn house-selbtn--icon" data-act="close" aria-label="取消选中" title="取消选中">${ic('close', 15)}</button>`;
    els.selection.innerHTML = `
      <div class="house-selection__main">
        ${thumb}
        <span class="house-sel-text">
          <span class="house-sel-label">${esc(label)}</span>
          <span class="house-sel-sub">${sub}</span>
        </span>
      </div>
      <div class="house-selection__btns">${btns}</div>`;
    els.selection.hidden = false;
    els.selection.dataset.mountId = slot.mountId || '';
    els.selection.dataset.slotId = slot.id || '';
  }

  function refresh(opts = {}) {
    if (!mounted || !rootEl) return;
    const slots = getSlots();
    const flowers = getFlowers();
    if (selectedMountId && !slots.some((s) => s.mountId === selectedMountId)) selectedMountId = null;
    if (engine) {
      engine.setSlots(slots, flowers);
      engine.setSelected(selectedMountId);
    }
    updateProgressUI(slots);
    updateActionUI(slots);
    updateSelectionUI(slots, flowers);
    const total = slots.length;
    const filled = slots.filter((s) => s.flowerId).length;
    const full = total > 0 && filled === total;
    if (lastFull === null) {
      lastFull = full;
    } else if (full && !lastFull && !opts.silent) {
      celebrate(slots);
    }
    lastFull = full;
  }

  function celebrate(slots) {
    const total = slots.length;
    const owned = slots.filter((s) => s.flowerId).length;
    toast(`窗花贴满啦！${total} 个窗位都贴上了窗花，满院喜气。`, 'success');
    sfx('success');
    announce(`窗花已贴满，共 ${owned} 个窗位`);
    if (isReduced() || !rootEl) return;
    try {
      const wrap = document.createElement('div');
      wrap.className = 'house-celebrate';
      wrap.setAttribute('aria-hidden', 'true');
      const colors = ['#c0392b', '#e05a44', '#ffd08a', '#a93226', '#ffb46b', '#f7f1e6'];
      for (let i = 0; i < 20; i++) {
        const p = document.createElement('i');
        p.className = 'house-petal';
        const s = 9 + Math.random() * 13;
        p.style.setProperty('--x', (3 + Math.random() * 94).toFixed(1) + '%');
        p.style.setProperty('--s', s.toFixed(0) + 'px');
        p.style.setProperty('--dx', (Math.random() * 170 - 85).toFixed(0) + 'px');
        p.style.setProperty('--rot', (Math.random() * 760 - 260).toFixed(0) + 'deg');
        p.style.setProperty('--d', (2.3 + Math.random() * 1.3).toFixed(2) + 's');
        p.style.setProperty('--delay', (Math.random() * 0.45).toFixed(2) + 's');
        p.style.setProperty('--c', colors[i % colors.length]);
        wrap.appendChild(p);
      }
      rootEl.appendChild(wrap);
      later(() => wrap.remove(), 4300);
    } catch {
      /* ignore */
    }
  }

  /* ------------------------------ 交互动作 ------------------------------ */
  function findSlotByMount(mountId) {
    if (!mountId) return null;
    return getSlots().find((s) => s.mountId === mountId) || null;
  }

  function deselect() {
    if (!selectedMountId) {
      updateSelectionUI(getSlots(), getFlowers());
      return;
    }
    selectedMountId = null;
    if (engine) engine.setSelected(null);
    updateSelectionUI(getSlots(), getFlowers());
  }

  function setSelected(mountId) {
    const slots = getSlots();
    selectedMountId = mountId && slots.some((s) => s.mountId === mountId) ? mountId : null;
    if (engine) engine.setSelected(selectedMountId);
    updateSelectionUI(slots, getFlowers());
    if (selectedMountId) {
      const slot = slots.find((s) => s.mountId === selectedMountId);
      if (slot) announce(`已选中窗位「${slot.label || slot.mountId}」`);
    }
  }

  function openPanelForSelected() {
    const slots = getSlots();
    const slot = slots.find((s) => s.mountId === selectedMountId);
    if (!slot) return;
    if (typeof ctx.openFlowerPanel !== 'function') {
      toast('窗花面板暂时不可用，请稍后再试。', 'error');
      return;
    }
    try {
      ctx.openFlowerPanel({
        mode: 'select',
        context: 'house',
        selectedId: slot.flowerId || null,
        title: '选择窗花',
        onSelect: (flower) => {
          if (!flower || flower.id == null) return;
          pickFlower(slot.id, flower);
        },
      });
    } catch (err) {
      console.error('[house] 打开窗花面板失败：', err);
      toast('窗花面板打开失败，请稍后再试。', 'error');
    }
  }

  function pickFlower(slotId, flower) {
    const ok = apiPlace(slotId, flower.id);
    if (!ok) {
      toast('这张窗花还没有拥有，先去获得一张吧。', 'error');
      sfx('error');
      return;
    }
    const slot = getSlots().find((s) => s.id === slotId);
    if (slot) selectedMountId = slot.mountId;
    sfx('place');
    refresh();
    if (slot) {
      const name = flower.name || '窗花';
      toast(`已把《${name}》贴到「${slot.label || slot.mountId}」`, 'success');
    }
  }

  function handleSlotSelect(mountId) {
    if (!mounted || unmounting) return;
    const slot = findSlotByMount(mountId);
    if (!slot) return;
    if (removing) {
      requestRemoveSlot(slot);
      return;
    }
    if (slot.flowerId) {
      sfx('click');
      setSelected(mountId);
    } else {
      sfx('click');
      setSelected(mountId);
      openPanelForSelected();
    }
  }

  function handleBackgroundClick() {
    if (!mounted) return;
    if (removing) {
      setRemoving(false);
      return;
    }
    if (selectedMountId) deselect();
  }

  function removeFlowerFromSelected() {
    const slot = findSlotByMount(selectedMountId);
    if (!slot || !slot.flowerId) return;
    const flowers = getFlowers();
    const flower = flowers[slot.flowerId];
    const name = flower ? flower.name : '窗花';
    const ok = apiRemoveFlower(slot.id);
    if (!ok) {
      toast('取下窗花失败，请稍后再试。', 'error');
      sfx('error');
      return;
    }
    sfx('remove');
    refresh();
    toast(`已从「${slot.label || slot.mountId}」取下《${name}》`, 'info');
    announce(`已取下窗花`);
  }

  async function requestRemoveSlot(slot) {
    if (!slot) return;
    const slots = getSlots();
    if (slots.length <= 1) {
      toast('至少保留一个窗位，才能继续贴窗花。', 'info');
      if (removing) setRemoving(false);
      return;
    }
    const target = slots.find((s) => s.id === slot.id) || slot;
    if (target.flowerId) {
      let ok = true;
      if (typeof ctx.confirm === 'function') {
        try {
          ok = await ctx.confirm({
            title: '移除这个窗位？',
            message: `「${target.label || target.mountId}」上还贴着窗花，移除窗位会同时取下它；窗花仍保留在「我的窗花」里，可以再贴到别处。`,
            okText: '移除窗位',
            cancelText: '取消',
            danger: true,
          });
        } catch {
          ok = false;
        }
      }
      if (!ok) {
        sfx('click');
        return;
      }
    }
    if (!mounted) return;
    if (getSlots().length <= 1) {
      toast('至少保留一个窗位，才能继续贴窗花。', 'info');
      return;
    }
    const done = apiRemoveSlot(target.id);
    if (!done) {
      toast('移除窗位失败，请稍后再试。', 'error');
      sfx('error');
      return;
    }
    if (selectedMountId === target.mountId) selectedMountId = null;
    if (engine) engine.setSelected(null);
    removing = false;
    updateModeUI();
    sfx('remove');
    refresh();
    toast(`已移除窗位「${target.label || target.mountId}」`, 'info');
    announce(`已移除窗位「${target.label || target.mountId}」`);
  }

  function setRemoving(on) {
    if (on) {
      if (getSlots().length <= 1) {
        toast('至少保留一个窗位，才能继续贴窗花。', 'info');
        return;
      }
      if (selectedMountId) {
        selectedMountId = null;
        if (engine) engine.setSelected(null);
      }
      removeModeAnnounce();
    }
    removing = !!on;
    updateModeUI();
    updateSelectionUI(getSlots(), getFlowers());
    updateActionUI(getSlots());
    if (removing) {
      sfx('click');
      toast('点击要移除的窗位；再点一次「取消移除」或按 Esc 退出。', 'info');
      announce('移除窗位模式：请点击要移除的窗位');
    } else {
      announce('已退出移除窗位模式');
    }
  }
  function removeModeAnnounce() {}

  function addSlot() {
    if (!mounted) return;
    if (removing) {
      removing = false;
      updateModeUI();
    }
    const avail = getAvailableMounts();
    if (!avail.length) {
      toast('9 个窗位已经全部添加啦，房子已经满满当当。', 'info');
      return;
    }
    const mount = avail[0];
    let slot = null;
    try {
      slot = apiAddSlot(mount.mountId);
    } catch (err) {
      console.error('[house] 添加窗位失败：', err);
      slot = null;
    }
    if (!slot) {
      toast('暂时无法添加窗位，请稍后再试。', 'error');
      sfx('error');
      return;
    }
    const targetView = VIEW_FOR_MOUNT[mount.mountId] || 'house';
    const switching = targetView !== currentView && currentView !== null;
    if (targetView && targetView !== 'house' && currentView !== targetView) {
      if (engine) engine.setView(targetView, { immediate: isReduced() });
      currentView = targetView;
      updateViewsUI();
    }
    selectedMountId = slot.mountId;
    sfx('unfold');
    refresh();
    if (engine) engine.setSelected(selectedMountId);
    const label = mount.label || mount.mountId;
    if (targetView && targetView !== 'house' && switching) {
      toast(`已添加「${label}」，并切到「${viewLabel(targetView)}」视角`, 'success');
    } else if (targetView === 'house' && currentView && currentView !== 'house') {
      if (engine) engine.setView('house', { immediate: isReduced() });
      currentView = 'house';
      updateViewsUI();
      toast(`已添加「${label}」，并切回「全景」视角`, 'success');
    } else {
      toast(`已添加窗位「${label}」`, 'success');
    }
    announce(`已添加窗位「${label}」`);
    // 添加后直接打开选花面板，顺手贴上第一张窗花
    later(() => {
      if (!mounted || selectedMountId !== slot.mountId) return;
      openPanelForSelected();
    }, 360);
  }

  async function resetHouse() {
    if (!mounted) return;
    let ok = true;
    if (typeof ctx.confirm === 'function') {
      try {
        ok = await ctx.confirm({
          title: '重置房子？',
          message: '将恢复为默认的 6 个空窗位，已贴的窗花会全部取下，多加的窗位也会收起。你的窗花收藏不会受影响。',
          okText: '重置房子',
          cancelText: '取消',
          danger: true,
        });
      } catch {
        ok = false;
      }
    }
    if (!ok || !mounted) return;
    try {
      apiResetHouse();
    } catch (err) {
      console.error('[house] 重置房子失败：', err);
      toast('重置失败，请稍后再试。', 'error');
      sfx('error');
      return;
    }
    selectedMountId = null;
    removing = false;
    lastFull = false;
    if (engine) {
      engine.setSelected(null);
      engine.setView('house', { immediate: isReduced() });
      engine.setAutoRotate(false);
    }
    autoRotate = false;
    updateAutoRotateUI();
    currentView = 'house';
    updateViewsUI();
    updateModeUI();
    sfx('remove');
    refresh();
    toast('房子已重置为 6 个空窗位，可以重新布置啦。', 'success');
    announce('房子已重置为默认的 6 个空窗位');
  }

  function goHome() {
    try {
      if (typeof ctx.closeFlowerPanel === 'function') ctx.closeFlowerPanel();
    } catch {
      /* ignore */
    }
    sfx('click');
    if (removing) {
      removing = false;
      updateModeUI();
    }
    if (typeof ctx.goHome === 'function') ctx.goHome();
    else window.location.hash = '#/home';
  }

  function setView(key) {
    if (!engine || !key) return;
    sfx('click');
    currentView = key;
    updateViewsUI();
    engine.setView(key, { immediate: isReduced() });
  }

  function toggleAutoRotate() {
    if (isReduced()) {
      toast('已开启减少动效，自动旋转暂不可用。', 'info');
      return;
    }
    autoRotate = !autoRotate;
    if (engine) engine.setAutoRotate(autoRotate);
    updateAutoRotateUI();
    sfx('click');
    toast(autoRotate ? '自动旋转已开启，可以边转边看窗花。' : '自动旋转已关闭。', 'info');
    announce(autoRotate ? '自动旋转已开启' : '自动旋转已关闭');
  }

  function syncMotion() {
    if (!mounted) return;
    const reduced = isReduced();
    if (reduced && autoRotate) autoRotate = false;
    if (engine) {
      engine.setReducedMotion(reduced);
      if (engine.getAutoRotate && engine.getAutoRotate() !== autoRotate) engine.setAutoRotate(autoRotate);
    }
    updateAutoRotateUI();
  }

  /* ------------------------------ 事件绑定 ------------------------------ */
  function onClick(ev) {
    const target = ev.target && ev.target.closest ? ev.target.closest('[data-act]') : null;
    if (!target || !rootEl || !rootEl.contains(target)) return;
    const act = target.dataset.act;
    if (target.disabled) return;
    switch (act) {
      case 'back':
        goHome();
        break;
      case 'fb-home':
        goHome();
        break;
      case 'fb-retry':
        retryEngine();
        break;
      case 'autorotate':
        toggleAutoRotate();
        break;
      case 'view':
        setView(target.dataset.view);
        break;
      case 'add':
        addSlot();
        break;
      case 'remove-mode':
        setRemoving(!removing);
        break;
      case 'reset':
        resetHouse();
        break;
      case 'place':
      case 'replace':
        sfx('click');
        openPanelForSelected();
        break;
      case 'remove-flower':
        removeFlowerFromSelected();
        break;
      case 'remove-slot':
        requestRemoveSlot(findSlotByMount(selectedMountId));
        break;
      case 'close':
        sfx('click');
        deselect();
        break;
      default:
        break;
    }
  }

  function onKeydown(ev) {
    if (!mounted || unmounting) return;
    if (ev.key !== 'Escape' && ev.key !== 'Esc') return;
    if (isPanelOpen() || isConfirmOpen()) return; // 交给面板 / 确认弹层处理
    if (removing) {
      ev.preventDefault();
      setRemoving(false);
      sfx('click');
      return;
    }
    if (selectedMountId) {
      ev.preventDefault();
      deselect();
      sfx('click');
    }
  }

  function bindEvents() {
    rootEl.addEventListener('click', onClick);
    document.addEventListener('keydown', onKeydown);
    if (typeof ctx.on === 'function') {
      const add = (evt, fn) => {
        try {
          const off = ctx.on(evt, fn);
          if (typeof off === 'function') unsubs.push(off);
        } catch {
          /* ignore */
        }
      };
      add('house-changed', () => {
        if (mounted && !unmounting) refresh();
      });
      add('owned-changed', () => {
        if (mounted && !unmounting) refresh();
      });
      add('state', () => {
        if (mounted && !unmounting) syncMotion();
      });
    }
    try {
      motionMq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
      if (motionMq && motionMq.addEventListener) motionMq.addEventListener('change', syncMotion);
      else if (motionMq && motionMq.addListener) motionMq.addListener(syncMotion);
    } catch {
      motionMq = null;
    }
  }

  function unbindEvents() {
    try {
      if (rootEl) rootEl.removeEventListener('click', onClick);
    } catch {
      /* ignore */
    }
    try {
      document.removeEventListener('keydown', onKeydown);
    } catch {
      /* ignore */
    }
    while (unsubs.length) {
      const off = unsubs.pop();
      try {
        off();
      } catch {
        /* ignore */
      }
    }
    try {
      if (motionMq && motionMq.removeEventListener) motionMq.removeEventListener('change', syncMotion);
      else if (motionMq && motionMq.removeListener) motionMq.removeListener(syncMotion);
    } catch {
      /* ignore */
    }
    motionMq = null;
  }

  /* ------------------------------ 对外接口 ------------------------------ */
  async function mount(root, params) {
    void params;
    if (!root || typeof root.insertAdjacentHTML !== 'function') return;
    hostRoot = root;
    mounted = true;
    unmounting = false;
    mountAt = performance.now();
    engine = null;
    engineReady = false;
    engineFailed = false;
    selectedMountId = null;
    removing = false;
    autoRotate = false;
    currentView = 'house';
    lastFull = null;

    buildDom(root);
    try {
      if (rootEl && rootEl.parentElement) rootEl.parentElement.classList.add('house-active');
    } catch {
      /* ignore */
    }
    bindEvents();
    if (rootEl) rootEl.dataset.loading = 'loading';
    updateAutoRotateUI();
    updateViewsUI();
    refresh({ silent: true });
    mountEngine();

    // 调试 / 自动化测试钩子（仅挂在 #screen 元素上，不污染全局）
    try {
      root.__house = {
        getEngine: () => engine,
        getSelected: () => selectedMountId,
        isRemoving: () => removing,
        isReady: () => engineReady,
        refresh: () => refresh(),
        getSlots: () => getSlots(),
      };
    } catch {
      /* ignore */
    }
  }

  async function unmount() {
    unmounting = true;
    mounted = false;
    unbindEvents();
    for (const id of Array.from(timers)) {
      try {
        clearTimeout(id);
      } catch {
        /* ignore */
      }
    }
    timers.clear();
    try {
      if (typeof ctx.closeFlowerPanel === 'function' && isPanelOpen()) ctx.closeFlowerPanel();
    } catch {
      /* ignore */
    }
    try {
      if (engine && typeof engine.destroy === 'function') engine.destroy();
    } catch (err) {
      console.error('[house] 销毁 3D 引擎出错：', err);
    }
    engine = null;
    engineReady = false;
    try {
      if (hostRoot && hostRoot.__house) delete hostRoot.__house;
      if (hostRoot && hostRoot.classList) hostRoot.classList.remove('house-active');
    } catch {
      /* ignore */
    }
    try {
      if (rootEl) rootEl.remove();
    } catch {
      /* ignore */
    }
    rootEl = null;
    els = {};
    hostRoot = null;
    selectedMountId = null;
    removing = false;
    autoRotate = false;
    currentView = 'house';
    lastFull = null;
  }

  return { mount, unmount };
}

export default createHouseModule;
