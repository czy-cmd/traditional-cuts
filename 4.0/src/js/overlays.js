/* ==========================================================================
   v4.0 · 全局设置弹层（现代设置中心：通用 / 关于 / 素材）
   - 桌面：左侧导航 + 右侧内容；移动端：顶部横向 tabs + 全屏 sheet
   - 通用：音效（#ovSoundToggle）、动效（.ov-segment__btn[data-motion]）、重置全部数据（#ovResetBtn）
   - 关于：品牌头 + ABOUT_LINES 逐字 5 行 + GitHub 仓库 + 重新播放启动画面
   - 素材：背景照片 5 张 + 窗花照片 10 张（.ov-credit，可点来源，保留 CC BY-SA 署名）
   - 接口：openSettings(tab) / closeSettings() / isOpen() / open / close；兼容旧 'prefs' → 'general'
   ========================================================================== */
import { ABOUT_LINES, ABOUT_REPO_URL } from './about-content.js';

/* ------------------------------ 完全重置 ------------------------------ */
// 清掉本应用所有本地数据：v1–v4 存档、告示已读标记、开发者模式开关等（只删本应用的 key，不动同源其他页面）
function clearAllAppStorage() {
  try {
    const ls = window.localStorage;
    const keys = [];
    for (let i = 0; i < ls.length; i++) {
      const k = ls.key(i);
      if (k && (k.startsWith('paperBloom.') || k.startsWith('pb.') || k.toLowerCase().includes('paperbloom'))) keys.push(k);
    }
    for (const k of keys) ls.removeItem(k);
    // 兜底：已知 key 再删一次
    for (const k of [
      'paperBloom.state.v4',
      'paperBloom.state.v3',
      'paperBloom.state.v2',
      'paperBloom.state.v1',
      'paperBloom.welcome.v4',
      'paperBloom.devtools.enabled',
    ]) {
      try {
        ls.removeItem(k);
      } catch (err) {
        /* ignore */
      }
    }
  } catch (err) {
    /* 隐私模式/存储不可用：忽略 */
  }
  try {
    const ss = window.sessionStorage;
    const keys = [];
    for (let i = 0; i < ss.length; i++) {
      const k = ss.key(i);
      if (k && (k.startsWith('paperBloom.') || k.startsWith('pb.') || k.toLowerCase().includes('paperbloom'))) keys.push(k);
    }
    for (const k of keys) ss.removeItem(k);
  } catch (err) {
    /* ignore */
  }
}

// 重置后：先尝试关闭当前网页/窗口；浏览器通常只允许脚本关闭由脚本打开的窗口，
// 关不掉就从开场 Logo（开局logo.html?launch=1）重新走一遍。
function leaveForFreshStart() {
  let closed = false;
  try {
    window.close();
    closed = !!window.closed;
  } catch (err) {
    closed = false;
  }
  if (closed) return;
  window.setTimeout(() => {
    try {
      const base = window.location.href.split('#')[0];
      window.location.replace(new URL('开局logo.html?launch=1', base).href);
    } catch (err) {
      try {
        window.location.reload();
      } catch (e) {
        /* ignore */
      }
    }
  }, 460);
}

const TABS = [
  { id: 'general', label: '通用', icon: 'settings' },
  { id: 'about', label: '关于', icon: 'info' },
  { id: 'credits', label: '素材', icon: 'eye' },
];

const MOTION_OPTIONS = [
  ['auto', '跟随系统'],
  ['reduce', '减少动效'],
  ['full', '完整动效'],
];

export function createOverlays(ctx) {
  let backdrop = null;
  let panel = null;
  let tab = 'general';
  let opener = null;
  let keyHandler = null;
  let closing = false;

  function version() {
    return String(ctx.VERSION || '4.0.0');
  }

  function normalizeTab(value) {
    const v = String(value == null ? '' : value);
    if (v === 'prefs') return 'general';
    return TABS.some((t) => t.id === v) ? v : 'general';
  }

  /* ------------------------------ 素材条目 ------------------------------ */
  function creditMeta(credit) {
    const c = credit || {};
    const parts = [];
    if (c.author) parts.push(c.author);
    if (c.license) parts.push(c.license);
    return parts.length ? parts.join(' · ') : '内置生成图';
  }

  function creditCard(item) {
    const c = item.credit || {};
    const hasSource = !!c.sourceUrl;
    const tag = hasSource ? 'a' : 'div';
    const attrs = hasSource
      ? ` href="${ctx.esc(c.sourceUrl)}" target="_blank" rel="noopener noreferrer"`
      : '';
    const label = item.name || item.title || '剪纸素材';
    return `
      <${tag} class="ov-credit"${attrs}${hasSource ? ` aria-label="${ctx.esc(label + '，在新窗口打开来源页')}"` : ''}>
        <img class="ov-credit__thumb" src="${item.image}" alt="${ctx.esc(label)}" loading="lazy" draggable="false" />
        <span class="ov-credit__text">
          <span class="ov-credit__name">${ctx.esc(label)}</span>
          <span class="ov-credit__meta">${ctx.esc(creditMeta(c))}</span>
        </span>
        ${hasSource ? `<span class="ov-credit__tag">来源${ctx.icon('arrowRight', 13)}</span>` : ''}
      </${tag}>`;
  }

  /* ------------------------------ 通用 ------------------------------ */
  function generalHtml() {
    const s = ctx.state.settings || {};
    const sound = s.sound !== false;
    const motion = ['auto', 'reduce', 'full'].includes(s.motion) ? s.motion : 'auto';
    return `
      <section class="ov-section" aria-labelledby="ov-sec-prefs">
        <h3 class="ov-section__title" id="ov-sec-prefs">声音与动效</h3>
        <div class="ov-card">
          <div class="ov-row">
            <span class="ov-row__icon" aria-hidden="true">${ctx.icon(sound ? 'volume' : 'volumeOff', 20)}</span>
            <div class="ov-row__text">
              <div class="ov-row__label" id="ov-sound-label">音效</div>
              <div class="ov-row__desc">点击与操作提示音</div>
            </div>
            <button type="button" class="ov-switch" id="ovSoundToggle" role="switch" aria-checked="${sound ? 'true' : 'false'}" aria-labelledby="ov-sound-label">
              <span class="pb-sr-only">音效开关</span>
            </button>
          </div>
          <div class="ov-row ov-row--motion">
            <span class="ov-row__icon" aria-hidden="true">${ctx.icon('motion', 20)}</span>
            <div class="ov-row__text">
              <div class="ov-row__label" id="ov-motion-label">动效</div>
              <div class="ov-row__desc">控制背景轮播与界面过渡</div>
            </div>
            <div class="ov-segment" role="group" aria-labelledby="ov-motion-label">
              ${MOTION_OPTIONS.map(
                ([key, label]) =>
                  `<button type="button" class="ov-segment__btn${motion === key ? ' is-active' : ''}" data-motion="${key}" aria-pressed="${motion === key ? 'true' : 'false'}">${label}</button>`,
              ).join('')}
            </div>
          </div>
        </div>
      </section>
      <section class="ov-section" aria-labelledby="ov-sec-data">
        <h3 class="ov-section__title" id="ov-sec-data">数据</h3>
        <div class="ov-card">
          <div class="ov-row">
            <span class="ov-row__icon ov-row__icon--danger" aria-hidden="true">${ctx.icon('reset', 20)}</span>
            <div class="ov-row__text">
              <div class="ov-row__label" id="ov-reset-label">重置全部数据</div>
              <div class="ov-row__desc">清空学习进度、窗花、房子布置与设置</div>
            </div>
            <button type="button" class="ov-danger-btn" id="ovResetBtn" aria-labelledby="ov-reset-label">重置</button>
          </div>
        </div>
        <p class="ov-note">仅保存在本机浏览器</p>
      </section>`;
  }

  /* ------------------------------ 关于 ------------------------------ */
  function aboutHtml() {
    const lines = ABOUT_LINES.map(
      (line, i) => `
      <li class="ov-aboutline">
        <span class="ov-aboutline__text" data-about-line="${i}">${ctx.esc(line)}</span>
      </li>`,
    ).join('');
    return `
      <div class="ov-about">
        <div class="ov-brandcard">
          <div class="ov-brandcard__text">
            <div class="ov-brandcard__name">纸上生花</div>
            <div class="ov-brandcard__sub">剪纸数字工坊</div>
            <div class="ov-brandcard__ver">版本 ${ctx.esc(version())}</div>
          </div>
        </div>
        <section class="ov-section" aria-labelledby="ov-sec-about">
          <h3 class="ov-section__title" id="ov-sec-about">关于</h3>
          <div class="ov-card ov-card--about">
            <ul class="ov-aboutlines" id="ov-aboutlines">${lines}</ul>
          </div>
        </section>
        <div class="ov-about__actions">
          <a class="ov-linkbtn" id="ovGithubLink" data-ov-github href="${ctx.esc(ABOUT_REPO_URL)}" target="_blank" rel="noopener noreferrer"><span>GitHub 仓库</span></a>
          <button type="button" class="ov-linkbtn" id="ovReplayWelcome"><span>重新播放启动画面</span></button>
        </div>
      </div>`;
  }

  /* ------------------------------ 素材 ------------------------------ */
  function creditsHtml() {
    const bgs = Array.isArray(ctx.backgrounds) ? ctx.backgrounds : [];
    const flowers = Array.isArray(ctx.catalog) ? ctx.catalog : [];
    const bgItems = bgs.map((bg) => creditCard({ name: bg.title, image: bg.image, credit: bg.credit })).join('');
    const flowerItems = flowers.map((f) => creditCard(f)).join('');
    return `
      <div class="ov-credits-wrap">
        <section class="ov-section" aria-labelledby="ov-sec-bg">
          <h3 class="ov-section__title" id="ov-sec-bg"><span>背景照片</span><span class="ov-count">${bgs.length} 张</span></h3>
          <div class="ov-credits" id="ovCreditsBg">${bgItems}</div>
        </section>
        <section class="ov-section" aria-labelledby="ov-sec-flower">
          <h3 class="ov-section__title" id="ov-sec-flower"><span>窗花照片</span><span class="ov-count">${flowers.length} 张</span></h3>
          <div class="ov-credits" id="ovCreditsFlower">${flowerItems}</div>
        </section>
        <p class="ov-note">照片来自 Wikimedia Commons；CC BY-SA 素材保留署名，点击条目查看原图与授权。</p>
      </div>`;
  }

  /* ------------------------------ 渲染 ------------------------------ */
  function render() {
    if (!panel) return;
    panel.innerHTML = `
      <div class="ov-layout">
        <aside class="ov-side">
          <div class="ov-side__brand">
            <span class="ov-brandmark ov-brandmark--sm" aria-hidden="true">剪</span>
            <div class="ov-side__brandtext">
              <div class="ov-side__name">纸上生花</div>
              <div class="ov-side__sub">设置</div>
            </div>
          </div>
          <nav class="ov-nav" role="tablist" aria-label="设置分类">
            ${TABS.map(
              (t) => `
            <button type="button" class="ov-tab${t.id === tab ? ' is-active' : ''}" role="tab" id="ovTab-${t.id}" data-tab="${t.id}" aria-selected="${t.id === tab ? 'true' : 'false'}" aria-controls="ovBody" tabindex="${t.id === tab ? '0' : '-1'}">
              ${ctx.icon(t.icon, 16)}<span>${t.label}</span>
            </button>`,
            ).join('')}
          </nav>
          <div class="ov-side__foot">纸上生花 v${ctx.esc(version())} · 本地存储</div>
        </aside>
        <section class="ov-main">
          <header class="ov-head">
            <h2 class="ov-title" id="ov-settings-title">设置</h2>
            <button type="button" class="ov-close" id="ovCloseBtn" aria-label="关闭" title="关闭">${ctx.icon('close', 20)}</button>
          </header>
          <div class="ov-body pb-scroll" id="ovBody" role="tabpanel" aria-labelledby="ovTab-${tab}">
            ${tab === 'general' ? generalHtml() : tab === 'about' ? aboutHtml() : creditsHtml()}
          </div>
        </section>
      </div>`;
    bind();
  }

  function switchTab(next) {
    const target = normalizeTab(next);
    if (target === tab) return;
    ctx.playSfx('click');
    tab = target;
    render();
    panel?.querySelector(`.ov-tab[data-tab="${tab}"]`)?.focus();
  }

  function bind() {
    if (!panel) return;
    panel.querySelector('#ovCloseBtn')?.addEventListener('click', () => closeSettings());

    const tabs = Array.from(panel.querySelectorAll('.ov-tab'));
    tabs.forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')));
      btn.addEventListener('keydown', (e) => {
        if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
        e.preventDefault();
        const idx = TABS.findIndex((t) => t.id === tab);
        let nextIdx = idx;
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') nextIdx = (idx + 1) % TABS.length;
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') nextIdx = (idx - 1 + TABS.length) % TABS.length;
        else if (e.key === 'Home') nextIdx = 0;
        else if (e.key === 'End') nextIdx = TABS.length - 1;
        if (nextIdx === idx) return;
        ctx.playSfx('click');
        tab = TABS[nextIdx].id;
        render();
        panel?.querySelector(`.ov-tab[data-tab="${tab}"]`)?.focus();
      });
    });

    if (tab === 'general') {
      panel.querySelector('#ovSoundToggle')?.addEventListener('click', () => {
        const next = !ctx.state.settings.sound;
        ctx.update((s) => {
          s.settings.sound = next;
        });
        if (next) ctx.playSfx('click');
        render();
        panel?.querySelector('#ovSoundToggle')?.focus();
      });
      panel.querySelectorAll('.ov-segment__btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const value = btn.getAttribute('data-motion');
          if (!['auto', 'reduce', 'full'].includes(value)) return;
          if (ctx.state.settings.motion === value) return;
          ctx.update((s) => {
            s.settings.motion = value;
          });
          ctx.applyMotionClass();
          ctx.playSfx('click');
          render();
          panel?.querySelector(`.ov-segment__btn[data-motion="${value}"]`)?.focus();
        });
      });
      panel.querySelector('#ovResetBtn')?.addEventListener('click', async () => {
        ctx.playSfx('click');
        const ok = await ctx.confirm({
          title: '重置全部数据？',
          message: '学习进度、窗花、房子布置、设置与告示记录将全部清空，且无法恢复。重置后会关闭页面；若浏览器不允许关闭，会重新从开场 Logo 开始。',
          okText: '确认重置',
          cancelText: '取消',
          danger: true,
        });
        if (!ok) return;
        // 先关掉开发者模式（避免它在清空后又写回 localStorage），再清空全部本应用存档/标记
        try {
          const dt = window.__devtools;
          if (dt && typeof dt.isEnabled === 'function' && dt.isEnabled() && typeof dt.disable === 'function') dt.disable();
        } catch (err) {
          /* ignore */
        }
        clearAllAppStorage();
        ctx.playSfx('success');
        ctx.toast('已重置全部数据，正在重新开始…', 'success');
        leaveForFreshStart();
      });
    }

    if (tab === 'about') {
      panel.querySelector('#ovGithubLink')?.addEventListener('click', () => ctx.playSfx('click'));
      panel.querySelector('#ovReplayWelcome')?.addEventListener('click', () => {
        ctx.playSfx('click');
        closeSettings();
        // 先关设置（含关闭动画与焦点回收），再播放欢迎窗（重播不要求清 localStorage）
        window.setTimeout(() => {
          const fn =
            (window.paperBloom && typeof window.paperBloom.showWelcome === 'function' && window.paperBloom.showWelcome) ||
            (typeof ctx.showWelcome === 'function' ? ctx.showWelcome : null);
          if (typeof fn === 'function') {
            try {
              fn();
            } catch (err) {
              console.warn('[settings] 重播启动画面失败：', err);
            }
          }
        }, 240);
      });
    }
  }

  /* ------------------------------ 焦点与键盘 ------------------------------ */
  function focusables() {
    if (!panel) return [];
    return Array.from(
      panel.querySelectorAll('button:not([disabled]), a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])'),
    ).filter((el) => el.offsetParent !== null || el === document.activeElement);
  }

  function onKeyDown(e) {
    if (!backdrop) return;
    // 确认弹层位于设置之上时，让确认弹层自行处理键盘
    if (document.querySelector('.pb-modal-backdrop:not(.ov-backdrop)')) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeSettings();
      return;
    }
    if (e.key === 'Tab') {
      const list = focusables();
      if (!list.length) return;
      const first = list[0];
      const last = list[list.length - 1];
      if (!panel.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  }

  /* ------------------------------ 打开 / 关闭 ------------------------------ */
  function openSettings(initialTab = 'general') {
    const nextTab = normalizeTab(initialTab);
    if (backdrop) {
      if (tab !== nextTab) {
        tab = nextTab;
        render();
      }
      return;
    }
    closing = false;
    tab = nextTab;
    opener = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
    backdrop = document.createElement('div');
    backdrop.className = 'pb-modal-backdrop ov-backdrop';
    backdrop.innerHTML = `<div class="pb-modal ov-settings" role="dialog" aria-modal="true" aria-labelledby="ov-settings-title"></div>`;
    panel = backdrop.querySelector('.ov-settings');
    document.body.appendChild(backdrop);
    render();
    backdrop.addEventListener('mousedown', (e) => {
      if (e.target === backdrop) closeSettings();
    });
    keyHandler = onKeyDown;
    document.addEventListener('keydown', keyHandler, true);
    window.setTimeout(() => {
      panel?.querySelector('#ovCloseBtn')?.focus();
    }, 40);
    ctx.playSfx('click');
  }

  function closeSettings() {
    if (!backdrop || closing) return;
    closing = true;
    const el = backdrop;
    if (keyHandler) {
      document.removeEventListener('keydown', keyHandler, true);
      keyHandler = null;
    }
    backdrop = null;
    panel = null;
    el.classList.add('is-leaving');
    window.setTimeout(() => {
      el.remove();
      closing = false;
      if (opener && typeof opener.focus === 'function' && document.contains(opener)) {
        try {
          opener.focus({ preventScroll: true });
        } catch (err) {
          /* ignore */
        }
      }
      opener = null;
    }, 200);
  }

  function isOpen() {
    return !!backdrop;
  }

  return {
    openSettings,
    closeSettings,
    isOpen,
    open: openSettings,
    close: closeSettings,
  };
}
