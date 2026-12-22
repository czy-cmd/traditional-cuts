/* ==========================================================================
   v5.0 · 院子雨声（本地 WebAudio 合成，无音频文件 / 无网络请求）
   - 只在「我的房子」(#/house) 出现开关：注入 .house-top__right（找不到回退 .house-top）
   - 打开：白/粉噪 + 棕噪 经过滤波与缓慢 LFO，合成柔和雨声；关闭：约 320ms 淡出后停节点
   - 离开 #/house（去 home/learn/cut 等）即停止并移除按钮；再次进入默认关
   - 沉浸模式顶栏隐藏：按钮随顶栏隐藏，雨声继续；退出沉浸按钮仍在
   - 尊重设置 sound：关闭时点按钮只提示不播放；播放中去设置关音效会立即停止
   - 页面隐藏时淡出并挂起 AudioContext；恢复可见时若原本开着则尝试续播（需手势时下次点击恢复）
   - 接口：export function initAmbient(ctx)；window.__ambient = { supported, isOn, toggle, start, stop, level }
   ========================================================================== */

let initialized = false;
let api = null;

/* ------------------------------ 合成参数 ------------------------------ */
// 噪声循环长度：4.2 秒（随机噪声循环接缝几乎听不出）；立体声左右独立噪声，轻微空间感
const NOISE_SECONDS = 4.2;
// 噪声 RMS 目标（生成后归一化；峰值再做软限幅）
const PINK_RMS = 0.22;
const BROWN_RMS = 0.20;
// 三层雨声（最终音量由 master 控制；实测整体 RMS ≈ 0.035–0.05，安静不刺耳）
const MASTER_GAIN = 0.9; // 最终总音量（线性）
const LAYERS = [
  // 细雨丝：高频“沙沙”声（highpass ~480Hz + lowpass ~5.2kHz），缓慢起伏
  { name: 'hiss', buffer: 'pink', filters: [{ type: 'highpass', freq: 480, q: 0.7 }, { type: 'lowpass', freq: 5200, q: 0.6 }], gain: 0.30, lfoFreq: 0.063, lfoDepth: 0.09, offset: 0.0 },
  // 雨幕主体：中频“哗”的一层（带通 ~1.5kHz），稍快一点起伏
  { name: 'body', buffer: 'pink', filters: [{ type: 'bandpass', freq: 1500, q: 0.55 }], gain: 0.14, lfoFreq: 0.107, lfoDepth: 0.045, offset: 1.37 },
  // 屋檐/雨幕底噪：低频 ~150Hz 以下（棕噪），最慢的一层呼吸
  { name: 'rumble', buffer: 'brown', filters: [{ type: 'lowpass', freq: 150, q: 0.7 }], gain: 0.20, lfoFreq: 0.041, lfoDepth: 0.05, offset: 0.61 },
];
const FADE_IN_SEC = 0.9;
const FADE_OUT_SEC = 0.32;
const STOP_DELAY_MS = 380;
const RESUME_TIMEOUT_MS = 450;

/* ------------------------------ 小工具 ------------------------------ */
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function getAudioContextCtor() {
  try {
    return window.AudioContext || window.webkitAudioContext || null;
  } catch (err) {
    return null;
  }
}

/* ------------------------------ 状态 ------------------------------ */
let ctxRef = null;
let ac = null;
let graph = null; // { master, analyser, nodes: [] }
let buffers = null; // { pink, brown }（按 AudioContext 缓存）
let on = false; // 用户意图 / 按钮状态（true=雨声开）
let starting = null; // 正在启动的 Promise
let busy = false; // 点击处理中（防连点）
let pendingCleanup = null; // { timer, graph }：淡出后待拆的旧图
let hiddenTimer = null;
let stopTimer = null;
let retryTimers = [];
let syncTimer = null;
let btn = null;
let observer = null;
let initializedLocal = false;
let bound = false;
let soundUnsub = null;
let hiddenSuspend = false;

function el(id) {
  return document.getElementById(id);
}

function isHouseHash() {
  try {
    const raw = String(window.location.hash || '').replace(/^#\/?/, '');
    const path = raw.split('?')[0].replace(/\/+$/, '');
    return path === 'house' || path.startsWith('house/');
  } catch (err) {
    return false;
  }
}

function soundEnabled() {
  try {
    const s = ctxRef && ctxRef.state && ctxRef.state.settings;
    if (s && s.safeMode) return false;
    return !s || s.sound !== false;
  } catch (err) {
    return true;
  }
}

function masterTarget() {
  try {
    const s = ctxRef && ctxRef.state && ctxRef.state.settings;
    const v = s && Number.isFinite(Number(s.volume)) ? Number(s.volume) : 100;
    return MASTER_GAIN * Math.max(0, Math.min(100, v)) / 100;
  } catch (err) {
    return MASTER_GAIN;
  }
}

function icon(name, size) {
  try {
    if (ctxRef && typeof ctxRef.icon === 'function') return ctxRef.icon(name, size || 16);
  } catch (err) {
    /* ignore */
  }
  return '';
}

function toast(message, type) {
  try {
    if (ctxRef && typeof ctxRef.toast === 'function') ctxRef.toast(message, type || 'info');
  } catch (err) {
    /* ignore */
  }
}

/* ------------------------------ 噪声缓冲 ------------------------------ */
function normalizeNoise(arr, targetRms) {
  let sum = 0;
  for (let i = 0; i < arr.length; i++) sum += arr[i] * arr[i];
  const rms = Math.sqrt(sum / Math.max(1, arr.length)) || 1e-6;
  const k = targetRms / rms;
  for (let i = 0; i < arr.length; i++) arr[i] = clamp(arr[i] * k, -0.92, 0.92);
  return arr;
}

function makePinkChannel(len) {
  const out = new Float32Array(len);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99765 * b0 + white * 0.099046;
    b1 = 0.963 * b1 + white * 0.2965164;
    b2 = 0.57 * b2 + white * 1.0526913;
    out[i] = (b0 + b1 + b2 + white * 0.1848) * 0.11;
  }
  // 去直流（Paul Kellet 输出可能有极小直流，低通后更明显）
  let mean = 0;
  for (let i = 0; i < len; i++) mean += out[i];
  mean /= len;
  for (let i = 0; i < len; i++) out[i] -= mean;
  return normalizeNoise(out, PINK_RMS);
}

function makeBrownChannel(len) {
  const out = new Float32Array(len);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    last = (last + 0.02 * white) / 1.02;
    out[i] = last * 3.5;
  }
  let mean = 0;
  for (let i = 0; i < len; i++) mean += out[i];
  mean /= len;
  for (let i = 0; i < len; i++) out[i] -= mean;
  return normalizeNoise(out, BROWN_RMS);
}

function ensureBuffers(context) {
  if (buffers) return buffers;
  const sr = Math.max(8000, context.sampleRate || 48000);
  const len = Math.floor(sr * NOISE_SECONDS);
  const pink = context.createBuffer(2, len, sr);
  const brown = context.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    pink.copyToChannel(makePinkChannel(len), ch);
    brown.copyToChannel(makeBrownChannel(len), ch);
  }
  buffers = { pink, brown };
  return buffers;
}

/* ------------------------------ AudioContext / 图 ------------------------------ */
function ensureContext() {
  if (ac && ac.state !== 'closed') return ac;
  const Ctor = getAudioContextCtor();
  if (!Ctor) return null;
  try {
    try {
      ac = new Ctor({ latencyHint: 'playback' });
    } catch (err) {
      ac = new Ctor();
    }
  } catch (err) {
    ac = null;
    return null;
  }
  if (ac && typeof ac.addEventListener === 'function') {
    // 上下文被系统/浏览器挂起时同步一下按钮（不自动恢复，等用户手势或可见性恢复）
    try {
      ac.addEventListener('statechange', () => {
        if (!on) return;
        if (ac && ac.state === 'running' && hiddenSuspend) {
          hiddenSuspend = false;
          if (graph) rampMaster(graph, masterTarget(), 0.35);
        }
      });
    } catch (err) {
      /* ignore */
    }
  }
  return ac;
}

async function tryResume(timeoutMs) {
  if (!ac) return false;
  if (ac.state === 'running') return true;
  try {
    await Promise.race([Promise.resolve(ac.resume()).catch(() => {}), sleep(timeoutMs || RESUME_TIMEOUT_MS)]);
  } catch (err) {
    /* ignore */
  }
  return !!ac && ac.state === 'running';
}

function rampMaster(g, to, seconds) {
  if (!g || !g.master || !ac) return;
  try {
    const t = ac.currentTime;
    const param = g.master.gain;
    let from = MASTER_GAIN;
    try {
      from = typeof param.value === 'number' ? param.value : MASTER_GAIN;
    } catch (err) {
      from = MASTER_GAIN;
    }
    param.cancelScheduledValues(t);
    param.setValueAtTime(clamp(from, 0, MASTER_GAIN), t);
    if (!(seconds > 0)) param.setValueAtTime(clamp(to, 0, MASTER_GAIN), t);
    else param.linearRampToValueAtTime(clamp(to, 0, MASTER_GAIN), t + seconds);
  } catch (err) {
    /* ignore */
  }
}

function buildGraph() {
  if (!ac) return false;
  if (graph) return true;
  const noise = ensureBuffers(ac);
  const master = ac.createGain();
  master.gain.value = 0;
  master.connect(ac.destination);

  // 给测试/调试用：不接 destination 的旁路分析器（不影响声音）
  let analyser = null;
  try {
    analyser = ac.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.4;
    master.connect(analyser);
  } catch (err) {
    analyser = null;
  }

  const nodes = [];
  const sourceNodes = [];
  for (const layer of LAYERS) {
    const src = ac.createBufferSource();
    src.buffer = noise[layer.buffer] || noise.pink;
    src.loop = true;
    let tail = src;
    for (const f of layer.filters || []) {
      const bq = ac.createBiquadFilter();
      bq.type = f.type;
      bq.frequency.value = f.freq;
      if (typeof f.q === 'number') bq.Q.value = f.q;
      tail.connect(bq);
      tail = bq;
      nodes.push(bq);
    }
    const gainNode = ac.createGain();
    gainNode.gain.value = layer.gain;
    tail.connect(gainNode);
    gainNode.connect(master);
    nodes.push(gainNode);

    // 缓慢 LFO：让雨声有“一阵一阵”的呼吸，而不是死板的噪声
    let lfo = null;
    let lfoGain = null;
    if (layer.lfoFreq && layer.lfoDepth) {
      lfo = ac.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = layer.lfoFreq;
      lfoGain = ac.createGain();
      lfoGain.gain.value = layer.lfoDepth;
      lfo.connect(lfoGain);
      lfoGain.connect(gainNode.gain);
      nodes.push(lfo, lfoGain);
    }
    try {
      src.start(0, layer.offset || 0);
    } catch (err) {
      try {
        src.start(0);
      } catch (e) {
        /* ignore */
      }
    }
    if (lfo) {
      try {
        lfo.start(0);
      } catch (err) {
        /* ignore */
      }
    }
    sourceNodes.push(src);
  }

  graph = { master, analyser, nodes, sources: sourceNodes, created: Date.now() };
  return true;
}

function teardownGraph(g) {
  if (!g) return;
  try {
    for (const s of g.sources || []) {
      try {
        s.stop(0);
      } catch (err) {
        /* already stopped */
      }
      try {
        s.disconnect();
      } catch (err) {
        /* ignore */
      }
    }
  } catch (err) {
    /* ignore */
  }
  try {
    for (const n of g.nodes || []) {
      try {
        if (typeof n.stop === 'function') n.stop(0);
      } catch (err) {
        /* ignore */
      }
      try {
        n.disconnect();
      } catch (err) {
        /* ignore */
      }
    }
  } catch (err) {
    /* ignore */
  }
  try {
    g.master.disconnect();
  } catch (err) {
    /* ignore */
  }
  try {
    if (g.analyser) g.analyser.disconnect();
  } catch (err) {
    /* ignore */
  }
}

function flushPendingCleanup() {
  if (!pendingCleanup) return;
  clearTimeout(pendingCleanup.timer);
  const g = pendingCleanup.graph;
  pendingCleanup = null;
  teardownGraph(g);
}

function suspendContextSoon() {
  if (!ac || ac.state === 'closed' || ac.state === 'suspended') return;
  try {
    const p = ac.suspend();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch (err) {
    /* ignore */
  }
}

/* ------------------------------ 启停 ------------------------------ */
function readLevel() {
  try {
    if (!graph || !graph.analyser) return { rms: 0, peak: 0 };
    const buf = new Float32Array(graph.analyser.fftSize);
    graph.analyser.getFloatTimeDomainData(buf);
    let sum = 0;
    let peak = 0;
    for (let i = 0; i < buf.length; i++) {
      const v = buf[i];
      sum += v * v;
      if (Math.abs(v) > peak) peak = Math.abs(v);
    }
    return { rms: Math.sqrt(sum / buf.length), peak };
  } catch (err) {
    return { rms: 0, peak: 0 };
  }
}

async function start(reason) {
  const fromClick = reason === 'click';
  if (!getAudioContextCtor()) {
    toast('当前浏览器不支持雨声', 'info');
    updateButton();
    return false;
  }
  if (!soundEnabled()) {
    toast('音效已关闭，可在设置 → 通用里打开', 'info');
    updateButton();
    return false;
  }
  if (on && graph) {
    // 已经在播；若因自动播放策略/可见性被挂起，则尝试恢复
    const ok = await tryResume(RESUME_TIMEOUT_MS);
    if (ok) {
      hiddenSuspend = false;
      rampMaster(graph, masterTarget(), 0.35);
    }
    updateButton();
    return true;
  }
  if (starting) return starting;

  starting = (async () => {
    const context = ensureContext();
    if (!context) {
      toast('当前浏览器不支持雨声', 'info');
      updateButton();
      return false;
    }
    flushPendingCleanup();
    // 必须先 resume（真实点击在手势内，通常立刻 running；API 调用可能等手势）
    if (context.state !== 'running') {
      await tryResume(RESUME_TIMEOUT_MS);
    }
    const built = buildGraph();
    if (!built) {
      toast('当前浏览器不支持雨声', 'info');
      updateButton();
      return false;
    }
    on = true;
    hiddenSuspend = false;
    rampMaster(graph, masterTarget(), FADE_IN_SEC);
    updateButton();
    if (context.state !== 'running') {
      // 自动播放策略拦截：先保持“开”，下次点击/可见性恢复时再 resume
      try {
        const p = context.resume();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch (err) {
        /* ignore */
      }
    }
    if (fromClick) toast('已开启院子雨声。', 'info');
    return true;
  })();

  try {
    return await starting;
  } finally {
    starting = null;
  }
}

function stop(reason) {
  const fromClick = reason === 'click';
  const wasOn = on || !!graph || !!pendingCleanup;
  on = false;
  hiddenSuspend = false;
  updateButton();
  if (hiddenTimer) {
    clearTimeout(hiddenTimer);
    hiddenTimer = null;
  }
  if (stopTimer) {
    clearTimeout(stopTimer);
    stopTimer = null;
  }
  if (pendingCleanup) {
    if (fromClick) toast('已关闭院子雨声。', 'info');
    return;
  }
  if (!graph) {
    if (ac && ac.state === 'running' && wasOn) suspendContextSoon();
    if (fromClick && wasOn) toast('已关闭院子雨声。', 'info');
    return;
  }
  const g = graph;
  graph = null;
  rampMaster(g, 0, FADE_OUT_SEC);
  const timer = setTimeout(() => {
    if (pendingCleanup && pendingCleanup.graph === g) pendingCleanup = null;
    teardownGraph(g);
    if (ac && ac.state === 'running') suspendContextSoon();
  }, STOP_DELAY_MS);
  pendingCleanup = { timer, graph: g };
  if (fromClick) toast('已关闭院子雨声。', 'info');
}

let rainToggleCount = 0;
function noteRainToggle() {
  rainToggleCount += 1;
  if (rainToggleCount >= 3 && ctxRef && typeof ctxRef.unlockEgg === 'function') {
    ctxRef.unlockEgg('leisheng');
    try { if (typeof ctxRef.toast === 'function') ctxRef.toast('夜雨剪春韭，新炊间黄粱。', 'info'); } catch (err) { /* ignore */ }
  }
}
async function toggle(reason) {
  if (on) {
    stop(reason || 'api');
    return false;
  }
  const started = await start(reason || 'api');
  if (started) {
    noteRainToggle();
  }
  return started;
}

/* ------------------------------ 按钮 / DOM ------------------------------ */
function createButton() {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'house-toggle house-ambient';
  b.setAttribute('data-house-ambient', '');
  b.setAttribute('data-ambient-state', 'off');
  b.setAttribute('aria-pressed', 'false');
  b.setAttribute('aria-label', '打开院子雨声');
  b.title = '打开院子雨声（本地合成，无音频文件）';
  b.innerHTML =
    '<span class="house-ambient__icon" aria-hidden="true"></span>' +
    '<span class="house-toggle__text house-ambient__text">雨声</span>' +
    '<span class="house-ambient__dot" aria-hidden="true"></span>';
  b.addEventListener('click', onClick);
  // 防止事件冒泡到房子的根级点击处理（不触发视角/选中/其它 data-act）
  b.addEventListener('pointerdown', (ev) => {
    ev.stopPropagation();
  });
  const iconEl = b.querySelector('.house-ambient__icon');
  if (iconEl) {
    iconEl.innerHTML = icon('volumeOff', 16);
    iconEl.dataset.icon = 'volumeOff';
  }
  return b;
}

async function onClick(ev) {
  try {
    ev.preventDefault();
    ev.stopPropagation();
  } catch (err) {
    /* ignore */
  }
  if (busy) return;
  busy = true;
  try {
    if (!on) {
      const ok = await start('click');
      if (ok) noteRainToggle();
    } else if (ac && ac.state !== 'running') {
      // 因自动播放策略/可见性被挂起：这次点击先尝试恢复（保持开），恢复失败再关
      const ok = await tryResume(RESUME_TIMEOUT_MS);
      if (ok && graph) {
        hiddenSuspend = false;
        rampMaster(graph, masterTarget(), 0.35);
        updateButton();
      } else {
        stop('click');
      }
    } else {
      stop('click');
    }
  } finally {
    busy = false;
  }
}

function updateButton() {
  if (!btn) return;
  const pressed = on ? 'true' : 'false';
  if (btn.getAttribute('aria-pressed') !== pressed) btn.setAttribute('aria-pressed', pressed);
  btn.setAttribute('data-ambient-state', on ? 'on' : 'off');
  const label = on ? '关闭院子雨声' : '打开院子雨声';
  if (btn.getAttribute('aria-label') !== label) btn.setAttribute('aria-label', label);
  btn.title = on ? '关闭院子雨声（本地合成，无音频文件）' : '打开院子雨声（本地合成，无音频文件）';
  const iconEl = btn.querySelector('.house-ambient__icon');
  if (iconEl) {
    const want = on ? 'volume' : 'volumeOff';
    if (iconEl.dataset.icon !== want) {
      iconEl.innerHTML = icon(want, 16);
      iconEl.dataset.icon = want;
    }
  }
  const textEl = btn.querySelector('.house-ambient__text');
  if (textEl) {
    const t = on ? '雨声 开' : '雨声';
    if (textEl.textContent !== t) textEl.textContent = t;
  }
}

function findTarget() {
  const screen = el('screen');
  if (!screen) return null;
  const house = screen.querySelector('.house-screen');
  if (!house) return null;
  return house.querySelector('.house-top__right') || house.querySelector('.house-top');
}

function removeButton() {
  if (btn && btn.parentElement) {
    try {
      btn.remove();
    } catch (err) {
      /* ignore */
    }
  }
  try {
    document.querySelectorAll('[data-house-ambient]').forEach((node) => {
      if (node !== btn) node.remove();
    });
  } catch (err) {
    /* ignore */
  }
}

function ensureButton() {
  if (!ctxRef) return false;
  const target = findTarget();
  if (!target) return false;
  if (!btn) btn = createButton();
  try {
    document.querySelectorAll('[data-house-ambient]').forEach((node) => {
      if (node !== btn) node.remove();
    });
  } catch (err) {
    /* ignore */
  }
  if (btn.parentElement !== target) target.appendChild(btn);
  updateButton();
  return true;
}

function scheduleSync(delay) {
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncTimer = null;
    sync();
  }, typeof delay === 'number' ? delay : 60);
}

function sync() {
  if (!initializedLocal) return;
  if (isHouseHash()) {
    ensureButton();
  } else {
    removeButton();
    if (on || graph || pendingCleanup) stop('route');
  }
}

function scheduleRetries() {
  for (const t of retryTimers) clearTimeout(t);
  retryTimers = [];
  for (const ms of [0, 90, 240, 520, 1000, 1800]) {
    retryTimers.push(
      setTimeout(() => {
        sync();
      }, ms),
    );
  }
}

/* ------------------------------ 事件 ------------------------------ */
function onHashChange() {
  sync();
  if (isHouseHash()) scheduleRetries();
}

function onVisibility() {
  if (!initializedLocal) return;
  if (document.hidden) {
    if (!on || !ac || !graph) return;
    // 先淡出，再挂起 AudioContext；回来时若原本开着再恢复
    hiddenSuspend = true;
    rampMaster(graph, 0, 0.16);
    if (hiddenTimer) clearTimeout(hiddenTimer);
    hiddenTimer = setTimeout(() => {
      hiddenTimer = null;
      if (document.hidden && on && ac && ac.state === 'running') suspendContextSoon();
    }, 230);
  } else {
    if (hiddenTimer) {
      clearTimeout(hiddenTimer);
      hiddenTimer = null;
    }
    if (!on || !ac) return;
    (async () => {
      const ok = await tryResume(RESUME_TIMEOUT_MS);
      if (ok && graph && on) {
        hiddenSuspend = false;
        rampMaster(graph, masterTarget(), 0.35);
      }
    })();
  }
}

function onPageHide() {
  // 页面关闭/切走：立即停节点并关闭上下文，避免残留声音
  initializedLocal = false;
  if (hiddenTimer) {
    clearTimeout(hiddenTimer);
    hiddenTimer = null;
  }
  if (stopTimer) {
    clearTimeout(stopTimer);
    stopTimer = null;
  }
  for (const t of retryTimers) clearTimeout(t);
  retryTimers = [];
  if (syncTimer) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }
  if (pendingCleanup) {
    clearTimeout(pendingCleanup.timer);
    pendingCleanup = null;
  }
  if (graph) {
    const g = graph;
    graph = null;
    teardownGraph(g);
  }
  if (ac) {
    try {
      const p = ac.close();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (err) {
      /* ignore */
    }
  }
  ac = null;
  buffers = null;
  on = false;
  updateButton();
}

function bind() {
  if (bound) return;
  bound = true;
  window.addEventListener('hashchange', onHashChange);
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', onPageHide);
  window.addEventListener('beforeunload', onPageHide);
  try {
    const screen = el('screen');
    if (screen && typeof MutationObserver === 'function') {
      observer = new MutationObserver(() => {
        if (!initializedLocal) return;
        // 防抖：房子挂载/卸载、顶栏重绘、路由切换统一走 sync
        scheduleSync(50);
      });
      observer.observe(screen, { childList: true, subtree: true });
    }
  } catch (err) {
    observer = null;
  }
  try {
    if (ctxRef && typeof ctxRef.on === 'function') {
      soundUnsub = ctxRef.on('state', () => {
        if (!initializedLocal) return;
        // 设置里关掉音效：立即停止正在播放的雨声（不弹 toast，设置面板里已有反馈）
        if (!soundEnabled() && (on || graph || pendingCleanup)) stop('sound-off');
        else if (graph && on) {
          try { rampMaster(graph, masterTarget(), 0.15); } catch (err) { /* ignore */ }
        }
        updateButton();
      });
    }
  } catch (err) {
    soundUnsub = null;
  }
}

/* ------------------------------ 初始化 ------------------------------ */
export function initAmbient(ctx) {
  if (initialized) return api;
  initialized = true;
  ctxRef = ctx || null;
  initializedLocal = true;
  bind();

  if (!btn) btn = createButton();
  sync();
  scheduleRetries();

  api = {
    supported: () => !!getAudioContextCtor(),
    isOn: () => on,
    toggle: (reason) => toggle(reason || 'api'),
    start: (reason) => start(reason || 'api'),
    stop: (reason) => stop(reason || 'api'),
    // 额外调试接口（不改变规格要求的 5 个方法）：读取当前雨声输出的 RMS / 峰值
    level: () => readLevel(),
  };
  try {
    window.__ambient = api;
  } catch (err) {
    /* ignore */
  }
  return api;
}

export default initAmbient;
