/* ==========================================================================
   v4.0 · 「关于」内容（设置 → 关于 与 首次启动欢迎窗 共用）
   文本为用户指定内容，逐字保留，不要改写、不要省略。
   ========================================================================== */

export const ABOUT_LINES = [
  '程序渲染有Three.js + WebGL同时渲染，不使用独立引擎，内存占用相对较少。',
  '文件全部由本地js+ts+html+css+webp本地处理，如果你使用的是GitHub Pages版本，那我只能说，你牛逼，这个是一般打不开的。',
  'agents使用：DeepSeek-V4.1-Flash-1214，DeepSeek-V4.1-Flash-1017，Gemini 4 Neon',
  '制作成本：约40.31CNY',
  '制作：初一（16）班 蔡卓翼，初一（36）班 单泊宁',
];

export const ABOUT_REPO_URL = 'https://github.com/czy-cmd/traditional-cuts';

/* 只在「关于」里显示的小版本号；其它位置只写大版本号 6.0 */
export const ABOUT_VERSION = '6.19.2';

/* 首次启动「关于」欢迎窗已读标记（localStorage；5.0 升级 key，6.0 沿用，4.0→5.0 首次打开会再弹一次告示） */
export const WELCOME_STORAGE_KEY = 'paperBloom.welcome.v5';
