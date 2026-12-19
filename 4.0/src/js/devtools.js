/* ==========================================================================
   v4：开发者模式与实时调试面板
   - 连续点击标题 8 次（相邻 ≤600ms、总窗口 ≤4s）切换开发者模式
   - 面板展示 CPU 占用率 / GPU 占用率 / 内存占用率（均为浏览器内可测的估算值）
   - 可拖动、可最小化、可关闭；状态持久化到 localStorage['paperBloom.devtools.enabled']
   - 对外：initDevTools({ toast })；window.__devtools = { enable, disable, toggle,
     isEnabled, getMetrics, getPanelRect, resetPosition, ... }
   ========================================================================== */

const STORAGE_KEY = 'paperBloom.devtools.enabled';
const TITLE_SELECTOR =
  '[data-dev-title], .home-logo, .ov-title, .pcl-titlebar__title, .pcl-titlebar, [data-pcl-titlebar], .pcl-minibar, ' +
  '.house-title, .learn-title, .tutorial-title, .loading-title';
const NEED_CLICKS = 8;
// 头部弹层有 backdrop 模糊时（headless / 低端机）真实点击间隔可能被拉长到 600ms+，
// 因此相邻间隔放宽到 1200ms、总窗口 6000ms，仍能区分「连续点击」与随意点几下。
const CLICK_GAP_MS = 1200;
const CLICK_WINDOW_MS = 6000;

const TICK_MS = 450;
const PROBE_MS = 100;
const FRAME_BUDGET_MS = 16.67;
const EDGE_MARGIN = 8;
const STALE_MS = 3200;

const LEGEND_TITLE =
  '浏览器无法读取系统级 CPU/GPU 占用。CPU 为主线程负载估算（事件循环滞后、长任务、帧超时）；' +
  'GPU 为渲染帧预算估算（帧耗时 / 16.67ms，掉帧越高）；' +
  '内存为 JS 堆占用率：已用堆 / 已分配堆（usedJSHeapSize / totalJSHeapSize），堆上限为 jsHeapSizeLimit。';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const ema = (prev, next, alpha) => (prev == null ? next : prev + alpha * (next - prev));
const nowMs = () => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now());

/* ------------------------------ 模块状态 ------------------------------ */
let initialized = false;
let toastFn = () => {};
let api = null;
let enabled = false;

let panelEl = null;
let els = null;
let minimized = false;
let pos = null; // { x, y }；null 表示使用 CSS 默认位置（右上角）
let drag = null;

let rafId = 0;
let tickTimer = 0;
let probeTimer = 0;
let longTaskObserver = null;

let clickCount = 0;
let firstClickAt = 0;
let lastClickAt = 0;

/* 采样 / 平滑状态 */
const perf = {
  lastProbeTs: 0,
  lastFrameTs: 0,
  windowStart: 0,
  lagMs: 0,
  lagElapsed: 0,
  longMs: 0,
  frameSum: 0,
  frameCount: 0,
  frameInit: false,
  frameMsEMA: null,
  fpsEMA: null,
  cpuInit: false,
  cpuEMA: null,
  gpuInit: false,
  gpuEMA: null,
  memUsedEMA: null,
  memTotalEMA: null,
  memLimitEMA: null,
  memPct: null,
  memPctLimit: null,
  memUsedMB: null,
  memTotalMB: null,
  memLimitMB: null,
  memorySource: 'none',
  lastRenderAt: 0,
};

/* UA 内存兜底（仅在 performance.memory 缺失且跨源隔离时尝试） */
let uaMemBytes = null;
let uaMemPending = false;
let uaMemLastAt = 0;

/* 最近一次快照（getMetrics 返回其副本） */
let snapshot = emptySnapshot();

function emptySnapshot() {
  return {
    cpu: null,
    gpu: null,
    memory: null,
    fps: null,
    frameMs: null,
    usedMB: null,
    totalMB: null,
    limitMB: null,
    memoryPctLimit: null,
    memorySource: 'none',
    route: readRoute(),
    uptimeSec: 0,
    updatedAt: 0,
    paused: false,
  };
}

/* ------------------------------ 小工具 ------------------------------ */
function readRoute() {
  if (typeof location === 'undefined') return 'home';
  const raw = String(location.hash || '').replace(/^#\/?/, '').split('?')[0].replace(/\/+$/, '');
  return raw || 'home';
}

function readStorage() {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === '1';
  } catch (err) {
    return false;
  }
}

function writeStorage(on) {
  try {
    window.localStorage.setItem(STORAGE_KEY, on ? '1' : '0');
  } catch (err) {
    /* 隐私模式等场景写入失败：保持内存态即可 */
  }
}

function resolveToast(optToast) {
  if (typeof optToast === 'function') return optToast;
  try {
    if (window.paperBloom && window.paperBloom.ctx && typeof window.paperBloom.ctx.toast === 'function') {
      return window.paperBloom.ctx.toast;
    }
  } catch (err) {
    /* ignore */
  }
  return () => {};
}

function announce(message, type) {
  try {
    toastFn(message, type);
  } catch (err) {
    /* ignore */
  }
}

function formatClock(totalSec) {
  const s = Math.max(0, Math.floor(totalSec));
  const mm = Math.floor(s / 60);
  const ss = s % 60;
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

/* ==========================================================================
   一、8 连击检测（document 委托，捕获阶段；不阻断标题正常点击）
   ========================================================================== */
function onClickCapture(ev) {
  let titleEl = null;
  try {
    const target = ev.target;
    if (target && typeof target.closest === 'function') {
      titleEl = target.closest(TITLE_SELECTOR);
      if (titleEl) {
        // 标题容器内的操作按钮（如欢迎窗标题栏上的最小化/关闭）不算连击；
        // 但标题本身就是按钮时（如欢迎窗最小化后的标题条 .pcl-minibar）仍算。
        const control = target.closest('button, a, input, select, textarea, [role="button"]');
        if (control && control !== titleEl && titleEl.contains(control)) titleEl = null;
      }
    }
  } catch (err) {
    titleEl = null;
  }
  const t = nowMs();
  if (!titleEl) {
    clickCount = 0;
    firstClickAt = 0;
    return;
  }
  if (clickCount > 0 && (t - lastClickAt > CLICK_GAP_MS || t - firstClickAt > CLICK_WINDOW_MS)) {
    clickCount = 0;
    firstClickAt = 0;
  }
  if (clickCount === 0) firstClickAt = t;
  clickCount += 1;
  lastClickAt = t;
  if (clickCount >= NEED_CLICKS) {
    clickCount = 0;
    firstClickAt = 0;
    lastClickAt = 0;
    setEnabled(!enabled, { announce: true, persist: true });
  }
}

/* ==========================================================================
   二、面板 DOM
   ========================================================================== */
function metricHtml(key, label, extra) {
  return (
    `<div class="devtools-metric" data-dev-metric="${key}">` +
    `<div class="devtools-metric__top">` +
    `<span class="devtools-metric__label">${label}</span>` +
    `<span class="devtools-metric__value" data-dev-value="--">--</span>` +
    `</div>` +
    `<div class="devtools-bar" aria-hidden="true"><span class="devtools-bar__fill devtools-bar__fill--${key}" data-dev-bar></span></div>` +
    (extra || '') +
    `</div>`
  );
}

function buildPanel() {
  const root = document.createElement('div');
  root.id = 'pb-devtools';
  root.className = 'devtools-panel';
  root.dataset.min = '0';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', '开发者调试面板');
  root.innerHTML =
    `<div class="devtools-head" data-dev-drag>` +
    `<span class="devtools-dot" aria-hidden="true"></span>` +
    `<span class="devtools-tag">DEV</span>` +
    `<span class="devtools-title">开发者模式</span>` +
    `<span class="devtools-head__spacer" aria-hidden="true"></span>` +
    `<button type="button" class="devtools-btn" data-dev-min aria-label="最小化调试面板" aria-pressed="false" title="最小化">` +
    `<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" focusable="false"><path d="M2.5 6h7" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>` +
    `</button>` +
    `<button type="button" class="devtools-btn devtools-btn--close" data-dev-close aria-label="关闭调试面板并退出开发者模式" title="关闭并退出开发者模式">` +
    `<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" focusable="false"><path d="M3 3l6 6M9 3l-6 6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>` +
    `</button>` +
    `</div>` +
    `<div class="devtools-body">` +
    metricHtml('cpu', 'CPU 占用率', '') +
    metricHtml('gpu', 'GPU 占用率', '') +
    metricHtml(
      'memory',
      '内存占用率',
      `<div class="devtools-metric__meta"><span>已用 / 已分配</span><span data-dev-mem-detail>--</span></div>`,
    ) +
    `<div class="devtools-stats">` +
    `<span>FPS <b data-dev-fps>--</b></span>` +
    `<span class="devtools-sep" aria-hidden="true">·</span>` +
    `<span>帧耗时 <b data-dev-frame>--</b> ms</span>` +
    `</div>` +
    `<div class="devtools-foot">` +
    `<span data-dev-route>home</span>` +
    `<span class="devtools-sep" aria-hidden="true">·</span>` +
    `<span>运行 <span data-dev-uptime>00:00</span></span>` +
    `</div>` +
    `<p class="devtools-legend" title="${LEGEND_TITLE}">主线程估算 · 帧预算估算 · JS 堆已用/已分配</p>` +
    `</div>`;
  return root;
}

function cacheEls() {
  if (!panelEl) {
    els = null;
    return;
  }
  els = {
    head: panelEl.querySelector('[data-dev-drag]'),
    minBtn: panelEl.querySelector('[data-dev-min]'),
    closeBtn: panelEl.querySelector('[data-dev-close]'),
    cpuValue: panelEl.querySelector('[data-dev-metric="cpu"] [data-dev-value]'),
    cpuBar: panelEl.querySelector('[data-dev-metric="cpu"] [data-dev-bar]'),
    gpuValue: panelEl.querySelector('[data-dev-metric="gpu"] [data-dev-value]'),
    gpuBar: panelEl.querySelector('[data-dev-metric="gpu"] [data-dev-bar]'),
    memValue: panelEl.querySelector('[data-dev-metric="memory"] [data-dev-value]'),
    memBar: panelEl.querySelector('[data-dev-metric="memory"] [data-dev-bar]'),
    memDetail: panelEl.querySelector('[data-dev-mem-detail]'),
    memMetric: panelEl.querySelector('[data-dev-metric="memory"]'),
    fps: panelEl.querySelector('[data-dev-fps]'),
    frame: panelEl.querySelector('[data-dev-frame]'),
    route: panelEl.querySelector('[data-dev-route]'),
    uptime: panelEl.querySelector('[data-dev-uptime]'),
  };
}

function renderMetrics() {
  if (!panelEl || !els) return;
  const s = snapshot;
  const setValue = (valueEl, barEl, value, digits, isMemory) => {
    if (!valueEl || !barEl) return;
    if (value == null || !Number.isFinite(value)) {
      valueEl.setAttribute('data-dev-value', '--');
      valueEl.textContent = '--';
      barEl.style.width = '0%';
      barEl.style.minWidth = '0';
      return;
    }
    const v = clamp(value, 0, 100);
    const num = v.toFixed(digits);
    valueEl.setAttribute('data-dev-value', num);
    valueEl.innerHTML = `${num}<span class="devtools-unit">%</span>`;
    barEl.style.width = `${v}%`;
    if (isMemory) barEl.style.minWidth = v > 0 ? '2px' : '0';
  };
  setValue(els.cpuValue, els.cpuBar, s.cpu, 1, false);
  setValue(els.gpuValue, els.gpuBar, s.gpu, 1, false);
  // 内存占用率 = 已用堆 / 已分配堆；极端回退到 used/limit 时数值会很小，用两位小数
  const memDigits = s.memory != null && s.memory < 10 ? 2 : 1;
  setValue(els.memValue, els.memBar, s.memory, memDigits, true);

  if (els.fps) els.fps.textContent = s.fps != null && Number.isFinite(s.fps) ? String(Math.round(s.fps)) : '--';
  if (els.frame) els.frame.textContent = s.frameMs != null && Number.isFinite(s.frameMs) ? s.frameMs.toFixed(1) : '--';
  if (els.memDetail) {
    if (s.usedMB != null && s.totalMB != null) els.memDetail.textContent = `${s.usedMB.toFixed(1)} / ${s.totalMB.toFixed(1)} MB`;
    else if (s.usedMB != null && s.limitMB != null) els.memDetail.textContent = `${s.usedMB.toFixed(1)} / ${Math.round(s.limitMB)} MB`;
    else if (s.usedMB != null) els.memDetail.textContent = `${s.usedMB.toFixed(1)} MB`;
    else els.memDetail.textContent = '--';
  }
  if (els.memMetric) {
    const parts = [];
    if (s.usedMB != null) parts.push(`已用 ${s.usedMB.toFixed(1)} MB`);
    if (s.totalMB != null) parts.push(`已分配 ${s.totalMB.toFixed(1)} MB`);
    if (s.limitMB != null) parts.push(`上限 ${Math.round(s.limitMB)} MB`);
    els.memMetric.title = parts.length
      ? `JS 堆占用率 = 已用堆 / 已分配堆（usedJSHeapSize / totalJSHeapSize）；${parts.join(' / ')}`
      : 'JS 堆占用率：当前浏览器未提供堆内存数据';
  }
  if (els.route) els.route.textContent = s.route;
  if (els.uptime) els.uptime.textContent = formatClock(s.uptimeSec);
  panelEl.classList.toggle('is-paused', !!s.paused);
}

function setMinimized(next, { silent = false } = {}) {
  if (!panelEl) return;
  minimized = !!next;
  panelEl.classList.toggle('is-min', minimized);
  panelEl.dataset.min = minimized ? '1' : '0';
  if (els && els.minBtn) {
    els.minBtn.setAttribute('aria-pressed', minimized ? 'true' : 'false');
    els.minBtn.setAttribute('aria-label', minimized ? '还原调试面板' : '最小化调试面板');
    els.minBtn.title = minimized ? '还原面板' : '最小化';
  }
  if (silent) return;
  // 收起/展开后尺寸变化：等布局稳定再重新限制在视口内
  if (pos != null) scheduleClamp();
}

function applyPos() {
  if (!panelEl || !pos) return;
  panelEl.style.left = `${Math.round(pos.x)}px`;
  panelEl.style.top = `${Math.round(pos.y)}px`;
  panelEl.style.right = 'auto';
}

function clampCurrentPosition() {
  if (!panelEl || pos == null) return;
  const rect = panelEl.getBoundingClientRect();
  const maxX = Math.max(EDGE_MARGIN, window.innerWidth - rect.width - EDGE_MARGIN);
  const maxY = Math.max(EDGE_MARGIN, window.innerHeight - rect.height - EDGE_MARGIN);
  pos = { x: clamp(pos.x, EDGE_MARGIN, maxX), y: clamp(pos.y, EDGE_MARGIN, maxY) };
  applyPos();
}

let clampRaf = 0;
function scheduleClamp() {
  if (clampRaf) return;
  const run = () => {
    clampRaf = 0;
    clampCurrentPosition();
  };
  if (typeof requestAnimationFrame === 'function') clampRaf = requestAnimationFrame(run);
  else run();
}

function resetPosition() {
  pos = null;
  if (panelEl) {
    panelEl.style.left = '';
    panelEl.style.top = '';
    panelEl.style.right = '';
  }
  return getPanelRect();
}

function getPanelRect() {
  if (!panelEl || !panelEl.isConnected) return null;
  const r = panelEl.getBoundingClientRect();
  const round = (n) => Math.round(n * 100) / 100;
  return {
    left: round(r.left),
    top: round(r.top),
    right: round(r.right),
    bottom: round(r.bottom),
    width: round(r.width),
    height: round(r.height),
  };
}

/* ==========================================================================
   三、拖动（Pointer Events：鼠标 / 触摸 / 触控笔）
   ========================================================================== */
function onPointerDown(ev) {
  if (!panelEl || drag) return;
  if (ev.button != null && ev.button !== 0) return;
  const target = ev.target;
  if (target && typeof target.closest === 'function') {
    if (target.closest('button, a, input, select, textarea, [data-dev-no-drag]')) return;
    if (!target.closest('[data-dev-drag]')) return;
  }
  const rect = panelEl.getBoundingClientRect();
  drag = {
    pointerId: ev.pointerId,
    startX: ev.clientX,
    startY: ev.clientY,
    origX: rect.left,
    origY: rect.top,
    w: rect.width,
    h: rect.height,
  };
  pos = { x: rect.left, y: rect.top };
  applyPos();
  panelEl.classList.add('is-dragging');
  if (ev.cancelable) ev.preventDefault();
}

function onPointerMove(ev) {
  if (!drag || !panelEl) return;
  if (drag.pointerId != null && ev.pointerId != null && ev.pointerId !== drag.pointerId) return;
  const maxX = Math.max(EDGE_MARGIN, window.innerWidth - drag.w - EDGE_MARGIN);
  const maxY = Math.max(EDGE_MARGIN, window.innerHeight - drag.h - EDGE_MARGIN);
  const x = clamp(drag.origX + (ev.clientX - drag.startX), EDGE_MARGIN, maxX);
  const y = clamp(drag.origY + (ev.clientY - drag.startY), EDGE_MARGIN, maxY);
  pos = { x, y };
  applyPos();
}

function endDrag() {
  if (!drag) return;
  drag = null;
  if (panelEl) panelEl.classList.remove('is-dragging');
  clampCurrentPosition();
}

function onPointerUp(ev) {
  if (!drag) return;
  if (drag.pointerId != null && ev.pointerId != null && ev.pointerId !== drag.pointerId) return;
  endDrag();
}

function onResize() {
  if (!panelEl) return;
  if (pos != null) scheduleClamp();
}

/* ==========================================================================
   四、指标采样（真实 timing 数据 + 指数平滑）
   - CPU：主线程事件循环滞后比例 + 长任务占比 + 帧超时
   - GPU：帧耗时 / 16.67ms 渲染帧预算（掉帧越高，封顶 100）
   - 内存：JS 堆占用率 = usedJSHeapSize / totalJSHeapSize（已用 / 已分配）；
     used/limit 另存于 memoryPctLimit；performance.memory 缺失时尝试 UA 内存，否则显示 --
   ========================================================================== */
function startLongTasks() {
  stopLongTasks();
  try {
    if (typeof PerformanceObserver !== 'function') return;
    const types = PerformanceObserver.supportedEntryTypes || [];
    if (!types.includes || !types.includes('longtask')) return;
    longTaskObserver = new PerformanceObserver((list) => {
      if (typeof document !== 'undefined' && document.hidden) return;
      try {
        for (const entry of list.getEntries()) {
          const dur = Number(entry && entry.duration) || 0;
          if (dur > 0) perf.longMs += Math.min(dur, 800);
        }
      } catch (err) {
        /* ignore */
      }
    });
    longTaskObserver.observe({ entryTypes: ['longtask'] });
  } catch (err) {
    longTaskObserver = null;
  }
}

function stopLongTasks() {
  if (longTaskObserver) {
    try {
      longTaskObserver.disconnect();
    } catch (err) {
      /* ignore */
    }
    longTaskObserver = null;
  }
}

function resetSampling() {
  const t = nowMs();
  perf.lastProbeTs = t;
  perf.lastFrameTs = 0;
  perf.windowStart = t;
  perf.lagMs = 0;
  perf.lagElapsed = 0;
  perf.longMs = 0;
  perf.frameSum = 0;
  perf.frameCount = 0;
  perf.frameInit = false;
  perf.frameMsEMA = null;
  perf.fpsEMA = null;
  perf.cpuInit = false;
  perf.cpuEMA = null;
  perf.gpuInit = false;
  perf.gpuEMA = null;
  perf.memUsedEMA = null;
  perf.memTotalEMA = null;
  perf.memLimitEMA = null;
  perf.memPct = null;
  perf.memPctLimit = null;
  perf.memUsedMB = null;
  perf.memTotalMB = null;
  perf.memLimitMB = null;
  perf.memorySource = 'none';
}

function frame(ts) {
  rafId = 0;
  if (!enabled || typeof document === 'undefined') return;
  if (!document.hidden) {
    const t = typeof ts === 'number' && Number.isFinite(ts) ? ts : nowMs();
    if (perf.lastFrameTs > 0) {
      const delta = t - perf.lastFrameTs;
      // 忽略切页/挂起后的超长间隔，避免污染帧耗时
      if (delta > 0.5 && delta < 1000) {
        perf.frameSum += delta;
        perf.frameCount += 1;
      }
    }
    perf.lastFrameTs = t;
  } else {
    perf.lastFrameTs = 0;
  }
  if (typeof requestAnimationFrame === 'function') rafId = requestAnimationFrame(frame);
}

function probe() {
  probeTimer = 0;
  if (!enabled) return;
  const t = nowMs();
  if (typeof document !== 'undefined' && !document.hidden && perf.lastProbeTs > 0) {
    const elapsed = t - perf.lastProbeTs;
    // 隐藏页/挂起时定时器会被节流到秒级，这类间隔不计入滞后
    if (elapsed > 0 && elapsed < 400) {
      perf.lagMs += Math.max(0, elapsed - PROBE_MS);
      perf.lagElapsed += elapsed;
    }
  }
  perf.lastProbeTs = t;
  probeTimer = window.setTimeout(probe, PROBE_MS);
}

function readHeapMemory() {
  try {
    const m = typeof performance !== 'undefined' ? performance.memory : null;
    if (!m) return null;
    const used = Number(m.usedJSHeapSize);
    const total = Number(m.totalJSHeapSize);
    const limit = Number(m.jsHeapSizeLimit);
    if (!Number.isFinite(used) || used < 0) return null;
    const t = Number.isFinite(total) && total > 0 ? total : 0;
    const l = Number.isFinite(limit) && limit > 0 ? limit : 0;
    if (t > 0 || l > 0) return { used, total: t, limit: l };
  } catch (err) {
    /* ignore */
  }
  return null;
}

function maybeUaMemory() {
  try {
    if (typeof performance === 'undefined' || typeof performance.measureUserAgentSpecificMemory !== 'function') return;
    if (window.crossOriginIsolated !== true) return;
    const t = Date.now();
    if (uaMemPending || t - uaMemLastAt < 5000) return;
    uaMemPending = true;
    uaMemLastAt = t;
    Promise.resolve(performance.measureUserAgentSpecificMemory()).then(
      (res) => {
        uaMemPending = false;
        if (res && Number.isFinite(Number(res.bytes)) && Number(res.bytes) > 0) uaMemBytes = Number(res.bytes);
      },
      () => {
        uaMemPending = false;
      },
    );
  } catch (err) {
    uaMemPending = false;
  }
}

function tick() {
  tickTimer = 0;
  if (!enabled) return;
  const t = nowMs();
  const elapsed = Math.max(1, t - perf.windowStart);
  const hidden = typeof document !== 'undefined' && document.hidden === true;
  const paused = hidden || (typeof document !== 'undefined' && document.visibilityState === 'hidden');

  /* 帧间隔 → FPS / 帧耗时（rAF 暂停时保留上次值） */
  let frameMsRaw = 0;
  if (perf.frameCount > 0) frameMsRaw = perf.frameSum / perf.frameCount;
  if (!paused && frameMsRaw > 1 && frameMsRaw < 500) {
    perf.frameMsEMA = ema(perf.frameMsEMA, frameMsRaw, 0.35);
    perf.frameInit = true;
    perf.fpsEMA = 1000 / perf.frameMsEMA;
  }

  /* CPU：主线程负载估算 */
  if (!paused) {
    const lagRatio = perf.lagElapsed > 0 ? perf.lagMs / perf.lagElapsed : 0;
    const longRatio = Math.min(1, perf.longMs / elapsed);
    const frameOver = perf.frameMsEMA != null && perf.frameMsEMA > FRAME_BUDGET_MS
      ? Math.min(1.5, (perf.frameMsEMA - FRAME_BUDGET_MS) / FRAME_BUDGET_MS)
      : 0;
    const cpuRaw = clamp(100 * (0.95 * lagRatio + 0.85 * longRatio + 0.28 * frameOver), 0.8, 100);
    perf.cpuEMA = ema(perf.cpuEMA, cpuRaw, 0.38);
    perf.cpuInit = true;

    /* GPU：帧耗时 vs 16.67ms 预算（60fps ≈ 46%，30fps ≈ 84%，20fps 封顶 100） */
    if (perf.frameInit && perf.frameMsEMA != null) {
      const gpuRaw = clamp(8 + (perf.frameMsEMA / FRAME_BUDGET_MS) * 38, 6, 100);
      perf.gpuEMA = ema(perf.gpuEMA, gpuRaw, 0.35);
      perf.gpuInit = true;
    }
  }

  /* 内存：JS 堆占用率 = 已用堆 / 已分配堆（usedJSHeapSize / totalJSHeapSize）
     V8 的 jsHeapSizeLimit 通常为 3–4GB，used/limit 只有 0.x% 观感像坏了；
     用「已用 / 已分配」更直观；used/limit 仍保留在快照 memoryPctLimit 与悬停说明里。 */
  const heap = readHeapMemory();
  if (heap) {
    const usedMB = heap.used / 1048576;
    const totalMB = heap.total > 0 ? heap.total / 1048576 : 0;
    const limitMB = heap.limit > 0 ? heap.limit / 1048576 : 0;
    perf.memUsedEMA = ema(perf.memUsedEMA, usedMB, 0.35);
    perf.memUsedMB = perf.memUsedEMA;
    if (totalMB > 0) {
      perf.memTotalEMA = ema(perf.memTotalEMA, totalMB, 0.35);
      perf.memTotalMB = perf.memTotalEMA;
    }
    if (limitMB > 0) {
      perf.memLimitEMA = ema(perf.memLimitEMA, limitMB, 0.2);
      perf.memLimitMB = perf.memLimitEMA;
    }
    if (perf.memTotalMB != null && perf.memTotalMB > 0) {
      perf.memPct = (perf.memUsedMB / perf.memTotalMB) * 100;
    } else if (perf.memLimitMB != null && perf.memLimitMB > 0) {
      perf.memPct = (perf.memUsedMB / perf.memLimitMB) * 100;
    } else {
      perf.memPct = null;
    }
    perf.memPctLimit = perf.memLimitMB != null && perf.memLimitMB > 0 ? (perf.memUsedMB / perf.memLimitMB) * 100 : null;
    perf.memorySource = 'heap';
  } else {
    maybeUaMemory();
    if (uaMemBytes != null) {
      perf.memUsedEMA = ema(perf.memUsedEMA, uaMemBytes / 1048576, 0.35);
      perf.memUsedMB = perf.memUsedEMA;
      perf.memTotalMB = null;
      perf.memLimitMB = null;
      perf.memPct = null;
      perf.memPctLimit = null;
      perf.memorySource = 'ua';
    } else {
      perf.memorySource = 'none';
    }
  }

  /* 快照 */
  const uptimeSec = typeof performance !== 'undefined' ? performance.now() / 1000 : 0;
  snapshot = {
    cpu: perf.cpuInit && perf.cpuEMA != null ? clamp(perf.cpuEMA, 0, 100) : null,
    gpu: perf.gpuInit && perf.gpuEMA != null ? clamp(perf.gpuEMA, 0, 100) : null,
    memory: perf.memPct != null ? clamp(perf.memPct, 0, 100) : null,
    fps: perf.fpsEMA != null ? perf.fpsEMA : null,
    frameMs: perf.frameMsEMA != null ? perf.frameMsEMA : null,
    usedMB: perf.memUsedMB != null ? perf.memUsedMB : null,
    totalMB: perf.memTotalMB != null ? perf.memTotalMB : null,
    limitMB: perf.memLimitMB != null ? perf.memLimitMB : null,
    memoryPctLimit: perf.memPctLimit != null ? clamp(perf.memPctLimit, 0, 100) : null,
    memorySource: perf.memorySource,
    route: readRoute(),
    uptimeSec,
    updatedAt: Date.now(),
    paused,
  };
  perf.lastRenderAt = t;
  renderMetrics();

  /* 重置本窗口累计 */
  perf.lagMs = 0;
  perf.lagElapsed = 0;
  perf.longMs = 0;
  perf.frameSum = 0;
  perf.frameCount = 0;
  perf.windowStart = t;
  tickTimer = window.setTimeout(tick, TICK_MS);
}

function onVisibilityChange() {
  if (typeof document !== 'undefined' && document.hidden) {
    perf.lagMs = 0;
    perf.lagElapsed = 0;
    perf.longMs = 0;
    perf.frameSum = 0;
    perf.frameCount = 0;
    perf.lastFrameTs = 0;
    perf.lastProbeTs = 0;
  } else {
    perf.lastProbeTs = nowMs();
    perf.lastFrameTs = 0;
    perf.windowStart = nowMs();
    if (panelEl) scheduleClamp();
  }
}

/* ==========================================================================
   五、开启 / 关闭
   ========================================================================== */
function startMetrics() {
  stopMetrics();
  resetSampling();
  snapshot = emptySnapshot();
  startLongTasks();
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibilityChange);
  if (typeof window !== 'undefined') {
    probeTimer = window.setTimeout(probe, PROBE_MS);
    tickTimer = window.setTimeout(tick, TICK_MS);
    if (typeof requestAnimationFrame === 'function') rafId = requestAnimationFrame(frame);
  }
}

function stopMetrics() {
  if (tickTimer) {
    window.clearTimeout(tickTimer);
    tickTimer = 0;
  }
  if (probeTimer) {
    window.clearTimeout(probeTimer);
    probeTimer = 0;
  }
  if (rafId && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
  if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibilityChange);
  stopLongTasks();
}

function mountPanel() {
  if (panelEl && panelEl.isConnected) return;
  if (typeof document === 'undefined' || !document.body) return;
  panelEl = buildPanel();
  document.body.appendChild(panelEl);
  cacheEls();
  minimized = false;
  pos = null;
  drag = null;
  panelEl.classList.remove('is-min', 'is-dragging');
  panelEl.dataset.min = '0';
  if (els && els.minBtn) {
    els.minBtn.setAttribute('aria-pressed', 'false');
    els.minBtn.setAttribute('aria-label', '最小化调试面板');
    els.minBtn.title = '最小化';
  }
  renderMetrics();
}

function unmountPanel() {
  endDrag();
  if (els) {
    if (els.head) els.head.removeEventListener('pointerdown', onPointerDown);
    if (els.minBtn) els.minBtn.removeEventListener('click', onMinClick);
    if (els.closeBtn) els.closeBtn.removeEventListener('click', onCloseClick);
  }
  if (panelEl && panelEl.parentNode) panelEl.parentNode.removeChild(panelEl);
  panelEl = null;
  els = null;
  minimized = false;
  pos = null;
  drag = null;
}

function onMinClick(ev) {
  if (ev) {
    ev.preventDefault();
    ev.stopPropagation();
  }
  setMinimized(!minimized);
}

function onCloseClick(ev) {
  if (ev) {
    ev.preventDefault();
    ev.stopPropagation();
  }
  setEnabled(false, { announce: true, persist: true });
}

function bindPanelEvents() {
  if (!panelEl || !els) return;
  if (els.head) els.head.addEventListener('pointerdown', onPointerDown);
  if (els.minBtn) els.minBtn.addEventListener('click', onMinClick);
  if (els.closeBtn) els.closeBtn.addEventListener('click', onCloseClick);
}

function setEnabled(next, { announce: shouldAnnounce = false, persist = true } = {}) {
  const on = !!next;
  if (enabled === on && (on ? !!panelEl : !panelEl)) {
    if (persist) writeStorage(on);
    return;
  }
  enabled = on;
  if (persist) writeStorage(on);
  if (on) {
    if (typeof document !== 'undefined') {
      if (!document.body) {
        // 极端情况下 body 尚未就绪：等 DOM 就绪再挂载
        document.addEventListener(
          'DOMContentLoaded',
          () => {
            if (enabled && !panelEl) {
              mountPanel();
              bindPanelEvents();
              startMetrics();
            }
          },
          { once: true },
        );
        return;
      }
      mountPanel();
      bindPanelEvents();
    }
    startMetrics();
  } else {
    stopMetrics();
    unmountPanel();
    clickCount = 0;
    firstClickAt = 0;
    lastClickAt = 0;
  }
  if (shouldAnnounce) announce(on ? '开发者模式已开启' : '已关闭开发者模式', on ? 'success' : 'info');
}

/* ==========================================================================
   六、初始化与调试接口
   ========================================================================== */
function bindGlobalEvents() {
  if (typeof document === 'undefined') return;
  document.addEventListener('click', onClickCapture, true);
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    window.addEventListener('blur', endDrag);
  }
}

function buildApi() {
  return {
    version: '4.0',
    enable() {
      setEnabled(true, { announce: true, persist: true });
      return api;
    },
    disable() {
      setEnabled(false, { announce: true, persist: true });
      return api;
    },
    toggle() {
      setEnabled(!enabled, { announce: true, persist: true });
      return api;
    },
    isEnabled() {
      return enabled === true;
    },
    isMinimized() {
      return minimized === true;
    },
    isOpen() {
      return !!(panelEl && panelEl.isConnected);
    },
    minimize(value) {
      setMinimized(value === undefined ? true : !!value);
      return api;
    },
    getMetrics() {
      const memSource = snapshot.memorySource;
      return {
        ...snapshot,
        // 兼容常见字段名：cpu / gpu / memory 为百分比数值（无数据时 null）
        // memory = used/total（已用 / 已分配）；memoryPctLimit = used/limit（原口径，保留备查）
        cpuPct: snapshot.cpu,
        gpuPct: snapshot.gpu,
        memoryPct: snapshot.memory,
        memoryPctTotal: snapshot.memory,
        memoryPctLimit: snapshot.memoryPctLimit,
        memoryLimitPct: snapshot.memoryPctLimit,
        memorySupported: readHeapMemory() != null || uaMemBytes != null,
        memorySource: memSource,
        enabled: enabled === true,
        minimized: minimized === true,
        hidden: typeof document !== 'undefined' && document.hidden === true,
        panelMounted: !!(panelEl && panelEl.isConnected),
        route: readRoute(),
      };
    },
    getPanelRect,
    resetPosition,
    destroy() {
      stopMetrics();
      unmountPanel();
      enabled = false;
      writeStorage(false);
      if (typeof document !== 'undefined') {
        document.removeEventListener('click', onClickCapture, true);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('resize', onResize);
        window.removeEventListener('orientationchange', onResize);
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onPointerUp);
        window.removeEventListener('blur', endDrag);
      }
      initialized = false;
      if (typeof window !== 'undefined' && window.__devtools === api) {
        try {
          delete window.__devtools;
        } catch (err) {
          window.__devtools = undefined;
        }
      }
    },
  };
}

export function initDevTools(opts = {}) {
  const options = opts && typeof opts === 'object' ? opts : {};
  if (initialized) {
    if (typeof options.toast === 'function') toastFn = options.toast;
    return api || (api = buildApi());
  }
  initialized = true;
  toastFn = resolveToast(options.toast);
  api = buildApi();
  if (typeof window !== 'undefined') window.__devtools = api;
  if (typeof document === 'undefined') return api;

  const start = () => {
    bindGlobalEvents();
    if (readStorage()) setEnabled(true, { announce: false, persist: false });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
  return api;
}

export default initDevTools;
