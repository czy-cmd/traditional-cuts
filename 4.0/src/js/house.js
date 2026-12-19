/* ==========================================================================
   纸上生花 · 我的房子（#/house）
   --------------------------------------------------------------------------
   全屏 3D 雨夜四合院 + 窗位挂载点（v3）：
   - 引擎：window.PaperBloomHouse3D.mount(container, options)（src/house3d/）
   - 状态：只通过 ctx 读写（ctx.getHouseSlots / addCustomHouseSlot / placeFlowerInSlot …），
           不直接碰 localStorage
   - 渐进加载：基础场景首帧就绪即关 loading、开放窗位交互；细节在后台分片加载，左上角
     只挂一枚不挡操作的小提示「细节加载 i/n」，完成即消失
   - 交互：点击任意窗位 → 先显示底部操作栏（贴窗花 / 换一张 / 取下 / 删除窗位 / 关闭）；点「贴窗花 / 换一张」再打开选择面板；
     任意窗位（含自定义）可删除（二次确认）；「新建窗位」→ 在场景表面单击放置（3D 框预览）；
     「身临其境」→ 第一人称步行观赏（WASD/方向键 + 拖拽环顾 + Esc/退出按钮）；重置房子
   - 兜底：WebGL 不可用 / 上下文丢失时显示降级卡片，可重试或返回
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

const REASONS = {
  webgl: {
    icon: 'lock',
    title: '3D 打不开',
    text: '这个浏览器或设备暂时用不了 WebGL，院子显示不出来。',
    tip: '换 Chrome 或 Edge 再试；窗花和房子进度都还在。',
  },
  context: {
    icon: 'info',
    title: '3D 断了',
    text: '显卡上下文丢了，可能是切到后台或内存不够。',
    tip: '点「重新加载」就能恢复，进度都还在。',
  },
  missing: {
    icon: 'info',
    title: '3D 没加载出来',
    text: '院子脚本没跟着页面一起载入。',
    tip: '重新打开页面试试；窗花和房子进度都还在。',
  },
  unknown: {
    icon: 'info',
    title: '出了点问题',
    text: '院子加载时出了点状况。',
    tip: '点「重新加载」再试一次；进度都还在。',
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

  function apiAddCustomSlot(input) {
    if (typeof ctx.addCustomHouseSlot === 'function') {
      try {
        return ctx.addCustomHouseSlot(input);
      } catch (err) {
        console.error('[house] 新建窗位失败：', err);
        return null;
      }
    }
    // 兜底：直接经 ctx.update 写入（旧 core 没有 addCustomHouseSlot 时）
    const slots = getSlots();
    let maxN = 0;
    for (const s of slots) {
      const n = parseInt(String(s.id).replace(/[^0-9]/g, ''), 10);
      if (Number.isFinite(n) && n > maxN) maxN = n;
    }
    const id = 's' + (maxN + 1);
    const usedL = new Set(slots.map((s) => s.label));
    let ln = 1;
    while (usedL.has('窗位 ' + ln)) ln++;
    const len = Math.hypot(input.normal[0], input.normal[1], input.normal[2]) || 1;
    const r4 = (v) => Math.round(v * 1e4) / 1e4;
    const slot = {
      id,
      mountId: 'custom_' + id,
      label: '窗位 ' + ln,
      flowerId: null,
      custom: true,
      pos: input.pos.map(r4),
      normal: input.normal.map((v) => r4(v / len)),
      size: Number(input.size) || 1.1,
    };
    ctx.update((st) => {
      st.houseSlots = st.houseSlots || [];
      st.houseSlots.push(slot);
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
  let placing = false;
  let immersive = false;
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
    <h2 class="house-loading__title">正在加载院子…</h2>
    <div class="house-loading__bar" aria-hidden="true"><i data-house-loading-bar></i></div>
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

  <div class="house-detail" data-house-detail role="status" aria-live="polite" hidden>
    <span class="house-detail__dot" aria-hidden="true"></span>
    <span data-house-detail-text>细节加载</span>
  </div>

  <div class="house-modehint" data-house-modehint role="status" hidden>
    ${ic('info', 15)}<span>点击场景表面放置窗位，按 Esc 或右键取消</span>
  </div>

  <div class="house-actions" data-house-actions>
    <button type="button" class="house-action house-action--new" data-act="new-slot" aria-label="新建窗位" title="在场景表面新建窗位">${ic('plus', 16)}<span>新建窗位</span></button>
    <button type="button" class="house-action house-action--danger" data-act="reset" aria-label="重置房子" title="重置房子">${ic('reset', 16)}<span>重置房子</span></button>
  </div>

  <div class="house-selection" data-house-selection role="region" aria-label="窗位操作" hidden></div>

  <button type="button" class="house-immersive-exit" data-act="exit-immersive" aria-label="退出身临其境" title="退出（Esc）">${ic('back', 18)}<span>退出</span></button>

  <div class="house-fallback" data-house-fallback hidden></div>

  <div class="house-sr" role="status" aria-live="polite" data-house-announcer></div>
</section>`;
    root.insertAdjacentHTML('beforeend', html);
    rootEl = root.querySelector('.house-screen');
    els = {
      stage: rootEl.querySelector('[data-house-stage]'),
      loading: rootEl.querySelector('[data-house-loading]'),
      loadingBar: rootEl.querySelector('[data-house-loading-bar]'),
      detail: rootEl.querySelector('[data-house-detail]'),
      detailText: rootEl.querySelector('[data-house-detail-text]'),
      progress: rootEl.querySelector('[data-house-progress]'),
      filled: rootEl.querySelector('[data-house-filled]'),
      total: rootEl.querySelector('[data-house-total]'),
      progressBar: rootEl.querySelector('[data-house-progress-bar]'),
      toggleBtn: rootEl.querySelector('[data-house-toggle]'),
      views: rootEl.querySelector('[data-house-views]'),
      modeHint: rootEl.querySelector('[data-house-modehint]'),
      newSlotBtn: rootEl.querySelector('[data-act="new-slot"]'),
      resetBtn: rootEl.querySelector('[data-act="reset"]'),
      immersiveBtn: rootEl.querySelector('[data-act="immersive"]'),
      exitImmersiveBtn: rootEl.querySelector('[data-act="exit-immersive"]'),
      selection: rootEl.querySelector('[data-house-selection]'),
      fallback: rootEl.querySelector('[data-house-fallback]'),
      announcer: rootEl.querySelector('[data-house-announcer]'),
    };

    els.views.innerHTML =
      views
        .map(
          (v) =>
            `<button type="button" class="house-view" data-act="view" data-view="${esc(v.key)}" aria-pressed="false" aria-label="切换到${esc(v.label)}视角">${ic(VIEW_ICONS[v.key] || 'eye', 15)}<span>${esc(v.label)}</span></button>`,
        )
        .join('') +
      `<button type="button" class="house-view house-view--immersive" data-act="immersive" aria-pressed="false" aria-label="进入身临其境，第一人称步行与跳跃观赏" title="WASD 移动 · 空格跳跃 · Shift 加速 · 拖拽/双击环顾 · Esc 退出">${ic('eye', 15)}<span>身临其境</span></button>`;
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
    if (els.loadingBar) els.loadingBar.style.width = Math.round(8 + r * 92) + '%';
  }

  /** 细节阶段小提示：不挡操作、不抢焦点，只显示真实进度「细节加载 i/n」；全部结束即隐藏 */
  function handleStage(ev) {
    if (!mounted || unmounting || !ev || !rootEl) return;
    if (ev.phase === 'detail') {
      if (ev.status === 'loading') {
        const i = Number(ev.index) || 1;
        const total = Number(ev.total) || 5;
        const label = ev.label || '';
        if (els.detailText) els.detailText.textContent = `细节加载 ${i}/${total}`;
        if (els.detail) {
          els.detail.title = label ? `正在加载：${label}` : '';
          els.detail.setAttribute('aria-label', `细节加载 ${i}/${total}${label ? '：' + label : ''}`);
          els.detail.hidden = immersive || placing;
        }
        rootEl.dataset.detailState = 'loading';
        rootEl.dataset.detailKey = ev.key || '';
      } else if (ev.status === 'failed') {
        rootEl.dataset.detailFailed = '1';
      }
      return;
    }
    if (ev.phase === 'done') {
      if (els.detail) {
        els.detail.hidden = true;
        els.detail.removeAttribute('title');
      }
      rootEl.dataset.detailState = 'done';
      rootEl.dataset.detailKey = '';
      rootEl.dataset.detailsDone = '1';
      if (ev.failed && ev.failed.length) rootEl.dataset.detailFailed = '1';
    }
  }

  function handleDetailsDone() {
    // onStage 的 done 事件已负责收尾；这里只保证提示一定收起（双保险）
    if (els.detail) els.detail.hidden = true;
    if (rootEl) {
      rootEl.dataset.detailState = 'done';
      rootEl.dataset.detailsDone = '1';
    }
  }

  function handleReady() {
    if (!mounted || unmounting) return;
    engineReady = true;
    engineFailed = false;
    if (rootEl) {
      rootEl.dataset.ready = '1';
      rootEl.dataset.loading = 'done';
      rootEl.dataset.fallback = '';
      rootEl.dataset.detailState = rootEl.dataset.detailState || 'idle';
    }
    if (els.loadingBar) els.loadingBar.style.width = '100%';
    // 基础场景首帧可交互即关 loading，不再等细节、也不再人为拖时间
    if (els.loading) els.loading.classList.add('is-done');
    currentView = (engine && engine.getView && engine.getView()) || currentView;
    updateViewsUI();
    updateActionUI(getSlots());
    announce('院子已就绪，可点击窗位贴窗花或新建窗位');
  }

  /** 引擎回调：进入/退出沉浸式步行 */
  function handleImmersiveChange(active) {
    if (!mounted) return;
    immersive = !!active;
    if (immersive) placing = false;
    if (rootEl) {
      rootEl.classList.toggle('is-immersive', immersive);
      rootEl.dataset.immersive = immersive ? '1' : '';
      if (immersive && els.detail) els.detail.hidden = true;
    }
    if (immersive) {
      // 沉浸观赏时不保留任何 toast / 弹层文字，也不显示任何提示
      try {
        document.querySelectorAll('#pb-toast-root .pb-toast').forEach((el) => el.remove());
      } catch {
        /* ignore */
      }
      try {
        if (typeof ctx.closeFlowerPanel === 'function' && isPanelOpen()) ctx.closeFlowerPanel();
      } catch {
        /* ignore */
      }
    }
    updateModeUI();
    updateViewsUI();
  }

  function handleViewChange(key) {
    currentView = key || null;
    updateViewsUI();
    if (!key && !placing && !immersive) {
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
        onStage: handleStage,
        onDetailsDone: handleDetailsDone,
        onError: handleError,
        onViewChange: handleViewChange,
        onImmersiveChange: handleImmersiveChange,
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
    if (rootEl) {
      rootEl.dataset.ready = '';
      rootEl.dataset.loading = 'loading';
      rootEl.dataset.detailState = 'idle';
      delete rootEl.dataset.detailsDone;
      delete rootEl.dataset.detailFailed;
    }
    if (els.detail) els.detail.hidden = true;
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
    placing = false;
    immersive = false;
    if (rootEl) {
      rootEl.classList.remove('is-placing', 'is-immersive');
      rootEl.dataset.mode = '';
      rootEl.dataset.immersive = '';
    }
    updateModeUI();
    hideLoading();
    if (els.detail) els.detail.hidden = true;
    if (rootEl) rootEl.dataset.detailState = 'done';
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
          <button type="button" class="house-fallback__btn house-fallback__btn--primary" data-act="fb-retry">${ic('reset', 16)}<span>重新加载</span></button>
          <button type="button" class="house-fallback__btn" data-act="fb-home">${ic('home', 16)}<span>回主界面</span></button>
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
    placing = false;
    immersive = false;
    if (rootEl) {
      rootEl.classList.remove('is-placing', 'is-immersive');
      rootEl.dataset.mode = '';
      rootEl.dataset.immersive = '';
    }
    updateModeUI();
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
    const btns = els.views.querySelectorAll('.house-view[data-view]');
    btns.forEach((b) => {
      const active = !immersive && !!currentView && b.dataset.view === currentView;
      b.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    if (els.immersiveBtn) {
      els.immersiveBtn.setAttribute('aria-pressed', immersive ? 'true' : 'false');
      els.immersiveBtn.classList.toggle('is-active', immersive);
    }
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
    if (!els.newSlotBtn) return;
    els.newSlotBtn.classList.toggle('is-active', placing);
    els.newSlotBtn.setAttribute('aria-pressed', placing ? 'true' : 'false');
    els.newSlotBtn.innerHTML = placing ? `${ic('close', 16)}<span>取消新建</span>` : `${ic('plus', 16)}<span>新建窗位</span>`;
    els.newSlotBtn.setAttribute('aria-label', placing ? '取消新建窗位' : '新建窗位');
    els.newSlotBtn.title = placing ? '取消新建窗位' : '在场景表面新建窗位';
    void slots;
  }

  function updateModeUI() {
    if (!rootEl) return;
    const mode = immersive ? 'immersive' : placing ? 'placing' : '';
    rootEl.classList.toggle('is-placing', placing && !immersive);
    rootEl.classList.toggle('is-immersive', immersive);
    rootEl.dataset.mode = mode;
    rootEl.dataset.immersive = immersive ? '1' : '';
    if (els.modeHint) els.modeHint.hidden = !(placing && !immersive);
    if (els.exitImmersiveBtn) els.exitImmersiveBtn.hidden = !immersive;
    if (els.newSlotBtn) {
      els.newSlotBtn.classList.toggle('is-active', placing);
      els.newSlotBtn.setAttribute('aria-pressed', placing ? 'true' : 'false');
      els.newSlotBtn.innerHTML = placing ? `${ic('close', 16)}<span>取消新建</span>` : `${ic('plus', 16)}<span>新建窗位</span>`;
      els.newSlotBtn.setAttribute('aria-label', placing ? '取消新建窗位' : '新建窗位');
      els.newSlotBtn.title = placing ? '取消新建窗位' : '在场景表面新建窗位';
    }
  }

  function updateSelectionUI(slots, flowers) {
    if (!els.selection) return;
    const slot = !placing && !immersive && selectedMountId ? slots.find((s) => s.mountId === selectedMountId) : null;
    if (!slot) {
      els.selection.hidden = true;
      els.selection.innerHTML = '';
      return;
    }
    const label = slot.label || slot.mountId;
    const hasFlower = !!slot.flowerId;
    const flower = hasFlower ? flowers[slot.flowerId] || null : null;
    const canDeleteSlot = slots.length > 1;
    const thumb = hasFlower
      ? flower && flower.image
        ? `<span class="house-sel-thumb"><img src="${esc(flower.image)}" alt=""></span>`
        : `<span class="house-sel-thumb"><span class="house-marker__fallback">花</span></span>`
      : `<span class="house-sel-thumb is-empty" aria-hidden="true">${ic('plus', 18)}</span>`;
    const sub = hasFlower
      ? flower
        ? `已贴 <em>《${esc(flower.name || '窗花')}》</em>`
        : '已贴窗花'
      : '未贴窗花';
    const delBtn = `<button type="button" class="house-selbtn house-selbtn--danger" data-act="remove-slot" ${canDeleteSlot ? '' : 'disabled'} title="${canDeleteSlot ? '删除这个窗位' : '至少保留一个窗位'}">${ic('trash', 14)}<span>删除窗位</span></button>`;
    const btns = hasFlower
      ? `
        <button type="button" class="house-selbtn house-selbtn--primary" data-act="replace">${ic('edit', 14)}<span>换一张</span></button>
        <button type="button" class="house-selbtn" data-act="remove-flower">${ic('trash', 14)}<span>取下</span></button>
        ${delBtn}
        <button type="button" class="house-selbtn house-selbtn--icon" data-act="close" aria-label="取消" title="取消">${ic('close', 15)}</button>`
      : `
        <button type="button" class="house-selbtn house-selbtn--primary" data-act="place">${ic('sparkle', 14)}<span>贴窗花</span></button>
        ${delBtn}
        <button type="button" class="house-selbtn house-selbtn--icon" data-act="close" aria-label="取消" title="取消">${ic('close', 15)}</button>`;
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
    toast('已贴满全部窗位。', 'success');
    sfx('success');
    announce(`已贴满全部窗位，共 ${total} 个窗位`);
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
      toast('窗花面板暂时不可用。', 'error');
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
      toast('窗花面板打开失败，请重试。', 'error');
    }
  }

  function pickFlower(slotId, flower) {
    const ok = apiPlace(slotId, flower.id);
    if (!ok) {
      toast('尚未拥有这张窗花。', 'error');
      sfx('error');
      return;
    }
    const slot = getSlots().find((s) => s.id === slotId);
    if (slot) selectedMountId = slot.mountId;
    sfx('place');
    refresh();
    if (slot) {
      const name = flower.name || '窗花';
      toast(`已贴上《${name}》。`, 'success');
    }
  }

  function handleSlotSelect(mountId) {
    if (!mounted || unmounting || placing || immersive) return;
    const slot = findSlotByMount(mountId);
    if (!slot) return;
    // 先选中并显示底部操作栏（贴窗花 / 换一张 / 取下 / 删除窗位 / 关闭）；
    // 需要贴花时由操作栏的「贴窗花 / 换一张」打开选择面板，避免面板直接盖住删除入口。
    sfx('click');
    setSelected(mountId);
  }

  function handleBackgroundClick() {
    if (!mounted || placing || immersive) return;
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
      toast('取下失败，请重试。', 'error');
      sfx('error');
      return;
    }
    sfx('remove');
    refresh();
    toast(`已取下《${name}》。`, 'info');
    announce(`已取下《${name}》`);
  }

  /** 删除任意窗位（固定或自定义）：二次确认；至少保留 1 个 */
  async function requestDeleteSlot(slot) {
    if (!slot || !mounted) return;
    const slots = getSlots();
    if (slots.length <= 1) {
      toast('至少保留一个窗位。', 'info');
      return;
    }
    const target = slots.find((s) => s.id === slot.id) || slot;
    const label = target.label || target.mountId;
    const flowers = getFlowers();
    const flower = target.flowerId ? flowers[target.flowerId] || null : null;
    let ok = true;
    if (typeof ctx.confirm === 'function') {
      try {
        ok = await ctx.confirm({
          title: '删除窗位？',
          message: flower
            ? `「${label}」上贴有《${flower.name || '窗花'}》，删除窗位会一并取下；窗花仍保留在「我的窗花」中。`
            : `确定删除窗位「${label}」？`,
          okText: '删除窗位',
          cancelText: '取消',
          danger: true,
        });
      } catch {
        ok = false;
      }
    }
    if (!ok || !mounted) return;
    if (getSlots().length <= 1) {
      toast('至少保留一个窗位。', 'info');
      return;
    }
    const done = apiRemoveSlot(target.id);
    if (!done) {
      toast('删除失败，请重试。', 'error');
      sfx('error');
      return;
    }
    if (selectedMountId === target.mountId) selectedMountId = null;
    if (engine) engine.setSelected(null);
    sfx('remove');
    refresh();
    toast(`已删除窗位「${label}」。`, 'info');
    announce(`已删除窗位「${label}」`);
  }

  /* ------------------------------ 新建窗位（放置模式） ------------------------------ */
  function startPlacing() {
    if (!mounted || placing || immersive) return;
    if (!engine || !engineReady || typeof engine.startSlotPlacement !== 'function') {
      toast('3D 场景尚未就绪，请稍后再试。', 'info');
      return;
    }
    if (selectedMountId) {
      selectedMountId = null;
      if (engine) engine.setSelected(null);
      updateSelectionUI(getSlots(), getFlowers());
    }
    placing = true;
    updateModeUI();
    updateActionUI(getSlots());
    if (els.detail) els.detail.hidden = true;
    sfx('click');
    const ok = engine.startSlotPlacement({
      size: 1.1,
      onConfirm: onPlaced,
      onCancel: onPlaceCancel,
    });
    if (!ok) {
      placing = false;
      updateModeUI();
      updateActionUI(getSlots());
    }
  }

  function cancelPlacing() {
    if (!placing) return;
    try {
      if (engine && typeof engine.isPlacing === 'function' && engine.isPlacing()) engine.cancelSlotPlacement();
    } catch {
      /* ignore */
    }
    placing = false;
    updateModeUI();
    updateActionUI(getSlots());
    if (els.detail) els.detail.hidden = true;
  }

  /** 引擎回调：单击确认放置 */
  function onPlaced(placement) {
    placing = false;
    updateModeUI();
    updateActionUI(getSlots());
    const slot = apiAddCustomSlot(placement);
    if (!slot) {
      toast('添加失败，请重试。', 'error');
      sfx('error');
      refresh();
      return;
    }
    selectedMountId = slot.mountId;
    sfx('unfold');
    refresh();
    if (engine) engine.setSelected(selectedMountId);
    const label = slot.label || '窗位';
    toast(`已新建「${label}」。`, 'success');
    announce(`已新建窗位「${label}」`);
    if (els.detail) els.detail.hidden = true;
  }

  /** 引擎回调：Esc / 右键取消放置 */
  function onPlaceCancel() {
    placing = false;
    updateModeUI();
    updateActionUI(getSlots());
    if (els.detail) els.detail.hidden = true;
  }

  /* ------------------------------ 身临其境（第一人称步行） ------------------------------ */
  function enterImmersive() {
    if (!mounted || immersive || placing) return;
    if (!engine || !engineReady || typeof engine.enterImmersive !== 'function') return;
    sfx('click');
    try {
      engine.enterImmersive(); // 成功后引擎回调 handleImmersiveChange(true)
    } catch (err) {
      console.error('[house] 进入身临其境失败：', err);
    }
  }

  function exitImmersive() {
    if (!immersive) return;
    try {
      if (engine && typeof engine.exitImmersive === 'function') engine.exitImmersive();
    } catch (err) {
      console.error('[house] 退出身临其境失败：', err);
    }
  }

  async function resetHouse() {
    if (!mounted) return;
    if (placing) cancelPlacing();
    let ok = true;
    if (typeof ctx.confirm === 'function') {
      try {
        ok = await ctx.confirm({
          title: '重置房子？',
          message: '将恢复默认的 6 个空窗位，已贴窗花与新建窗位会一并清除；「我的窗花」不受影响。',
          okText: '重置',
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
      toast('重置失败，请重试。', 'error');
      sfx('error');
      return;
    }
    selectedMountId = null;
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
    toast('已重置为默认窗位。', 'success');
    announce('已重置为默认窗位');
  }

  function goHome() {
    try {
      if (typeof ctx.closeFlowerPanel === 'function') ctx.closeFlowerPanel();
    } catch {
      /* ignore */
    }
    sfx('click');
    if (placing) cancelPlacing();
    if (immersive) exitImmersive();
    if (typeof ctx.goHome === 'function') ctx.goHome();
    else window.location.hash = '#/home';
  }

  function setView(key) {
    if (!engine || !key || immersive) return;
    if (placing) cancelPlacing();
    sfx('click');
    currentView = key;
    updateViewsUI();
    engine.setView(key, { immediate: isReduced() });
  }

  function toggleAutoRotate() {
    if (isReduced()) {
      toast('已开启减少动效，自动旋转不可用。', 'info');
      return;
    }
    autoRotate = !autoRotate;
    if (engine) engine.setAutoRotate(autoRotate);
    updateAutoRotateUI();
    sfx('click');
    toast(autoRotate ? '已开启自动旋转。' : '已关闭自动旋转。', 'info');
    announce(autoRotate ? '已开启自动旋转' : '已关闭自动旋转');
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
      case 'new-slot':
        if (placing) cancelPlacing();
        else startPlacing();
        break;
      case 'immersive':
        enterImmersive();
        break;
      case 'exit-immersive':
        exitImmersive();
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
        requestDeleteSlot(findSlotByMount(selectedMountId));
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
    if (placing || immersive) return; // 交给引擎处理（Esc 取消放置 / 退出身临其境）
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
    placing = false;
    immersive = false;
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
    if (rootEl) {
      rootEl.dataset.loading = 'loading';
      rootEl.dataset.detailState = 'idle';
      rootEl.dataset.detailKey = '';
      delete rootEl.dataset.detailsDone;
      delete rootEl.dataset.detailFailed;
    }
    updateAutoRotateUI();
    updateViewsUI();
    updateModeUI();
    refresh({ silent: true });
    mountEngine();

    // 调试 / 自动化测试钩子（仅挂在 #screen 元素上，不污染全局）
    try {
      root.__house = {
        getEngine: () => engine,
        getSelected: () => selectedMountId,
        isReady: () => engineReady,
        isDetailsDone: () => !!(engine && engine.isDetailsDone && engine.isDetailsDone()),
        isImmersive: () => !!(immersive || (engine && engine.isImmersive && engine.isImmersive())),
        isPlacing: () => !!(placing || (engine && engine.isPlacing && engine.isPlacing())),
        getImmersive: () => (engine && engine.getImmersiveState ? engine.getImmersiveState() : null),
        getPlacement: () => (engine && engine.getPlacementState ? engine.getPlacementState() : null),
        getStatus: () => (engine && engine.getStatus ? engine.getStatus() : null),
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
    placing = false;
    immersive = false;
    autoRotate = false;
    currentView = 'house';
    lastFull = null;
  }

  return { mount, unmount };
}

export default createHouseModule;
