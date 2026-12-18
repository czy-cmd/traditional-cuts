/* ==========================================================================
   主界面（#/home）：全屏背景轮播 + Logo + 四入口 + 设置弹层
   ========================================================================== */

const CARD_DEFS = [
  {
    key: 'learn',
    index: '壹',
    name: '开始学习',
    desc: '认识剪纸，学纹样与工序',
    icon: 'book',
    label: '开始学习：认识剪纸，学纹样与工序',
  },
  {
    key: 'cut',
    index: '贰',
    name: '自由裁剪',
    desc: '折数、图案、自由创作',
    icon: 'scissors',
    label: '自由裁剪：选择折数与图案，自由创作窗花',
  },
  {
    key: 'house',
    index: '叁',
    name: '我的房子',
    desc: '我的作品与收藏',
    icon: 'house',
    label: '我的房子：在 3D 江南雨夜四合院里贴窗花',
  },
  {
    key: 'settings',
    index: '肆',
    name: '设置',
    desc: '音效、动效与关于',
    icon: 'settings',
    label: '设置：音效、动效与关于',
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

  const reduce = () => ctx.motionReduced();

  function bgUrl(image) {
    return `url("${String(image || '').replace(/"/g, '%22')}")`;
  }

  function getLearnBadge() {
    const ml = ctx.state.mainLoop;
    if (ml.mainLoopDone) return '已完成 · 可回看';
    if (ml.stage > 0) {
      const label = ctx.STAGES[ml.stage]?.label || '';
      return `续学 · ${label}`;
    }
    if (ml.miniGamesDone || (ml.chosenFlowers && ml.chosenFlowers.length)) return '续学 · 进行中';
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
    els.captionText.textContent = bg.caption || '';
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
  }

  function stopTimer() {
    if (timer) {
      window.clearTimeout(timer);
      timer = null;
    }
  }

  function scheduleNext() {
    stopTimer();
    if (!mounted || !running || reduce() || bgs.length < 2) return;
    const delay = 5000 + (Math.random() * 600 - 300);
    timer = window.setTimeout(() => {
      timer = null;
      if (!mounted || !running) return;
      if (reduce()) return;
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
      const ml = ctx.state.mainLoop;
      if (ml.mainLoopDone) {
        ctx.goLearn(7);
        return;
      }
      if (ml.stage > 0) {
        const label = ctx.STAGES[ml.stage]?.label || '';
        ctx.toast(`已为你续上学习进度：${label}`, 'info');
        ctx.goLearn(ml.stage);
        return;
      }
      if (ml.miniGamesDone || (ml.chosenFlowers && ml.chosenFlowers.length)) {
        ctx.toast('已为你续上学习进度', 'info');
        ctx.goLearn(Math.max(1, ml.stage));
        return;
      }
      ctx.goLearn(0);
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
      <div class="home-screen" id="homeStage" aria-label="纸上生花主界面">
        <div class="home-bg" aria-hidden="true">
          <div class="home-bg__layer"></div>
          <div class="home-bg__layer"></div>
          <div class="home-bg__overlay"></div>
          <div class="home-bg__grain"></div>
        </div>
        <div class="home-glow" aria-hidden="true"></div>

        <header class="home-top">
          <div class="home-top__meta">
            <span class="home-top__seal" aria-hidden="true">剪</span>
            <span>中国剪纸 · 人类非物质文化遗产</span>
          </div>
          <div class="home-top__actions">
            <button type="button" class="home-top__btn" id="homeAboutBtn" aria-label="关于与素材来源">
              ${ctx.icon('info', 15)}
              <span>关于与素材</span>
            </button>
          </div>
        </header>

        <main class="home-main pb-scroll">
          <div class="home-brand">
            <div class="home-logo-line" aria-hidden="true">
              <span></span><i>剪</i><span></span>
            </div>
            <h1 class="home-logo" aria-label="纸上生花">纸上生花</h1>
            <p class="home-sub">
              <span>剪纸数字工坊</span>
              <span class="home-sub__dot" aria-hidden="true"></span>
              <span>一纸一剪，让传统在手心开花</span>
            </p>
          </div>

          <section class="home-cards" aria-label="功能入口">
            ${CARD_DEFS.map(
              (card, i) => `
              <button type="button" class="home-card" data-go="${card.key}" style="--i:${i}" aria-label="${ctx.esc(card.label)}">
                <span class="home-card__index" aria-hidden="true">${card.index}</span>
                <span class="home-card__icon" aria-hidden="true">${ctx.icon(card.icon, 36)}</span>
                <span class="home-card__text">
                  <span class="home-card__name">${ctx.esc(card.name)}</span>
                  <span class="home-card__desc">${ctx.esc(card.desc)}</span>
                </span>
                <span class="home-card__arrow" aria-hidden="true">${ctx.icon('arrowRight', 20)}</span>
              </button>`,
            ).join('')}
          </section>
        </main>

        <footer class="home-footer">
          <div class="home-caption" aria-live="polite">
            <div class="home-caption__title"></div>
            <div class="home-caption__text"></div>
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

    // 预加载全部背景（均为内联 data URL，不产生网络请求）
    if (!preloaders.length) {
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
    root.querySelector('#homeAboutBtn').addEventListener('click', () => {
      ctx.playSfx('click');
      openSettings('about');
    });
    root.querySelector('#homePrev').addEventListener('click', prevBackground);
    root.querySelector('#homeNext').addEventListener('click', nextBackground);

    document.addEventListener('visibilitychange', onVisibilityChange);

    stateOff = ctx.on('state', () => {
      if (!mounted) return;
      updateLearnBadge();
      if (reduce()) stopTimer();
      else if (running && !timer) scheduleNext();
    });

    start();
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
