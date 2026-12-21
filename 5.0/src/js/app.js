/* ==========================================================================
   纸上生花 · 应用入口：路由、模块装配、调试接口
   ========================================================================== */
import {
  createContext,
  setNavigator,
  normalizeHash,
  applyMotionClass,
  bindPanel,
  on,
  update,
  go,
  goHome,
  goLearn,
  resetMainLoop,
  getOwnedFlowers,
  getOwnedFlower,
  addOwnedFlower,
  removeOwnedFlower,
  isOwned,
  getCatalogFlower,
  getCatalogByKey,
  catalog,
  backgrounds,
  addHouseSlot,
  addCustomHouseSlot,
  removeHouseSlot,
  placeFlowerInSlot,
  removeFlowerFromSlot,
  resetHouse,
  getHouseSlots,
  getAvailableMounts,
  defaultHouseSlots,
  freshMainLoop,
  toast,
  saveState,
  state,
  requestRedo,
  openFlowerPanel,
  closeFlowerPanel,
} from './core.js';
import { STAGE_DEFS, APP_VERSION } from './data.js';
import { createHomeModule } from './home.js';
import { createOverlays } from './overlays.js';
import { createLearnModule } from './learn.js';
import { createCutModule } from './cut.js';
import { createWorkshopModule } from './workshop.js';
import { createFlowerPanelController } from './panel.js';
import { createHouseModule } from './house.js';
import { initWelcome } from './welcome.js';
import { initDevTools } from './devtools.js';
import { initAmbient } from './ambient.js';

const SCREEN_TITLES = {
  home: '纸上生花 · 剪纸数字工坊',
  house: '我的房子 · 纸上生花',
  cut: '自由裁剪 · 纸上生花',
  workshop: '做一张窗花 · 纸上生花',
};

function parseRoute(cleanHash) {
  const raw = cleanHash.replace(/^#\/?/, '');
  const qIndex = raw.indexOf('?');
  const pathPart = qIndex >= 0 ? raw.slice(0, qIndex) : raw;
  const queryPart = qIndex >= 0 ? raw.slice(qIndex + 1) : '';
  const segs = pathPart.split('/').filter(Boolean);
  const params = new URLSearchParams(queryPart);

  let name = 'home';
  if (segs.length === 0 || segs[0] === 'home') name = 'home';
  else if (segs[0] === 'learn') name = 'learn';
  else if (segs[0] === 'cut') name = 'cut';
  else if (segs[0] === 'house') name = 'house';
  else if (segs[0] === 'workshop') name = 'workshop';
  else name = 'unknown';

  return { clean: cleanHash, name, segs, params };
}

function boot() {
  const screen = document.getElementById('screen');
  const ctx = createContext();
  const overlays = createOverlays(ctx);

  // 「我的窗花」面板控制器（panel.js）
  const panelController = createFlowerPanelController(ctx);
  bindPanel(panelController);

  ctx.openSettings = overlays.openSettings;
  ctx.closeSettings = overlays.closeSettings;

  // 各屏模块
  const home = createHomeModule(ctx, { openSettings: overlays.openSettings });
  const learn = createLearnModule(ctx);
  const cut = createCutModule(ctx);
  const house = createHouseModule(ctx);
  const workshop = createWorkshopModule(ctx);

  const screens = { home, learn, cut, house, workshop };

  let activeName = null;
  let active = null;
  let renderToken = 0;
  let rendering = false;
  let queued = null;
  let renderedHash = null;
  let targetHash = normalizeHash(window.location.hash);

  function closeOverlays() {
    try {
      if (overlays.isOpen && overlays.isOpen()) overlays.closeSettings();
    } catch (err) {
      /* ignore */
    }
    try {
      panelController.close();
    } catch (err) {
      /* ignore */
    }
  }

  function updateTitle(routeName, route) {
    if (routeName === 'learn') {
      const key = route.segs[1] || 'intro';
      const def = STAGE_DEFS.find((s) => s.key === key);
      document.title = `${def ? def.label : '开始学习'} · 纸上生花`;
    } else {
      document.title = SCREEN_TITLES[routeName] || SCREEN_TITLES.home;
    }
  }

  function renderFallback(message) {
    screen.innerHTML = `
      <div style="height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;padding:28px;background:#f7f3ea;color:#1a1a1a;text-align:center;">
        <div style="width:56px;height:56px;border-radius:14px;display:grid;place-items:center;background:#c0392b;color:#fff6e8;font-family:'Songti SC','SimSun',serif;font-size:1.6rem;font-weight:700;">剪</div>
        <h2 style="font-family:'Songti SC','SimSun',serif;letter-spacing:.1em;margin:0;">页面出了点问题</h2>
        <p style="margin:0;color:#6a5a4a;max-width:460px;line-height:1.8;">${ctx.esc(message || '请刷新页面重试，或返回主界面。')}</p>
        <button type="button" class="pb-btn pb-btn--primary" id="pbFallbackHome">回主界面</button>
      </div>`;
    const btn = screen.querySelector('#pbFallbackHome');
    btn?.addEventListener('click', () => navigate('#/home'));
  }

  function navigate(hash) {
    const clean = normalizeHash(hash);
    targetHash = clean;
    if (window.location.hash !== clean) {
      window.location.hash = clean;
    }
    renderRoute(clean);
  }

  async function renderRoute(cleanHash) {
    if (rendering) {
      queued = cleanHash;
      return;
    }
    rendering = true;
    let current = cleanHash;

    try {
      // 解析并纠正无效路由
      let route = parseRoute(current);
      if (route.name === 'unknown') {
        rendering = false;
        navigate('#/home');
        return;
      }
      if (route.name === 'learn' && !route.segs[1]) {
        const idx = Math.max(0, Math.min(7, Number(state.mainLoop.stage) || 0));
        const key = STAGE_DEFS[idx].key;
        rendering = false;
        navigate('#/learn/' + key);
        return;
      }
      if (route.name === 'learn') {
        const def = STAGE_DEFS.find((s) => s.key === route.segs[1]);
        if (!def) {
          rendering = false;
          navigate('#/home');
          return;
        }
        // 直接通过地址进入某阶段时同步状态；进入阶段 7 视为完成
        if (state.mainLoop.stage !== def.index || (def.index === 7 && !state.mainLoop.mainLoopDone)) {
          update((s) => {
            s.mainLoop.stage = def.index;
            s.mainLoop.updatedAt = new Date().toISOString();
            if (def.index === 7) {
              s.mainLoop.mainLoopDone = true;
              if (!s.mainLoop.completedAt) s.mainLoop.completedAt = new Date().toISOString();
            }
          });
        }
      }

      targetHash = current;
      renderedHash = current;
      const token = ++renderToken;

      closeOverlays();

      if (active && typeof active.unmount === 'function') {
        try {
          await active.unmount();
        } catch (err) {
          console.error('[纸上生花] 卸载页面出错：', err);
        }
      }
      if (token !== renderToken) return;

      screen.innerHTML = '';
      window.scrollTo(0, 0);
      const mod = screens[route.name];
      activeName = route.name;
      active = mod;
      document.body.dataset.screen = route.name;
      updateTitle(route.name, route);

      try {
        await mod.mount(screen, route.params, route);
      } catch (err) {
        console.error('[纸上生花] 挂载页面出错：', err);
        renderFallback('请刷新页面重试，或返回主界面。');
      }

      // 移除启动占位
      const bootEl = document.getElementById('pbBoot');
      if (bootEl) bootEl.remove();
    } finally {
      rendering = false;
      if (queued != null) {
        const nextHash = queued;
        queued = null;
        if (nextHash !== renderedHash) {
          renderRoute(nextHash);
        }
      }
    }
  }

  // 路由监听：hashchange 既服务浏览器前进/后退，也服务地址栏手改
  window.addEventListener('hashchange', () => {
    const h = normalizeHash(window.location.hash);
    if (h === targetHash) return;
    targetHash = h;
    renderRoute(h);
  });

  // 让 core 的 go() 使用本路由
  setNavigator(navigate);

  // 动效偏好：跟随设置与系统
  const motionMq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const onMotionChange = () => applyMotionClass();
  if (motionMq?.addEventListener) motionMq.addEventListener('change', onMotionChange);
  else if (motionMq?.addListener) motionMq.addListener(onMotionChange);
  on('state', () => applyMotionClass());
  applyMotionClass();

  // ---------- 调试 / 验收接口（与规格文档一致） ----------
  window.paperBloom = {
    version: APP_VERSION,
    ctx: {
      get state() {
        return state;
      },
      go,
      goHome,
      goLearn,
      resetMainLoop,
      getOwnedFlowers,
      getOwnedFlower,
      addOwnedFlower,
      removeOwnedFlower,
      isOwned,
      requestRedo,
      openFlowerPanel: (...args) => ctx.openFlowerPanel(...args),
      closeFlowerPanel: () => ctx.closeFlowerPanel(),
      toast,
      catalog,
      backgrounds,
    },
  };

  window.mainLoop = {
    start() {
      const ml = state.mainLoop;
      if (ml.mainLoopDone) goLearn(7);
      else if (ml.stage > 0) goLearn(ml.stage);
      else goLearn(0);
    },
    goTo(stage) {
      goLearn(stage);
    },
    next() {
      goLearn(Math.min(7, (Number(state.mainLoop.stage) || 0) + 1));
    },
    prev() {
      goLearn(Math.max(0, (Number(state.mainLoop.stage) || 0) - 1));
    },
    getState() {
      return JSON.parse(JSON.stringify(state.mainLoop));
    },
    reset() {
      resetMainLoop();
      goLearn(0);
    },
  };

  window.flowerStore = {
    getAll() {
      return catalog.map((f) => ({ ...f }));
    },
    getOwned() {
      return getOwnedFlowers();
    },
    addOwned(flower) {
      return addOwnedFlower(flower);
    },
    removeOwned(id) {
      return removeOwnedFlower(id);
    },
    isOwned(id) {
      return isOwned(id);
    },
  };

  window.flowerPanel = {
    open(opts) {
      ctx.openFlowerPanel(opts);
    },
    close() {
      ctx.closeFlowerPanel();
    },
    isOpen() {
      try {
        return typeof panelController.isOpen === 'function' ? !!panelController.isOpen() : false;
      } catch (err) {
        return false;
      }
    },
  };

  window.house = {
    open() {
      go('#/house');
    },
    place(slotId, flowerId) {
      return placeFlowerInSlot(slotId, flowerId);
    },
    remove(slotId) {
      return removeFlowerFromSlot(slotId);
    },
    reset() {
      resetHouse();
    },
    addSlot(mountId) {
      return addHouseSlot(mountId);
    },
    addCustomSlot(input) {
      return addCustomHouseSlot(input);
    },
    removeSlot(slotId) {
      return removeHouseSlot(slotId);
    },
    getLayout() {
      return JSON.parse(JSON.stringify(getHouseSlots()));
    },
    getAvailableMounts() {
      return getAvailableMounts();
    },
    defaultSlots() {
      return defaultHouseSlots();
    },
    getCatalogByKey,
    getCatalogFlower,
  };

  // 暴露给 home 模块的初始 API（home 挂载后会覆盖为完整实现）
  if (home?.homeApi) window.homeScreen = home.homeApi;

  // 初始路由
  const initialHash = normalizeHash(window.location.hash);
  targetHash = initialHash;
  if (window.location.hash !== initialHash) {
    // 空 hash 或非法 hash：写入规范化的 #/home；hashchange 会因 targetHash 已一致而跳过重复渲染
    window.location.hash = initialHash;
  }
  renderRoute(initialHash);

  // v4：首次打开时的 PCL 风格「关于」欢迎窗；开发者模式（连续点击标题 8 次）
  try {
    initWelcome(ctx);
  } catch (err) {
    console.error('[welcome] 初始化失败：', err);
  }
  try {
    initDevTools({ toast });
  } catch (err) {
    console.error('[devtools] 初始化失败：', err);
  }
  // v5.0：我的房子「院子雨声」开关（WebAudio 本地合成；不依赖任何音频文件）
  try {
    initAmbient(ctx);
  } catch (err) {
    console.error('[ambient] 初始化失败：', err);
  }
}

/* --------------------------------------------------------------------------
 * 预加载模式（?preload=1）：给「开局logo」的加载页提供真实进度。
 * 真正做两件事：让浏览器解析/执行下一页的脚本，并逐张解码背景与窗花图片；
 * 每完成一张就通过 postMessage 回报给上层，不再使用假计时器。
 * -------------------------------------------------------------------------- */
function runPreloadMode() {
  const report = (percent, label, done = false) => {
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ source: 'paper-bloom-preload', percent, label, done }, '*');
      }
    } catch (err) {
      /* ignore */
    }
  };
  report(6, '正在初始化…');

  const urls = [];
  (backgrounds || []).forEach((bg) => { if (bg && bg.image) urls.push(bg.image); });
  (catalog || []).forEach((flower) => { if (flower && flower.image) urls.push(flower.image); });
  const total = urls.length;
  if (!total) {
    report(100, '加载完成', true);
    return;
  }

  let done = 0;
  const reportDecoded = () => {
    const pct = Math.min(97, Math.round(10 + (done / total) * 87));
    report(pct, `正在加载页面资源 ${done}/${total}`);
  };
  report(10, `正在加载页面资源 0/${total}`);

  const loadOne = (url) => new Promise((resolve) => {
    const img = new Image();
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      done += 1;
      reportDecoded();
      resolve();
    };
    img.onload = () => {
      if (typeof img.decode === 'function') img.decode().then(finish, finish);
      else finish();
    };
    img.onerror = finish;
    img.src = url;
  });

  Promise.all(urls.map(loadOne)).then(() => report(100, '加载完成', true));
}

let preloadMode = false;
try {
  preloadMode = new URLSearchParams(window.location.search).get('preload') === '1';
} catch (err) {
  preloadMode = false;
}

if (preloadMode) {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', runPreloadMode, { once: true });
  else runPreloadMode();
} else if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
