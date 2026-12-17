/* ==========================================================================
   全局弹层：设置（偏好 / 关于与素材）
   ========================================================================== */

function freshMain() {
  return {
    stage: 0,
    miniGamesDone: false,
    miniGamesCompleted: 0,
    viewedFlowers: [],
    chosenFlowers: [],
    trialPlacement: { s1: null, s2: null },
    madeFlowers: [],
    mainLoopDone: false,
    completedAt: null,
    updatedAt: null,
  };
}

export function createOverlays(ctx) {
  let backdrop = null;
  let panel = null;
  let tab = 'prefs';
  let opener = null;
  let keyHandler = null;
  let closing = false;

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
    return `
      <${tag} class="ov-credit"${attrs}${hasSource ? ' aria-label="' + ctx.esc((item.name || item.title || '素材') + '，在新窗口打开来源页') + '"' : ''}>
        <img class="ov-credit__thumb" src="${item.image}" alt="${ctx.esc(item.name || item.title || '剪纸素材')}" loading="lazy" />
        <span class="ov-credit__text">
          <span class="ov-credit__name">${ctx.esc(item.name || item.title || '剪纸素材')}</span>
          <span class="ov-credit__meta">${ctx.esc(creditMeta(c))}</span>
        </span>
        ${hasSource ? `<span class="ov-credit__tag">${ctx.icon('arrowRight', 14)} 来源</span>` : ''}
      </${tag}>`;
  }

  function prefsHtml() {
    const s = ctx.state.settings;
    const motion = s.motion || 'auto';
    return `
      <div class="ov-row">
        <span class="ov-row__icon" aria-hidden="true">${ctx.icon(s.sound ? 'volume' : 'volumeOff', 22)}</span>
        <div class="ov-row__text">
          <div class="ov-row__label" id="ov-sound-label">音效</div>
          <div class="ov-row__desc">按钮点击、裁剪与贴窗花时的轻音效</div>
        </div>
        <button type="button" class="ov-switch" id="ovSoundToggle" role="switch" aria-checked="${s.sound ? 'true' : 'false'}" aria-labelledby="ov-sound-label">
          <span class="pb-sr-only">音效开关</span>
        </button>
      </div>

      <div class="ov-row ov-row--wrap">
        <span class="ov-row__icon" aria-hidden="true">${ctx.icon('motion', 22)}</span>
        <div class="ov-row__text">
          <div class="ov-row__label" id="ov-motion-label">动效</div>
          <div class="ov-row__desc">减少动效会关闭背景自动轮播与入场动画</div>
        </div>
        <div class="ov-segment" role="group" aria-labelledby="ov-motion-label">
          ${[
            ['auto', '跟随系统'],
            ['reduce', '减少动效'],
            ['full', '完整动效'],
          ]
            .map(
              ([key, label]) =>
                `<button type="button" class="ov-segment__btn${motion === key ? ' is-active' : ''}" data-motion="${key}" aria-pressed="${motion === key ? 'true' : 'false'}">${label}</button>`,
            )
            .join('')}
        </div>
      </div>

      <div class="ov-row ov-row--wrap">
        <span class="ov-row__icon" aria-hidden="true">${ctx.icon('reset', 22)}</span>
        <div class="ov-row__text">
          <div class="ov-row__label">重置所有数据</div>
          <div class="ov-row__desc">清空学习进度、拥有的窗花与房子布置，不可恢复</div>
        </div>
        <button type="button" class="pb-btn pb-btn--danger pb-btn--sm" id="ovResetBtn">重置全部数据</button>
      </div>

      <p class="ov-note ov-note--bottom">
        学习进度与窗花作品会自动保存在本机浏览器中，不会上传到网络。清除浏览器网站数据后，存档会随之消失。
      </p>`;
  }

  function aboutHtml() {
    const bgItems = ctx.backgrounds
      .map((bg) => creditCard({ name: `${bg.title}（背景轮播）`, image: bg.image, credit: bg.credit }))
      .join('');
    const flowerItems = ctx.catalog.map((f) => creditCard(f)).join('');
    return `
      <div class="ov-about">
        <p class="ov-about__lead">
          「纸上生花」是一份关于中国剪纸的信息课作品：先认识窗花里的吉祥纹样，再亲手折纸、落剪，
          最后把剪好的窗花贴进一座江南雨夜的四合院。一纸一剪之间，愿传统在手心里重新开花。
        </p>

        <h4 class="ov-section-title">${ctx.icon('info', 18)} 关于本页</h4>
        <p class="ov-note">
          版本 v${ctx.esc(ctx.VERSION)} · 单文件离线页面，全部图片、样式、脚本与 3D 纹理均已内联，不请求外部网络。
          3D 场景「江南雨夜四合院」由本地同项目工程打包而成。学习进度、窗花作品与房子布置存放在本机浏览器（localStorage）。
        </p>

        <h4 class="ov-section-title">${ctx.icon('eye', 18)} 背景摄影 · ${ctx.backgrounds.length} 张</h4>
        <div class="ov-credits">${bgItems}</div>

        <h4 class="ov-section-title">${ctx.icon('sparkle', 18)} 窗花图鉴 · ${ctx.catalog.length} 枚</h4>
        <div class="ov-credits">${flowerItems}</div>

        <h4 class="ov-section-title">${ctx.icon('book', 18)} 系列页面</h4>
        <div class="ov-series">
          <a class="pb-btn pb-btn--sm" href="开局logo.html" target="_blank" rel="noopener">开场 Logo 与剪纸小游戏</a>
          <a class="pb-btn pb-btn--sm" href="剪纸工坊.html" target="_blank" rel="noopener">早期裁剪工坊原型</a>
        </div>
        <p class="ov-note ov-note--bottom">
          摄影素材来自 Wikimedia Commons，授权方式见各素材条目；CC BY / CC BY-SA 素材已保留作者与授权信息，发布时请勿删除本页署名。
          系列页面为同目录既有文件，若单独移动本页面，这两个链接可能失效，不影响主流程使用。
        </p>
      </div>`;
  }

  function render() {
    if (!panel) return;
    panel.innerHTML = `
      <div class="ov-head">
        <div>
          <div class="ov-eyebrow">${tab === 'prefs' ? 'PREFERENCES' : 'ABOUT & CREDITS'}</div>
          <h3 class="ov-title" id="ov-settings-title">${tab === 'prefs' ? '设置' : '关于与素材'}</h3>
        </div>
        <button type="button" class="ov-close" id="ovCloseBtn" aria-label="关闭设置">${ctx.icon('close', 22)}</button>
      </div>
      <div class="ov-tabs" role="tablist" aria-label="设置分类">
        <button type="button" class="ov-tab${tab === 'prefs' ? ' is-active' : ''}" role="tab" id="ovTabPrefs" data-tab="prefs" aria-selected="${tab === 'prefs' ? 'true' : 'false'}" aria-controls="ovBody" tabindex="${tab === 'prefs' ? '0' : '-1'}">偏好设置</button>
        <button type="button" class="ov-tab${tab === 'about' ? ' is-active' : ''}" role="tab" id="ovTabAbout" data-tab="about" aria-selected="${tab === 'about' ? 'true' : 'false'}" aria-controls="ovBody" tabindex="${tab === 'about' ? '0' : '-1'}">关于与素材</button>
      </div>
      <div class="ov-body pb-scroll" id="ovBody" role="tabpanel" aria-labelledby="${tab === 'prefs' ? 'ovTabPrefs' : 'ovTabAbout'}">
        ${tab === 'prefs' ? prefsHtml() : aboutHtml()}
      </div>`;

    panel.querySelector('#ovCloseBtn').addEventListener('click', () => closeSettings());
    panel.querySelectorAll('.ov-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.getAttribute('data-tab');
        if (next === tab) return;
        ctx.playSfx('click');
        tab = next;
        render();
        panel.querySelector(`.ov-tab[data-tab="${tab}"]`)?.focus();
      });
      btn.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        tab = tab === 'prefs' ? 'about' : 'prefs';
        ctx.playSfx('click');
        render();
        panel.querySelector(`.ov-tab[data-tab="${tab}"]`)?.focus();
      });
    });

    if (tab === 'prefs') {
      panel.querySelector('#ovSoundToggle')?.addEventListener('click', () => {
        const next = !ctx.state.settings.sound;
        ctx.update((s) => {
          s.settings.sound = next;
        });
        if (next) ctx.playSfx('click');
        render();
        panel.querySelector('#ovSoundToggle')?.focus();
      });
      panel.querySelectorAll('.ov-segment__btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const value = btn.getAttribute('data-motion');
          if (!['auto', 'reduce', 'full'].includes(value)) return;
          ctx.update((s) => {
            s.settings.motion = value;
          });
          ctx.applyMotionClass();
          ctx.playSfx('click');
          render();
          panel.querySelector(`.ov-segment__btn[data-motion="${value}"]`)?.focus();
        });
      });
      panel.querySelector('#ovResetBtn')?.addEventListener('click', async () => {
        ctx.playSfx('click');
        const ok = await ctx.confirm({
          title: '重置全部数据？',
          message: '学习进度、拥有的窗花、房子里的窗花布置以及设置都会恢复为初始状态，此操作不可撤销。',
          okText: '确认重置',
          cancelText: '再想想',
          danger: true,
        });
        if (!ok) return;
        ctx.update((s) => {
          s.settings = { sound: true, motion: 'auto' };
          s.mainLoop = freshMain();
          s.ownedFlowers = [];
          s.houseSlots = ctx.defaultHouseSlots();
          s.pendingRedo = null;
          s.hasSeenIntro = false;
        });
        ctx.applyMotionClass();
        ctx.playSfx('success');
        ctx.toast('已重置全部数据', 'success');
        closeSettings();
        ctx.go('#/home');
      });
    }
  }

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

  function openSettings(initialTab = 'prefs') {
    if (backdrop) {
      tab = initialTab === 'about' ? 'about' : 'prefs';
      render();
      return;
    }
    closing = false;
    tab = initialTab === 'about' ? 'about' : 'prefs';
    opener = document.activeElement;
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
    const prevPanel = panel;
    if (keyHandler) {
      document.removeEventListener('keydown', keyHandler, true);
      keyHandler = null;
    }
    backdrop = null;
    panel = null;
    el.classList.add('is-leaving');
    window.setTimeout(() => {
      el.remove();
      if (opener && typeof opener.focus === 'function' && document.contains(opener)) {
        try {
          opener.focus();
        } catch (err) {
          /* ignore */
        }
      }
      opener = null;
    }, 200);
    void prevPanel;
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
