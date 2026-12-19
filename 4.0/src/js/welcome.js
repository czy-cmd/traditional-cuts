/* ==========================================================================
   v4.0 · 首次启动 PCL 风格「关于」欢迎窗
   - 仅首次自动弹出（localStorage['paperBloom.welcome.v4'] !== '1'），首屏渲染后约 600ms 出现
   - 关闭 / 进入 / Esc 写入 '1'；最小化不写入（下次仍会弹出）
   - 可重复播放：window.paperBloom.showWelcome()（重播不要求清 localStorage）
   - 钩子：.pcl-welcome / .pcl-window / [data-pcl-titlebar] / .pcl-titlebar__title[data-dev-title]
           [data-pcl-min] / [data-pcl-close] / [data-pcl-enter] / [data-pcl-github] / [data-pcl-minibar]
   结构、尺寸与开/关窗动效参照 PCL2（FormMain.xaml / FormMain.xaml.vb / MyCard / MyListItem /
   MyButton / MyIconButton / PageOtherAbout），配色改为纸 / 红 / 金。
   ========================================================================== */
import { ABOUT_LINES, ABOUT_REPO_URL, WELCOME_STORAGE_KEY } from './about-content.js';

/* PCL 标题栏 logo（PCL 字样）与右上角图标路径（来自 FormMain.xaml） */
const PCL_LOGO_PATH =
  'M26,29 v-25 h6 a7,7 180 0 1 0,14 h-6 M62.5,6.5 a10,11.5 180 1 0 0,18 M71,2.5 v24.5 h13.5';
const PCL_CLOSE_PATH = 'M2,0 L0,2 8,10 0,18 2,20 10,12 18,20 20,18 12,10 20,2 18,0 10,8 2,0Z';
const PCL_MIN_PATH = 'M0,0 h15 v2 h-15 v-2 Z';

const LINE_ICONS = ['sparkle', 'download', 'grid', 'info', 'heart'];
const AUTO_DELAY_MS = 600;

function readSeen() {
  try {
    return window.localStorage.getItem(WELCOME_STORAGE_KEY) === '1';
  } catch (err) {
    return false;
  }
}

function writeSeen() {
  try {
    window.localStorage.setItem(WELCOME_STORAGE_KEY, '1');
  } catch (err) {
    /* 隐私模式 / 存储不可用时忽略 */
  }
}

export function initWelcome(ctx) {
  let root = null;
  let opener = null;
  let keyHandler = null;
  let drag = null;
  let dragX = 0;
  let dragY = 0;
  let closing = false;
  let autoScheduled = false;
  let autoDone = false;
  let closeTimer = null;

  const icon = (name, size) => (ctx && typeof ctx.icon === 'function' ? ctx.icon(name, size || 16) : '');
  const esc = (text) => (ctx && typeof ctx.esc === 'function' ? ctx.esc(text) : String(text == null ? '' : text));
  const sfx = (name) => {
    try {
      if (ctx && typeof ctx.playSfx === 'function') ctx.playSfx(name || 'click');
    } catch (err) {
      /* ignore */
    }
  };
  const reducedMotion = () => {
    try {
      if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
    } catch (err) {
      /* ignore */
    }
    return !!(document.body && document.body.classList.contains('pb-reduce-motion'));
  };
  const setScrollLock = (on) => {
    document.documentElement.classList.toggle('pcl-scroll-lock', !!on);
  };

  /* ------------------------------ 模板 ------------------------------ */
  function template() {
    const lines = ABOUT_LINES.map(
      (line, i) => `
      <li class="pcl-li">
        <span class="pcl-avatar" aria-hidden="true">${icon(LINE_ICONS[i] || 'info', 16)}</span>
        <p class="pcl-li__text" data-about-line="${i}">${esc(line)}</p>
      </li>`,
    ).join('');
    return `
      <div class="pcl-window" data-pcl-window role="dialog" aria-modal="true" aria-labelledby="pcl-title" aria-describedby="pcl-about-list">
        <div class="pcl-frame" data-pcl-frame>
          <header class="pcl-titlebar" data-pcl-titlebar>
            <div class="pcl-titlebar__left">
              <svg class="pcl-logo" viewBox="0 0 84.5 29" width="39" height="17" aria-hidden="true" focusable="false">
                <path d="${PCL_LOGO_PATH}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
              <span class="pcl-titlebar__title" id="pcl-title" data-dev-title>纸上生花</span>
              <span class="pcl-titlebar__sub">关于</span>
            </div>
            <div class="pcl-titlebar__actions">
              <button type="button" class="pcl-iconbtn" data-pcl-min aria-label="最小化" title="最小化">
                <svg viewBox="0 0 15 2" width="13" height="2" aria-hidden="true" focusable="false"><path d="${PCL_MIN_PATH}" fill="currentColor"/></svg>
              </button>
              <button type="button" class="pcl-iconbtn" data-pcl-close aria-label="关闭" title="关闭">
                <svg viewBox="0 0 20 20" width="13" height="13" aria-hidden="true" focusable="false"><path d="${PCL_CLOSE_PATH}" fill="currentColor"/></svg>
              </button>
            </div>
          </header>
          <div class="pcl-body pb-scroll">
            <section class="pcl-card" aria-labelledby="pcl-card-title">
              <h2 class="pcl-card__title" id="pcl-card-title">关于</h2>
              <ul class="pcl-list" id="pcl-about-list" aria-label="关于内容">${lines}</ul>
            </section>
            <div class="pcl-actions">
              <button type="button" class="pcl-btn pcl-btn--primary" data-pcl-enter>进入</button>
              <a class="pcl-btn pcl-btn--ghost" data-pcl-github href="${esc(ABOUT_REPO_URL)}" target="_blank" rel="noopener noreferrer">GitHub 仓库</a>
            </div>
            <p class="pcl-foot">首次启动 · 关于</p>
          </div>
        </div>
      </div>
      <button type="button" class="pcl-minibar" data-pcl-minibar hidden aria-label="展开「关于」窗口" title="展开「关于」窗口">
        <svg class="pcl-logo" viewBox="0 0 84.5 29" width="30" height="13" aria-hidden="true" focusable="false">
          <path d="${PCL_LOGO_PATH}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
        <span class="pcl-minibar__title">纸上生花</span>
        <span class="pcl-minibar__sub">关于</span>
        <span class="pcl-minibar__restore" aria-hidden="true">${icon('arrowRight', 12)}</span>
      </button>`;
  }

  /* ------------------------------ 焦点 / 键盘 ------------------------------ */
  function windowEl() {
    return root ? root.querySelector('.pcl-window') : null;
  }
  function titlebarEl() {
    return root ? root.querySelector('.pcl-titlebar') : null;
  }
  function minibarEl() {
    return root ? root.querySelector('[data-pcl-minibar]') : null;
  }
  function isMinimized() {
    return !!(root && root.classList.contains('is-minimized'));
  }
  function focusPrimary() {
    if (!root || isMinimized()) return;
    const btn = root.querySelector('[data-pcl-enter]');
    if (btn && typeof btn.focus === 'function') {
      try {
        btn.focus({ preventScroll: true });
      } catch (err) {
        /* ignore */
      }
    }
  }
  function focusables() {
    if (!root) return [];
    const scope = isMinimized() ? root : windowEl();
    if (!scope) return [];
    return Array.from(
      scope.querySelectorAll('button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'),
    ).filter((el) => !el.hidden && el.offsetParent !== null);
  }
  function onKeyDown(e) {
    if (!root) return;
    const minimized = isMinimized();
    // 最小化后不拦截页面 / 其它弹层的键盘（小标题栏条是普通按钮，可键盘激活）
    if (minimized) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeWelcome('esc');
      return;
    }
    if (e.key === 'Tab') {
      const list = focusables();
      if (!list.length) return;
      const first = list[0];
      const last = list[list.length - 1];
      const active = document.activeElement;
      if (!root.contains(active)) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    }
  }

  /* ------------------------------ 标题栏拖动（鼠标 / 触摸） ------------------------------ */
  function onTitleDown(e) {
    if (!root || isMinimized() || closing) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.target && e.target.closest && e.target.closest('[data-pcl-min], [data-pcl-close]')) return;
    const win = windowEl();
    if (!win) return;
    const rect = win.getBoundingClientRect();
    drag = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      baseX: dragX,
      baseY: dragY,
      unLeft: rect.left - dragX,
      unTop: rect.top - dragY,
      w: rect.width,
      h: rect.height,
    };
    root.classList.add('is-dragging');
    try {
      e.preventDefault();
    } catch (err) {
      /* ignore */
    }
    window.addEventListener('pointermove', onTitleMove);
    window.addEventListener('pointerup', onTitleUp);
    window.addEventListener('pointercancel', onTitleUp);
  }

  function onTitleMove(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const win = windowEl();
    if (!win || !root) return;
    try {
      e.preventDefault();
    } catch (err) {
      /* ignore */
    }
    const VW = window.innerWidth || 390;
    const VH = window.innerHeight || 844;
    const margin = 8;
    // 窄屏上窗口几乎占满宽度：允许向左滑动（右侧保留 180px，最小化/关闭始终可见），
    // 宽屏上则整个窗口都限制在视口内。
    const compact = drag.w > VW - 40;
    const keepRight = 180;
    let dx = drag.baseX + (e.clientX - drag.startX);
    let dy = drag.baseY + (e.clientY - drag.startY);
    const minDx = compact ? margin - drag.unLeft - Math.max(0, drag.w - keepRight) : margin - drag.unLeft;
    const maxDx = VW - margin - (drag.unLeft + drag.w);
    const minDy = margin - drag.unTop;
    const maxDy = VH - margin - (drag.unTop + drag.h);
    if (maxDx >= minDx) dx = Math.max(minDx, Math.min(maxDx, dx));
    else dx = minDx;
    if (maxDy >= minDy) dy = Math.max(minDy, Math.min(maxDy, dy));
    else dy = minDy;
    dragX = dx;
    dragY = dy;
    win.style.transform = `translate(${dx}px, ${dy}px)`;
  }

  function onTitleUp(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    drag = null;
    if (root) root.classList.remove('is-dragging');
    window.removeEventListener('pointermove', onTitleMove);
    window.removeEventListener('pointerup', onTitleUp);
    window.removeEventListener('pointercancel', onTitleUp);
  }

  function resetDrag() {
    drag = null;
    dragX = 0;
    dragY = 0;
    const win = windowEl();
    if (win) win.style.transform = '';
    if (root) root.classList.remove('is-dragging');
    window.removeEventListener('pointermove', onTitleMove);
    window.removeEventListener('pointerup', onTitleUp);
    window.removeEventListener('pointercancel', onTitleUp);
  }

  /* ------------------------------ 最小化 / 恢复 ------------------------------ */
  function minimize() {
    if (!root || isMinimized() || closing) return;
    const bar = minibarEl();
    const title = titlebarEl();
    resetDrag();
    root.classList.remove('is-opening');
    root.classList.add('is-minimized');
    root.setAttribute('data-pcl-state', 'minimized');
    // 最小化后：当前可见的「标题栏」变成小标题栏条（[data-pcl-titlebar] 始终指向可见的那一条）
    if (title) title.removeAttribute('data-pcl-titlebar');
    if (bar) {
      bar.hidden = false;
      bar.setAttribute('data-pcl-titlebar', '');
    }
    setScrollLock(false);
    if (bar) {
      try {
        bar.focus({ preventScroll: true });
      } catch (err) {
        /* ignore */
      }
    }
  }

  function restore() {
    if (!root || !isMinimized() || closing) return;
    const bar = minibarEl();
    const title = titlebarEl();
    root.classList.remove('is-minimized');
    root.classList.remove('is-opening');
    if (bar) {
      bar.hidden = true;
      bar.removeAttribute('data-pcl-titlebar');
    }
    if (title) title.setAttribute('data-pcl-titlebar', '');
    void root.offsetWidth;
    root.classList.add('is-opening');
    root.setAttribute('data-pcl-state', 'open');
    resetDrag();
    setScrollLock(true);
    window.requestAnimationFrame(() => focusPrimary());
  }

  /* ------------------------------ 打开 / 关闭 ------------------------------ */
  function bind() {
    if (!root) return;
    const title = titlebarEl();
    if (title) title.addEventListener('pointerdown', onTitleDown);

    const minBtn = root.querySelector('[data-pcl-min]');
    if (minBtn) {
      minBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        sfx('click');
        minimize();
      });
    }
    const closeBtn = root.querySelector('[data-pcl-close]');
    if (closeBtn) {
      closeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        sfx('click');
        closeWelcome('close');
      });
    }
    const enterBtn = root.querySelector('[data-pcl-enter]');
    if (enterBtn) {
      enterBtn.addEventListener('click', () => {
        sfx('click');
        closeWelcome('enter');
      });
    }
    const bar = minibarEl();
    if (bar) {
      bar.addEventListener('click', () => {
        sfx('click');
        restore();
      });
    }
    const github = root.querySelector('[data-pcl-github]');
    if (github) github.addEventListener('click', () => sfx('click'));
    root.addEventListener('click', (e) => {
      if (e.target === root && !isMinimized() && !closing) closeWelcome('backdrop');
    });
  }

  function show() {
    if (root) {
      if (isMinimized()) restore();
      else focusPrimary();
      autoDone = true;
      return;
    }
    if (closing) {
      window.setTimeout(() => show(), 300);
      return;
    }
    autoDone = true;
    opener = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
    const el = document.createElement('div');
    el.className = 'pcl-welcome is-opening';
    el.setAttribute('data-pcl-welcome', '1');
    el.setAttribute('data-pcl-state', 'open');
    el.innerHTML = template();
    document.body.appendChild(el);
    root = el;
    dragX = 0;
    dragY = 0;
    bind();
    setScrollLock(true);
    keyHandler = onKeyDown;
    document.addEventListener('keydown', keyHandler, true);
    window.requestAnimationFrame(() => focusPrimary());
  }

  function closeWelcome(reason) {
    if (!root || closing) return;
    closing = true;
    writeSeen();
    const el = root;
    const wasMinimized = el.classList.contains('is-minimized');
    const prevOpener = opener;
    const bar = minibarEl();
    root = null;
    opener = null;
    if (keyHandler) {
      document.removeEventListener('keydown', keyHandler, true);
      keyHandler = null;
    }
    resetDrag();
    setScrollLock(false);
    el.classList.remove('is-opening');
    el.classList.add('is-closing');
    el.setAttribute('data-pcl-state', 'closing');
    if (!wasMinimized) el.classList.remove('is-minimized');
    const wait = reducedMotion() ? 70 : 260;
    if (closeTimer) window.clearTimeout(closeTimer);
    closeTimer = window.setTimeout(() => {
      closeTimer = null;
      if (el.parentNode) el.parentNode.removeChild(el);
      closing = false;
      if (prevOpener && typeof prevOpener.focus === 'function' && document.contains(prevOpener)) {
        try {
          prevOpener.focus({ preventScroll: true });
        } catch (err) {
          /* ignore */
        }
      }
      void reason;
    }, wait);
  }

  function isOpen() {
    return !!root;
  }

  /* ------------------------------ 首次自动弹出 ------------------------------ */
  function scheduleAuto() {
    if (autoScheduled) return;
    autoScheduled = true;
    window.setTimeout(() => {
      if (autoDone || root || closing || readSeen()) return;
      if (document.querySelector('.pcl-welcome')) return;
      show();
    }, AUTO_DELAY_MS);
  }

  const api = { show, close: () => closeWelcome('api'), minimize, restore, isOpen };
  // 暴露给设置「重新播放启动画面」与调试/验收
  if (!window.paperBloom || typeof window.paperBloom !== 'object') window.paperBloom = {};
  window.paperBloom.showWelcome = show;
  try {
    ctx.showWelcome = show;
  } catch (err) {
    /* ignore */
  }

  scheduleAuto();
  return api;
}
