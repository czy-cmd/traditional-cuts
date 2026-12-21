#!/usr/bin/env node
/* ==========================================================================
   纸上生花 · 单文件构建脚本
   用法：node src/build.mjs
   产物：html/纸上生花.html
   ========================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SRC = __dirname;
const PROJECT = path.resolve(SRC, '..');
const WORKSPACE = path.resolve(PROJECT, '..');
const PARENT_ROOT = path.resolve(PROJECT, '..', '..');
const require = createRequire(import.meta.url);
const LOCAL_NODE_MODULES = path.join(PROJECT, 'node_modules');
const PARENT_NODE_MODULES = path.join(PARENT_ROOT, 'node_modules');
const COURTYARD_NODE_MODULES = path.join(WORKSPACE, '中式古风四合院', '中式古风四合院', 'node_modules');
const NODE_PATHS = [LOCAL_NODE_MODULES, PARENT_NODE_MODULES, COURTYARD_NODE_MODULES];

function loadEsbuild() {
  const candidates = [path.join(LOCAL_NODE_MODULES, 'esbuild'), path.join(PARENT_NODE_MODULES, 'esbuild'), path.join(COURTYARD_NODE_MODULES, 'esbuild'), 'esbuild'];
  for (const c of candidates) {
    try {
      return require(c);
    } catch {
      /* try next */
    }
  }
  throw new Error('找不到 esbuild，请先在项目根目录执行 npm install');
}
const esbuild = loadEsbuild();

const GENERATED = path.join(SRC, 'generated');
const OUTPUT = path.join(PROJECT, 'html', '纸上生花.html');

const CSS_FILES = [
  'base.css',
  'home.css',
  'overlays.css',
  'welcome.css',
  'learn.css',
  'cut.css',
  'panel.css',
  'house.css',
  'devtools.css',
  'workshop.css',
  'ambient.css',
];

function readText(file) {
  return fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
}

function mimeFor(file) {
  const ext = path.extname(file).toLowerCase();
  if (ext === '.webp') return 'image/webp';
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.svg') return 'image/svg+xml';
  return 'application/octet-stream';
}

function toDataUri(file) {
  return `data:${mimeFor(file)};base64,${fs.readFileSync(file).toString('base64')}`;
}

function sanitizeForInlineScript(code) {
  return String(code).replace(/<\/script/gi, '<\\/script');
}

/* ------------------------------ 1. 素材注入 ------------------------------ */
function buildAssets() {
  fs.mkdirSync(GENERATED, { recursive: true });
  const assetDir = path.join(SRC, 'assets', 'images');
  const manifestPath = path.join(assetDir, 'manifest.json');
  let manifest = { flowers: [], backgrounds: [] };
  if (fs.existsSync(manifestPath)) {
    try {
      const parsed = JSON.parse(readText(manifestPath));
      manifest = {
        flowers: Array.isArray(parsed.flowers) ? parsed.flowers : [],
        backgrounds: Array.isArray(parsed.backgrounds) ? parsed.backgrounds : [],
      };
    } catch (err) {
      console.warn('[build] manifest.json 解析失败，使用占位背景：', err.message);
    }
  } else {
    console.warn('[build] 未找到 src/assets/images/manifest.json，使用内置兜底图。');
  }

  // 2.0 的背景轮播图单独放在 src/assets/v2/backgrounds/（无人物的老房子与窗花实拍）
  let bgDir = assetDir;
  let bgList = manifest.backgrounds;
  const v2BgDir = path.join(SRC, 'assets', 'v2', 'backgrounds');
  const v2BgManifest = path.join(v2BgDir, 'manifest.json');
  if (fs.existsSync(v2BgManifest)) {
    try {
      const parsedBg = JSON.parse(readText(v2BgManifest));
      if (Array.isArray(parsedBg.backgrounds) && parsedBg.backgrounds.length) {
        bgDir = v2BgDir;
        bgList = parsedBg.backgrounds;
      }
    } catch (err) {
      console.warn('[build] v2 背景 manifest 解析失败，暂用旧背景：', err.message);
    }
  }

  function collect(list, baseDir = assetDir) {
    const out = {};
    for (const item of list) {
      if (!item || !item.key) continue;
      const rel = String(item.file || '');
      const abs = path.resolve(baseDir, rel);
      if (!rel || !abs.startsWith(baseDir) || !fs.existsSync(abs)) {
        console.warn(`[build] 素材缺失：${item.key} -> ${rel}`);
        continue;
      }
      const entry = {
        image: toDataUri(abs),
        title: item.title || '',
        author: item.author || '',
        license: item.license || '',
        licenseUrl: item.licenseUrl || '',
        sourceUrl: item.sourceUrl || '',
        description: item.description || '',
        file: rel,
      };
      // 可选的透明底 3D 贴花图（由原照片派生，仅用于「我的房子」窗上贴花）
      if (item.windowFile) {
        const winAbs = path.resolve(baseDir, String(item.windowFile));
        if (winAbs.startsWith(baseDir) && fs.existsSync(winAbs)) {
          entry.windowImage = toDataUri(winAbs);
          entry.windowFile = String(item.windowFile);
        } else {
          console.warn(`[build] 3D 贴花图缺失：${item.key} -> ${item.windowFile}`);
        }
      }
      out[item.key] = entry;
    }
    return out;
  }

  const flowers = collect(manifest.flowers);
  const backgrounds = collect(bgList, bgDir);
  const content = `/* 自动生成，请勿手改。来源：src/assets/images/manifest.json 与 src/assets/v2/backgrounds/manifest.json（如存在） */
export const FLOWER_ASSETS = ${JSON.stringify(flowers, null, 2)};
export const BACKGROUND_ASSETS = ${JSON.stringify(backgrounds, null, 2)};
`;
  fs.writeFileSync(path.join(GENERATED, 'assets.js'), content, 'utf8');
  const count = (obj) => Object.keys(obj).length;
  console.log(
    `[build] 素材注入：窗花图 ${count(flowers)}/10，背景图 ${count(backgrounds)}/5，assets.js ${(Buffer.byteLength(content) / 1024).toFixed(1)} KB`,
  );
  return { flowers, backgrounds };
}

/* ------------------------------ 2. 拼接 CSS ------------------------------ */
function buildCss() {
  const chunks = [];
  const found = [];
  for (const name of CSS_FILES) {
    const file = path.join(SRC, 'styles', name);
    if (!fs.existsSync(file)) {
      console.warn(`[build] 缺少样式（已跳过）：${name}`);
      continue;
    }
    found.push(name);
    chunks.push(`/* ===== ${name} ===== */\n${readText(file)}`);
  }
  return { css: chunks.join('\n\n'), found };
}

/* ------------------------------ 3. 打包应用 JS ------------------------------ */
async function buildApp() {
  const entry = path.join(SRC, 'js', 'app.js');
  if (!fs.existsSync(entry)) throw new Error('缺少 src/js/app.js');
  const result = await esbuild.build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'browser',
    target: ['es2020'],
    charset: 'utf8',
    minify: false,
    legalComments: 'none',
    nodePaths: NODE_PATHS,
    loader: { '.webp': 'dataurl', '.png': 'dataurl', '.svg': 'dataurl' },
    logLevel: 'warning',
  });
  return result.outputFiles[0].text;
}

/* ------------------------------ 4. 汇总为单文件 HTML ------------------------------ */
async function main() {
  const { flowers, backgrounds } = buildAssets();
  const { css, found } = buildCss();
  const appJs = await buildApp();

  const houseBundlePath = path.join(SRC, 'house3d', 'house3d.bundle.js');
  let houseJs = '';
  if (fs.existsSync(houseBundlePath)) {
    houseJs = readText(houseBundlePath);
  } else {
    console.warn('[build] 未找到 src/house3d/house3d.bundle.js，我的房子将无法加载 3D。');
  }

  const template = readText(path.join(SRC, 'index.html'));
  if (!template.includes('<!-- INLINE_CSS -->') || !template.includes('<!-- INLINE_APP -->')) {
    throw new Error('src/index.html 缺少 <!-- INLINE_CSS --> 或 <!-- INLINE_APP --> 占位符');
  }

  const houseTag = houseJs
    ? `<script>\n/* ===== 3D 四合院引擎（内联） ===== */\n${sanitizeForInlineScript(houseJs)}\n</script>`
    : '';

  let html = template
    .replace('<!-- INLINE_CSS -->', () => `<style>\n${css.replace(/<\/style/gi, '<\\/style')}\n</style>`)
    .replace('<!-- INLINE_HOUSE3D -->', () => houseTag)
    .replace('<!-- INLINE_APP -->', () => `<script>\n${sanitizeForInlineScript(appJs)}\n</script>`);

  fs.mkdirSync(path.dirname(OUTPUT), { recursive: true });
  fs.writeFileSync(OUTPUT, html, 'utf8');

  const kb = (n) => (n / 1024).toFixed(0) + ' KB';
  const mb = (Buffer.byteLength(html) / 1024 / 1024).toFixed(2) + ' MB';
  console.log(`[build] CSS: ${found.join(', ')} (${kb(Buffer.byteLength(css))})`);
  console.log(`[build] APP JS: ${kb(Buffer.byteLength(appJs))}`);
  console.log(`[build] 3D JS: ${kb(Buffer.byteLength(houseJs))}`);
  console.log(`[build] 输出：${OUTPUT}（${mb}）`);
  console.log(`[build] 图片：窗花 ${Object.keys(flowers).length}，背景 ${Object.keys(backgrounds).length}`);
}

main().catch((err) => {
  console.error('[build] 失败：', err);
  process.exit(1);
});
