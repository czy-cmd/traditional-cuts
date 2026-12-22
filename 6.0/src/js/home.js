/* ==========================================================================
   主界面（#/home）：全屏背景轮播 + Logo + 四入口（开始学习 / 自由裁剪 / 我的房子 / 设置）+ 告示/设置
   ========================================================================== */

const CARD_DEFS = [
  {
    key: 'learn',
    name: '开始学习',
    icon: 'book',
    label: '开始学习',
  },
  {
    key: 'cut',
    name: '自由裁剪',
    icon: 'scissors',
    label: '自由裁剪',
  },
  {
    key: 'house',
    name: '我的房子',
    icon: 'house',
    label: '我的房子',
  },
  {
    key: 'settings',
    name: '设置',
    icon: 'settings',
    label: '设置',
  },
];

export function createHomeModule(ctx, deps = {}) {
  const openSettings = typeof deps.openSettings === 'function' ? deps.openSettings : () => {};
  const bgs = ctx.backgrounds || [];
  const preloaders = [];

  let rootEl = null;
  let els = null;
  let mounted = false;
  let running = false;
  let timer = null;
  let captionTimer = null;
  let activeLayer = 0;
  let currentIndex = 0;
  let stateOff = null;
  let hasMountedOnce = false;
  let cleanupFns = [];

  const reduce = () => ctx.motionReduced();

  function bgUrl(image) {
    return `url("${String(image || '').replace(/"/g, '%22')}")`;
  }

  function getLearnBadge() {
    const ml = ctx.state.mainLoop;
    const rewards = (ctx.state.learn && ctx.state.learn.rewards) || {};
    if (ml.mainLoopDone && Object.keys(rewards).length >= 8) return '已完成';
    if (ml.stage > 0) {
      const label = ctx.STAGES[ml.stage]?.label || '';
      return `继续学习 · ${label}`;
    }
    if (ml.updatedAt || (ml.chosenFlowers && ml.chosenFlowers.length)) return '继续学习';
    return '';
  }

  function updateLearnBadge() {
    if (!els) return;
    const card = els.cards.querySelector('[data-go="learn"]');
    const nameEl = card?.querySelector('.home-card__name');
    if (!nameEl) return;
    const badge = getLearnBadge();
    let badgeEl = nameEl.querySelector('.home-card__badge');
    if (!badge) {
      if (badgeEl) badgeEl.remove();
      return;
    }
    if (!badgeEl) {
      badgeEl = document.createElement('span');
      badgeEl.className = 'home-card__badge';
      nameEl.appendChild(badgeEl);
    }
    badgeEl.textContent = badge;
  }

  function updateDots() {
    if (!els) return;
    els.dots.querySelectorAll('.home-dot').forEach((dot, i) => {
      const active = i === currentIndex;
      dot.classList.toggle('is-active', active);
      dot.setAttribute('aria-current', active ? 'true' : 'false');
      dot.setAttribute('aria-label', active ? `当前背景：${bgs[i]?.title || '第 ' + (i + 1) + ' 张'}` : `切换到背景：${bgs[i]?.title || '第 ' + (i + 1) + ' 张'}`);
    });
  }

  function updateCaption(animate) {
    if (!els) return;
    const bg = bgs[currentIndex];
    if (!bg) return;
    els.captionTitle.textContent = bg.title || '';
    if (els.captionText) els.captionText.textContent = bg.caption || '';
    const credit = bg.credit || {};
    const parts = [];
    if (credit.author) parts.push(credit.author);
    if (credit.license) parts.push(credit.license);
    if (parts.length) parts.push('Wikimedia Commons');
    els.captionCredit.textContent = parts.length ? parts.join(' · ') : '';
    els.captionCredit.title = credit.sourceUrl || '';
    els.caption.classList.remove('is-in');
    window.clearTimeout(captionTimer);
    if (animate && !reduce()) {
      // 触发一次重排后再淡入
      void els.caption.offsetWidth;
      captionTimer = window.setTimeout(() => {
        if (els) els.caption.classList.add('is-in');
      }, 30);
    } else {
      els.caption.classList.add('is-in');
    }
  }

  function updateChrome(animate) {
    updateDots();
    updateCaption(animate);
    updateLearnBadge();
    if (els?.stage) {
      const bg = bgs[currentIndex];
      els.stage.setAttribute('aria-label', `纸上生花主界面，当前背景：${bg?.title || '剪纸'}`);
    }
  }

  /**
   * 切换到指定背景。
   * @param {number} index 目标索引（自动取模）
   * @param {boolean} immediate 是否立即切换（无过渡）
   */
  function show(index, immediate = false) {
    if (!bgs.length) return;
    const len = bgs.length;
    currentIndex = ((index % len) + len) % len;
    if (!mounted || !els) return;
    const bg = bgs[currentIndex];

    if (immediate || reduce()) {
      const incoming = els.layers[activeLayer];
      const outgoing = els.layers[1 - activeLayer];
      incoming.style.transition = 'none';
      outgoing.style.transition = 'none';
      incoming.style.backgroundImage = bgUrl(bg.image);
      incoming.style.opacity = '1';
      outgoing.style.opacity = '0';
      void incoming.offsetWidth;
      incoming.style.transition = '';
      outgoing.style.transition = '';
    } else {
      const nextLayer = 1 - activeLayer;
      const incoming = els.layers[nextLayer];
      const outgoing = els.layers[activeLayer];
      incoming.style.transition = 'none';
      incoming.style.backgroundImage = bgUrl(bg.image);
      incoming.style.opacity = '0';
      // 确保新图层从透明开始，再开启交叉淡化
      void incoming.offsetWidth;
      incoming.style.transition = 'opacity 0.8s ease';
      outgoing.style.transition = 'opacity 0.8s ease';
      incoming.style.opacity = '1';
      outgoing.style.opacity = '0';
      activeLayer = nextLayer;
    }
    updateChrome(!immediate);
    if (currentIndex === 4 && typeof ctx.unlockEgg === 'function') ctx.unlockEgg('wanjia');
  }

  function stopTimer() {
    if (timer) {
      window.clearTimeout(timer);
      timer = null;
    }
  }

  function homeAutoplayOn() {
    const st = (ctx.state && ctx.state.settings) || {};
    if (st.homeAutoplay === false || st.safeMode) return false;
    return true;
  }

  function scheduleNext() {
    stopTimer();
    if (!mounted || !running || reduce() || bgs.length < 2 || !homeAutoplayOn()) return;
    const st = (ctx.state && ctx.state.settings) || {};
    const base = Math.max(3, Number(st.homeInterval) || 5) * 1000;
    const delay = base + (Math.random() * 600 - 300);
    timer = window.setTimeout(() => {
      timer = null;
      if (!mounted || !running) return;
      if (reduce() || !homeAutoplayOn()) return;
      show(currentIndex + 1, false);
      scheduleNext();
    }, delay);
  }

  function start() {
    running = true;
    if (mounted) scheduleNext();
  }

  function stop() {
    running = false;
    stopTimer();
  }

  function nextBackground() {
    if (!mounted) return currentIndex;
    ctx.playSfx('click');
    show(currentIndex + 1, false);
    if (running) scheduleNext();
    return currentIndex;
  }

  function prevBackground() {
    if (!mounted) return currentIndex;
    ctx.playSfx('click');
    show(currentIndex - 1, false);
    if (running) scheduleNext();
    return currentIndex;
  }

  function runCardAction(section) {
    ctx.playSfx('click');
    if (section === 'settings') {
      openSettings('prefs');
      return;
    }
    if (section === 'learn') {
      ctx.go('#/learn');
      return;
    }
    if (section === 'cut') {
      ctx.go('#/cut');
      return;
    }
    if (section === 'house') {
      ctx.go('#/house');
    }
  }

  function goTo(section) {
    const key = String(section || '').replace(/^#?\/?/, '');
    if (key === 'settings') {
      openSettings('prefs');
      return;
    }
    if (['learn', 'cut', 'house'].includes(key)) runCardAction(key);
  }

  function onVisibilityChange() {
    if (!mounted) return;
    if (document.hidden) stopTimer();
    else if (running) scheduleNext();
  }

  function buildDots() {
    if (!els) return;
    els.dots.innerHTML = '';
    bgs.forEach((bg, i) => {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = 'home-dot' + (i === currentIndex ? ' is-active' : '');
      dot.setAttribute('aria-label', `切换到背景：${bg.title || '第 ' + (i + 1) + ' 张'}`);
      dot.setAttribute('aria-current', i === currentIndex ? 'true' : 'false');
      dot.addEventListener('click', () => {
        if (i === currentIndex) return;
        ctx.playSfx('click');
        show(i, false);
        if (running) scheduleNext();
      });
      els.dots.appendChild(dot);
    });
  }

  function mount(root) {
    rootEl = root;
    mounted = true;
    root.innerHTML = `
      <div class="home-screen${hasMountedOnce ? ' is-return' : ''}" id="homeStage" aria-label="纸上生花主界面">
        <div class="home-bg" aria-hidden="true">
          <div class="home-bg__layer"></div>
          <div class="home-bg__layer"></div>
          <div class="home-bg__overlay"></div>
          <div class="home-bg__grain"></div>
        </div>
        <div class="home-glow" aria-hidden="true"></div>

        <header class="home-top">
          ${(ctx.state.settings && ctx.state.settings.safeMode) ? `<button type="button" class="home-safe" id="homeSafeExit">安全模式 · 点击退出</button>` : ''}
          <div class="home-top__actions">
            <button type="button" class="home-top__btn" id="homeNoticeBtn" aria-label="打开告示" title="告示">
              ${ctx.icon('info', 15)}
              <span>告示</span>
            </button>
          </div>
        </header>

        <main class="home-main pb-scroll">
          <div class="home-brand">
            <div class="home-logo-line" aria-hidden="true">
              <span></span><i data-home-seal role="button" tabindex="0" aria-label="剪">剪</i><span></span>
            </div>
            <h1 class="home-logo" aria-label="纸上生花" data-dev-title>纸上生花</h1>
            <p class="home-sub">传承之上的万家灯火</p>
          </div>

          <section class="home-cards" aria-label="功能入口">
            ${CARD_DEFS.map((card, i) => {
              if (card.href) {
                return `
              <a class="home-card home-card--link" href="${ctx.esc(card.href)}" target="_blank" rel="noopener" style="--i:${i}" aria-label="${ctx.esc(card.label)}">
                <span class="home-card__icon" aria-hidden="true">${ctx.icon(card.icon, 36)}</span>
                <span class="home-card__text">
                  <span class="home-card__name">${ctx.esc(card.name)}</span>
                </span>
                <span class="home-card__arrow" aria-hidden="true">${ctx.icon('arrowRight', 20)}</span>
              </a>`;
              }
              return `
              <button type="button" class="home-card" data-go="${card.key}" style="--i:${i}" aria-label="${ctx.esc(card.label)}">
                <span class="home-card__icon" aria-hidden="true">${ctx.icon(card.icon, 36)}</span>
                <span class="home-card__text">
                  <span class="home-card__name">${ctx.esc(card.name)}</span>
                </span>
                <span class="home-card__arrow" aria-hidden="true">${ctx.icon('arrowRight', 20)}</span>
              </button>`;
            }).join('')}
          </section>
        </main>

        <footer class="home-footer">
          <div class="home-caption" aria-live="polite">
            <div class="home-caption__title"></div>
            <div class="home-caption__credit"></div>
          </div>
          <div class="home-dots" role="group" aria-label="背景切换"></div>
          <div class="home-arrows" role="group" aria-label="切换背景">
            <button type="button" class="home-arrow" id="homePrev" aria-label="上一张背景">${ctx.icon('arrowLeft', 20)}</button>
            <button type="button" class="home-arrow" id="homeNext" aria-label="下一张背景">${ctx.icon('arrowRight', 20)}</button>
          </div>
        </footer>
      </div>`;

    const layers = Array.from(root.querySelectorAll('.home-bg__layer'));
    els = {
      stage: root.querySelector('#homeStage'),
      cards: root.querySelector('.home-cards'),
      caption: root.querySelector('.home-caption'),
      captionTitle: root.querySelector('.home-caption__title'),
      captionText: root.querySelector('.home-caption__text'),
      captionCredit: root.querySelector('.home-caption__credit'),
      dots: root.querySelector('.home-dots'),
      layers,
    };

    // 预加载全部背景（均为内联 data URL，不产生网络请求）；高级里可禁用
    const st0 = ctx.state.settings || {};
    if (!preloaders.length && !st0.killPreload && !st0.safeMode) {
      bgs.forEach((bg) => {
        const img = new Image();
        img.decoding = 'async';
        img.src = bg.image;
        preloaders.push(img);
      });
    }

    buildDots();

    // 首次进入：立即显示当前背景（回访时接着上次那张），整体由 CSS 入场动效淡入
    activeLayer = 0;
    if (bgs.length) {
      layers[0].style.transition = 'none';
      layers[0].style.backgroundImage = bgUrl(bgs[currentIndex].image);
      layers[0].style.opacity = '1';
      layers[1].style.opacity = '0';
      void layers[0].offsetWidth;
      layers[0].style.transition = '';
    }
    updateChrome(false);

    root.querySelector('.home-cards').addEventListener('click', (e) => {
      const card = e.target.closest('[data-go]');
      if (!card || !root.contains(card)) return;
      runCardAction(card.getAttribute('data-go'));
    });
    // 顶部小按钮 = 告示：再次展示「首次打开」的关于告示（欢迎窗）；设置只保留首页卡片一个入口
    root.querySelector('#homeNoticeBtn').addEventListener('click', () => {
      ctx.playSfx('click');
      const showNotice =
        (window.paperBloom && typeof window.paperBloom.showWelcome === 'function' && window.paperBloom.showWelcome) ||
        (typeof ctx.showWelcome === 'function' ? ctx.showWelcome : null);
      if (typeof showNotice === 'function') {
        try {
          showNotice();
          return;
        } catch (err) {
          console.warn('[home] 打开告示失败，回退到设置-关于：', err);
        }
      }
      openSettings('about');
    });
    root.querySelector('#homePrev').addEventListener('click', prevBackground);
    root.querySelector('#homeNext').addEventListener('click', nextBackground);

    // 彩蛋：印章连点 5 次 / 老玩家密码后点印章
    let sealClicks = 0;
    let sealTimer = null;
    let konamiReady = false;
    const konamiSeq = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'KeyB', 'KeyA'];
    let konamiPos = 0;
    const sealEl = root.querySelector('[data-home-seal]');
    const clickSeal = () => {
      if (!sealEl) return;
      ctx.playSfx('click');
      if (konamiReady) {
        konamiReady = false;
        sealEl.classList.remove('is-rainbow');
        if (typeof ctx.unlockEgg === 'function') ctx.unlockEgg('konami');
        return;
      }
      sealClicks += 1;
      sealEl.classList.add('is-spin');
      window.setTimeout(() => sealEl.classList.remove('is-spin'), 520);
      if (sealTimer) window.clearTimeout(sealTimer);
      sealTimer = window.setTimeout(() => { sealClicks = 0; }, 1600);
      if (sealClicks >= 5) {
        sealClicks = 0;
        if (typeof ctx.unlockEgg === 'function') ctx.unlockEgg('yinzhang');
      }
    };
    sealEl?.addEventListener('click', clickSeal);
    sealEl?.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); clickSeal(); } });
    const onKeySeq = (e) => {
      const code = e.code || e.key;
      if (code === konamiSeq[konamiPos]) {
        konamiPos += 1;
        if (konamiPos >= konamiSeq.length) {
          konamiPos = 0;
          konamiReady = true;
          sealEl?.classList.add('is-rainbow');
          ctx.toast('好像有什么被唤醒了…点一下「剪」试试', 'info');
        }
      } else {
        konamiPos = code === konamiSeq[0] ? 1 : 0;
      }
    };
    document.addEventListener('keydown', onKeySeq);
    root.querySelector('#homeSafeExit')?.addEventListener('click', () => {
      ctx.update((s) => { s.settings.safeMode = false; });
      window.location.reload();
    });

    // 高级设置事件：杀死预加载 / 释放缓存 / 清空背景缓存 / 重置设置
    const killPreload = () => {
      for (const img of preloaders) { try { img.src = ''; } catch (err) { /* ignore */ } }
      preloaders.length = 0;
      stopTimer();
    };
    const restorePreload = () => {
      if (!preloaders.length) bgs.forEach((bg) => { const img = new Image(); img.decoding = 'async'; img.src = bg.image; preloaders.push(img); });
    };
    const onSettingsReset = () => { stopTimer(); if (running) scheduleNext(); restorePreload(); };
    const onVis = onVisibilityChange;
    window.addEventListener('pb:kill-preload', killPreload);
    window.addEventListener('pb:preload-restore', restorePreload);
    window.addEventListener('pb:release-cache', killPreload);
    window.addEventListener('pb:clear-bg-cache', killPreload);
    window.addEventListener('pb:settings-reset', onSettingsReset);
    cleanupFns.push(() => {
      window.removeEventListener('pb:kill-preload', killPreload);
      window.removeEventListener('pb:preload-restore', restorePreload);
      window.removeEventListener('pb:release-cache', killPreload);
      window.removeEventListener('pb:clear-bg-cache', killPreload);
      window.removeEventListener('pb:settings-reset', onSettingsReset);
      document.removeEventListener('keydown', onKeySeq);
    });

    document.addEventListener('visibilitychange', onVis);

    const syncSafeBanner = () => {
      const want = !!(ctx.state.settings && ctx.state.settings.safeMode);
      const cur = root.querySelector('.home-safe');
      if (want && !cur) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'home-safe';
        b.id = 'homeSafeExit';
        b.textContent = '安全模式 · 点击退出';
        b.addEventListener('click', () => {
          ctx.update((s) => { s.settings.safeMode = false; });
          window.location.reload();
        });
        root.querySelector('.home-top')?.prepend(b);
      } else if (!want && cur) {
        cur.remove();
      }
    };
    let lastAutoKey = '';
    stateOff = ctx.on('state', () => {
      if (!mounted) return;
      syncSafeBanner();
      updateLearnBadge();
      const st = ctx.state.settings || {};
      const autoKey = `${st.homeAutoplay}|${st.homeInterval}|${st.safeMode}|${st.motion}`;
      if (autoKey !== lastAutoKey) {
        lastAutoKey = autoKey;
        stopTimer();
        if (!reduce() && running && homeAutoplayOn()) scheduleNext();
      } else if (reduce()) stopTimer();
      else if (running && !timer && homeAutoplayOn()) scheduleNext();
    });
    lastAutoKey = `${(ctx.state.settings || {}).homeAutoplay}|${(ctx.state.settings || {}).homeInterval}|${(ctx.state.settings || {}).safeMode}|${(ctx.state.settings || {}).motion}`;
    hasMountedOnce = true;
    window.homeScreen = {
      start,
      stop,
      nextBackground,
      prevBackground,
      goTo,
      getState: () => ({
        index: currentIndex,
        running,
        mounted,
        reduced: reduce(),
        total: bgs.length,
        title: bgs[currentIndex]?.title || '',
      }),
    };
  }

  function unmount() {
    mounted = false;
    stop();
    window.clearTimeout(captionTimer);
    captionTimer = null;
    document.removeEventListener('visibilitychange', onVisibilityChange);
    for (const fn of cleanupFns.splice(0)) {
      try { fn(); } catch (err) { /* ignore */ }
    }
    if (stateOff) {
      stateOff();
      stateOff = null;
    }
    els = null;
    if (rootEl) rootEl.innerHTML = '';
    rootEl = null;
  }

  return {
    mount,
    unmount,
    homeApi: { start, stop, nextBackground, prevBackground, goTo, getState: () => ({ index: currentIndex, running, mounted, reduced: reduce(), total: bgs.length }) },
  };
}
