#!/usr/bin/env node
/* ==========================================================================
   纸上生花 · 3D 四合院引擎构建脚本
   用法：node src/build-house3d.mjs
   输入：src/house3d/engine/*.ts + src/house3d/textures/*.webp
   输出：src/house3d/house3d.bundle.js（IIFE，挂载 window.PaperBloomHouse3D，纹理全部内联）
   说明：three / esbuild 复用原四合院工程的 node_modules，不修改原工程。
   ========================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SRC = __dirname;
const PROJECT = path.resolve(SRC, '..');
const WORKSPACE = path.resolve(PROJECT, '..');
const PARENT_ROOT = path.resolve(PROJECT, '..', '..');
const COURTYARD = path.join(WORKSPACE, '中式古风四合院', '中式古风四合院');
const LOCAL_NODE_MODULES = path.join(PROJECT, 'node_modules');
const PARENT_NODE_MODULES = path.join(PARENT_ROOT, 'node_modules');
const COURTYARD_NODE_MODULES = path.join(COURTYARD, 'node_modules');
const NODE_PATHS = [LOCAL_NODE_MODULES, PARENT_NODE_MODULES, COURTYARD_NODE_MODULES];
const ENGINE_DIR = path.join(SRC, 'house3d', 'engine');
const TEX_DIR = path.join(SRC, 'house3d', 'textures');
const ENTRY = path.join(ENGINE_DIR, 'engine.ts');
const OUTPUT = path.join(SRC, 'house3d', 'house3d.bundle.js');

const require = createRequire(import.meta.url);

function loadEsbuild() {
  const candidates = [
    path.join(LOCAL_NODE_MODULES, 'esbuild'),
    path.join(PARENT_NODE_MODULES, 'esbuild'),
    path.join(COURTYARD_NODE_MODULES, 'esbuild'),
    'esbuild',
  ];
  for (const c of candidates) {
    try {
      return require(c);
    } catch {
      /* try next */
    }
  }
  throw new Error('找不到 esbuild：请先在项目根目录执行 npm install（或确认原四合院工程 node_modules 存在）');
}

const esbuild = loadEsbuild();

/** 把 house3d/textures/*.webp 打成 { name: 'data:image/webp;base64,...' } 虚拟模块 */
function texturesPlugin() {
  return {
    name: 'pb-inline-textures',
    setup(build) {
      build.onResolve({ filter: /^virtual:textures$/ }, () => ({ path: 'virtual:textures', namespace: 'pb-textures' }));
      build.onLoad({ filter: /.*/, namespace: 'pb-textures' }, () => {
        if (!fs.existsSync(TEX_DIR)) throw new Error('缺少纹理目录：' + TEX_DIR + '，请先运行 src/house3d/scripts/compress_textures.py');
        const files = fs.readdirSync(TEX_DIR).filter((f) => /\.webp$/i.test(f)).sort();
        if (!files.length) throw new Error('纹理目录为空：' + TEX_DIR);
        const map = {};
        let raw = 0;
        for (const f of files) {
          const buf = fs.readFileSync(path.join(TEX_DIR, f));
          raw += buf.length;
          map[f.replace(/\.webp$/i, '')] = 'data:image/webp;base64,' + buf.toString('base64');
        }
        console.log(`[house3d] 内联纹理：${files.length} 张，WebP ${(raw / 1024).toFixed(0)} KB → base64 ${(JSON.stringify(map).length / 1024 / 1024).toFixed(2)} MB`);
        return {
          contents: 'export default ' + JSON.stringify(map) + ';',
          loader: 'js',
        };
      });
    },
  };
}

async function main() {
  if (!fs.existsSync(ENTRY)) throw new Error('缺少入口：' + ENTRY);
  const hasThree = NODE_PATHS.some((p) => fs.existsSync(path.join(p, 'three')));
  if (!hasThree) {
    throw new Error('找不到 three：请先在项目根目录执行 npm install');
  }
  const t0 = Date.now();
  const result = await esbuild.build({
    entryPoints: [ENTRY],
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'browser',
    target: ['es2020'],
    charset: 'utf8',
    minify: true,
    legalComments: 'none',
    nodePaths: NODE_PATHS,
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [texturesPlugin()],
    logLevel: 'warning',
    banner: {
      js: '/*! 纸上生花 · 江南雨夜四合院 3D 引擎（离线内联包，全部纹理已内嵌；源码见 src/house3d/engine） */',
    },
  });
  const code = result.outputFiles[0].text;
  fs.writeFileSync(OUTPUT, code, 'utf8');
  const bytes = Buffer.byteLength(code);
  const gz = zlib.gzipSync(code, { level: 9 }).length;
  console.log(`[house3d] 输出：${OUTPUT}`);
  console.log(`[house3d] 体积：${(bytes / 1024 / 1024).toFixed(2)} MB（gzip ${(gz / 1024 / 1024).toFixed(2)} MB），耗时 ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  console.log(`[house3d] 含 </script 序列：${/<\/script/i.test(code) ? '是（build.mjs 会转义）' : '否'}`);
}

main().catch((err) => {
  console.error('[house3d] 构建失败：', err);
  process.exit(1);
});
