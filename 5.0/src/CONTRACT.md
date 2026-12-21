# 纸上生花 · 单文件 HTML 整合工程契约

> 目标交付物：`p工作区/信息课作业/html/纸上生花.html`，一个可离线双击打开的单文件 HTML。
> 源码在 `p工作区/信息课作业/src/`，由 `src/build.mjs` 打包成一个 HTML。所有脚本/样式/图片/3D 纹理全部内联，不请求网络。
> 规格来源：`markdown/主界面.md`、`markdown/主游戏流程.md`。

## 1. 目录与分工（写入范围）

| 范围 | 负责人 | 说明 |
|---|---|---|
| `src/js/core.js`, `src/js/home.js`, `src/js/overlays.js`, `src/js/app.js`, `src/styles/base.css`, `src/styles/home.css`, `src/styles/overlays.css`, `src/index.html`, `src/build.mjs`, `src/js/data.js` | lead | 核心状态/路由/主界面/弹层/构建 |
| `src/assets/images/*`, `src/assets/images/manifest.json`, `src/README-assets.md` | assets | 真实剪纸照片收集、压缩、授权清单 |
| `src/house3d/*`, `src/build-house3d.mjs`, `src/js/house.js`, `src/styles/house.css` | house3d | 四合院 3D 打包、窗位、我的房子页面 |
| `src/js/learn.js`, `src/styles/learn.css` | learn | 主游戏流程阶段 0–5、7 |
| `src/js/cut.js`, `src/js/panel.js`, `src/styles/cut.css`, `src/styles/panel.css` | craft | 裁剪工坊、我的窗花面板、阶段 6 |

不要修改别人的文件。临时测试文件放 `信息课作业/.tmp_<name>/`，结束前删除。

## 2. 数据与状态（core.js 提供）

`ctx.state` 实时状态对象（只读，修改必须走 `ctx.update`）：

```js
{
  version: 1,
  settings: { sound: true, motion: 'auto' }, // motion: 'auto' | 'reduce' | 'full'
  mainLoop: {
    stage: 0,                 // 0..7（见 ctx.STAGES）
    miniGamesDone: false,
    miniGamesCompleted: 0,    // 0..3，只在真正答对完成时 +1，跳过不加
    viewedFlowers: [],        // 阶段 2 点开过的窗花 id
    chosenFlowers: [],        // 阶段 3 选中的目录窗花 id，最多 5 个，至少 1 个
    trialPlacement: { s1: null, s2: null }, // 阶段 4 的两个试贴位，不写入 houseSlots
    madeFlowers: [],          // 本轮主循环裁剪保存的 id（最多 3 个）
    mainLoopDone: false,
    completedAt: null,
    updatedAt: null
  },
  ownedFlowers: [ // 按 id 去重
    // { id:'f1', source:'chosen' }
    // { id:'m_xxx', source:'made', name:'六折团花', image:'data:image/svg+xml,...', meta:{...} }
  ],
  houseSlots: [ // 默认 6 个；可自由增减
    // { id:'slot_1', mountId:'hall_west', label:'正房·西书房窗', flowerId:'f1' | null }
  ],
  hasSeenIntro: false,
  pendingRedo: null // { flowerId, context } 由 ctx.requestRedo 写入，cut 模块读取后清除
}
```

持久化 key：`paperBloom.state.v1`（核心负责，带 try/catch 内存兜底，file:// 下可用）。

### ctx API（所有模块通过它协作）

- `ctx.STAGES`：`[{key:'intro', index:0, label:'开场'}, {key:'minigames', index:1, label:'小游戏'}, {key:'gallery', index:2, label:'赏窗花'}, {key:'choose', index:3, label:'选窗花'}, {key:'trial', index:4, label:'试贴'}, {key:'explain', index:5, label:'讲解'}, {key:'cut', index:6, label:'裁剪'}, {key:'end', index:7, label:'结束'}]`。
- `ctx.getStageKey(i)` / `ctx.getStageIndex(key)`。
- `ctx.update(fn)`：执行 `fn(state)`，写 localStorage，广播 state 事件。返回 fn 的返回值。
- `ctx.go(hash)`：跳转（如 `'#/house'`、`'#/learn/intro'`、`'#/cut'`）。同 hash 也会强制重新挂载当前屏。
- `ctx.goHome()`：回主界面。
- `ctx.goLearn(stage)`：传 0..7 或 key；写入 `mainLoop.stage`、`updatedAt`，进入阶段 7 时置 `mainLoopDone=true`、`completedAt`（若空）；保存并跳转 `#/learn/<key>`。
- `ctx.resetMainLoop()`：只重置 `mainLoop`（保留 ownedFlowers、houseSlots、settings）。
- `ctx.catalog`：10 个固定窗花数组，元素 `{ id, name, meaning, region, desc, image, source, credit? }`，`id` 为 `f1`…`f10`。
- `ctx.getOwnedFlowers()`：拥有窗花合并数组 `{ id, name, image, source, meaning?, region?, desc?, meta? }`（选择的从目录补全，自制的取存储字段）。
- `ctx.getOwnedFlower(id)` / `ctx.isOwned(id)`。
- `ctx.addOwnedFlower(flower)`（按 id 去重，替换同 id 或新增）、`ctx.removeOwnedFlower(id)`。
- `ctx.openFlowerPanel(opts)`：见 §5 面板。`ctx.closeFlowerPanel()`。
- `ctx.requestRedo(flowerId, context)`：`context` 为 `'loop'` 或 `'free'`。设置 `pendingRedo`；`'loop'` 时进入 `#/learn/cut`，`'free'` 时进入 `#/cut`。
- `ctx.toast(message, type='info')`：轻提示，`type`: `'info' | 'success' | 'error'`。
- `ctx.confirm({ title, message, okText='确定', cancelText='取消', danger=false })` → `Promise<boolean>`。
- `ctx.playSfx(name)`：`'click' | 'cut' | 'success' | 'error' | 'unfold' | 'place' | 'remove'`，自动遵守静音设置。
- `ctx.motionReduced()`：当前是否应减少动效（`settings.motion` 或系统 `prefers-reduced-motion`）。
- `ctx.icon(name, size=24, cls='')`：返回内联 SVG 字符串（stroke=currentColor, fill=none）。可用名：`back, close, book, scissors, house, settings, trash, download, redo, check, arrowLeft, arrowRight, plus, minus, eye, volume, volumeOff, motion, info, heart, reset, edit, play, home, grid, lock, sparkle, zoom`。
- `ctx.esc(str)`：HTML 转义。
- `ctx.root`：当前屏根元素（`#screen`）。

## 3. 模块接口与路由

每个屏模块导出 `create<Name>Module(ctx)`，返回 `{ mount(root, params), unmount() }`。`app.js` 切换路由时先 `await active.unmount()`，清空 `#screen`，再挂载新模块。`params` 是 `URLSearchParams`。

| hash | 模块 | 说明 |
|---|---|---|
| `#/home`（默认） | `home.js` | 主界面 |
| `#/learn/intro` `minigames` `gallery` `choose` `trial` `explain` `cut` `end` | `learn.js` | 主游戏流程 0–7（`cut` 阶段由 learn 调用 craft 导出的裁剪组件） |
| `#/cut` | `cut.js` | 自由裁剪（不限数量） |
| `#/house` | `house.js` | 我的房子 3D |

`app.js` 由 lead 编写。learn.js 负责 0–5、7；阶段 6 由 learn.js 挂载 craft 的裁剪组件 + 循环外壳。

## 4. 主游戏流程规则（learn.md 摘要，详见 markdown/主游戏流程.md）

- 阶段 0 开场：150–250 字剪纸故事，宣纸底，段落逐段淡入，配淡化剪纸背景。按钮「继续」「跳过」；跳过/继续都 `ctx.goLearn(1)`。
- 阶段 1 小游戏：串行「认一认 → 配对 → 找对称」。答错可重试，不计分。完成一个小游戏 `miniGamesCompleted++`；跳过当前小游戏不增加；点「跳过本关」置 `miniGamesDone=true` 并 `ctx.goLearn(2)`。全部完成也置 `miniGamesDone=true` 后显示完成页/直接下一步。续玩时若 `miniGamesDone` 为 true，显示完成摘要（已完成 X 个）与「再玩一次」「下一步」。
  - 认一认：4 张图选哪张是剪纸（可用目录图片 + 自己生成的矢量图/插画作为干扰项）。
  - 配对：纹样与寓意连线式点击配对（蝙蝠—福、鱼—余、石榴—多子、桃—寿），全部配对完成。
  - 找对称：3–4 张图选对称的剪纸（可缩放/不对称选项）。
- 阶段 2 赏窗花：固定 10 个，桌面 5×2、移动端 2 列。点击放大：大图、名称、寓意、常见地区、一句说明，可上一张/下一张/关闭。点开的 id 记入 `viewedFlowers`。「下一步」→ `ctx.goLearn(3)`。
- 阶段 3 选窗花：最多 5、至少 1；底部「已选 X/5」；已选可取消。确认后把 `ownedFlowers` 中的 chosen 项同步为选中集合（保留 made），写 `chosenFlowers`，`ctx.goLearn(4)`。
- 阶段 4 试贴：纯 2D 房子/窗户示意图，2 个高亮试贴位；点空位打开「我的窗花」选择面板（`filter` 只允许 `source==='chosen'` 的已拥有窗花），选中贴上；点已贴可替换/移除；不写 `houseSlots`，只改 `trialPlacement`；可跳过。完成后 `ctx.goLearn(5)`。
- 阶段 5 讲解：2–3 屏（寓意、讲究、工序），分屏翻页 + 配图（可用目录图片或内联 SVG）+ 小问答（答错重试）。底部「继续」/「跳过」→ `ctx.goLearn(6)`。
- 阶段 6 裁剪：由 craft 的组件实现（见 §6）；learn.js 提供循环外壳、顶部进度、右上「我的窗花」（context='loop'）、限制本轮最多 3 个、底部「下一步」和「再来一次」（达到 3 个时隐藏/禁用再来一次）。「下一步」→ `ctx.goLearn(7)`。
- 阶段 7 结束语：80–150 字总结，动态显示「已完成 X 个小游戏」「已获得 Y 个窗花」（Y = `ctx.getOwnedFlowers().length`）。主按钮「去我的房子」→ `ctx.go('#/house')`（不重置进度）；次按钮「返回主界面」→ `ctx.goHome()`；「再学一次」→ `ctx.resetMainLoop(); ctx.goLearn(0)`。

learn 模块每个阶段都要有「返回主界面」入口（可在顶部返回箭头或侧边按钮），以及清晰的阶段进度条。布局桌面/移动端不溢出。

## 5. 「我的窗花」面板（panel.js，craft 负责）

- `ctx.openFlowerPanel({ mode, filter, selectedId, onSelect, title, context })`：
  - `mode`: `'view' | 'select'`；`filter(flower)` 可选；`context`: `'house' | 'cut' | 'loop'`（决定「重新制作」去向）默认 `'cut'`。
  - 面板由 `overlays.js` 提供挂载点 `#pb-flower-panel-root`；panel.js 导出 `createFlowerPanelController(ctx)`，app.js 注册到 ctx 内部。实现自由，但需支持上述 API 与 Esc/遮罩关闭。
- 展示 `ctx.getOwnedFlowers()`：网格缩略图、名称、来源标签「选择的」/「自制的」。
- view 模式：点击卡片放大预览；自制可「导出 SVG」「重新制作」（`ctx.requestRedo(flower.id, context==='loop'?'loop':'free')`）「删除」（确认后 `ctx.removeOwnedFlower`，若在 `mainLoop.madeFlowers` 里也移除；处于阶段 6 时需通知裁剪组件刷新计数）；选择的不可删，不显示删除。
- select 模式：点击卡片即 `onSelect(flower)` 并关闭；可选高亮当前 `selectedId`；不显示删除/重做/导出（或仅查看）。
- 空状态文案：「还没有窗花，去选择或裁剪一个吧。」选择模式下若无可用窗花，给出合适引导。
- 暴露调试接口到 `ctx`：app.js 会挂 `window.flowerPanel = { open: ctx.openFlowerPanel, close: ctx.closeFlowerPanel }`。

## 6. 裁剪组件（cut.js，craft 负责）

- 导出 `createCutter(ctx, options)`，`options = { mode: 'loop' | 'free', maxCount, madeCount, onSaved(flower), onCountChange(n), onCancel?, editing? }`，返回 `{ mount(el), unmount(), refresh() }`。learn.js 阶段 6 与 cut.js 自由裁剪页共用。
- 流程：选折数（2/4/6/8 折）或「福 / 喜」字模式 → 选纹样（至少圆点、菱形、花瓣、三角、铜钱，可加月牙）→ 在折叠纸面/圆纸内点击放置镂空 → 可撤销/清空 → 「剪好了 / 确定展示」→ 展开动画 + 成品预览（真实透明镂空 SVG）→ 可填写名称 → 「保存到我的窗花」（生成 id `m_<timestamp>_<rand>`，加入 ownedFlowers，source:'made'，`ctx.addOwnedFlower`；loop 模式调用 onSaved，使 `mainLoop.madeFlowers` 增加）或「继续修改」。
- 保存后重置为一张新纸；若 loop 模式达到 3 个，禁止再新建，提示「已达上限，可在我的窗花中查看」。
- 重新制作：读取 `pendingRedo`（由 ctx.requestRedo 写入），加载原 meta 到裁剪区；保存时替换原 flower（同 id）且不增加计数，然后清除 pendingRedo 并回到对应裁剪页。`meta` 至少包含 `{mode:'fold'|'special', folds?, special?, font?, placed:[{x,y,motifId}], name}`，确保可还原。
- 自由裁剪页（cut.js）：`#/cut`，顶部返回主界面、标题「自由裁剪」、右上「我的窗花」；不限数量；「导出」按钮导出 SVG。
- 成品 SVG 要求：圆形红纸 `#c0392b`，镂空处透明（推荐 `<mask>`），折剪成品是 n 个旋转副本；向量清晰、可直接作为 `<img>` 的 data URL 使用。图片 data URL 用 `encodeURIComponent` 或 base64。大约 4KB–20KB 以内。
- 阶段 6 外壳（learn.js）负责「下一步 / 再来一次」；cut 组件通过 `onCountChange` 让 learn 更新按钮状态。

## 7. 主界面（lead）

- 背景轮播数据在 `src/js/data.js`，由 assets 的 manifest 生成；无网络请求；5s ± 0.3s 交叉淡化；reduce 模式停止自动轮播、保留左右箭头；离开主界面停止计时，返回继续当前索引。
- 四个入口：开始学习、自由裁剪、我的房子、设置（弹层）。
- 调试接口：`window.homeScreen = { start, stop, nextBackground, goTo, getState }`。

## 8. 我的房子（house3d 负责）

- 3D 引擎全局：`window.PaperBloomHouse3D.mount(container, options)`，见 `house3d` 任务说明。全部纹理内联进 `src/house3d/house3d.bundle.js`，离线可用。
- `src/js/house.js` 导出 `createHouseModule(ctx)`：`#/house` 全屏 3D，默认展示 6 个窗位，点空窗位 → `ctx.openFlowerPanel({ mode:'select', context:'house', selectedId, onSelect: f => place(slot.id, f.id) })`；点已贴窗位 → 选择替换或移除（可用小操作菜单/底部选中面板：替换、移除）；同一窗花可重复贴；「重置房子」二次确认（恢复 6 个默认空位）；「添加窗花位」/「移除窗花位」自由增减（最多可用挂载点数量，如 9 个）；贴满时给出完成提示/小动画；所有更改实时写 `state.houseSlots`。
- 默认 6 个 slot 数据初始化由 core 负责（若 `houseSlots` 为空/缺省，core 会在首次加载时填入 6 个）。house.js 只做增删改查。
- 顶部/侧边 UI：返回主界面、标题「我的房子 / 江南雨夜四合院」、贴窗花进度（已贴 X/总数）、视角按钮（全景/正房/东厢等，引擎预设）、自动旋转开关、添加/移除窗位、重置房子。UI 要保证不遮挡 3D 主体与窗位标记，移动端可用底部面板/抽屉。
- 3D 加载中显示加载态；WebGL 不可用时显示降级提示但页面不崩。
- 移动端 3D 在 `house.css` 中用媒体查询重排。

## 9. 视觉规范

- 色板：纸色 `#f7f3ea`、墨色 `#1a1a1a`、剪纸红 `#c0392b`、次级强调 `#8b5a2b`、正文辅助 `#6a5a4a`；房子 3D 屏是雨夜深蓝背景 + 暖灯，UI 用深色半透明玻璃/金边。
- 字体：标题 `"Songti SC","STSong","SimSun",serif`；正文/按钮 `"PingFang SC","Microsoft YaHei",sans-serif`。不加载外部字体。
- base.css 已有变量与通用类：`.pb-btn`（`--primary/--ghost/--danger/--sm`）、`.pb-icon-btn`、`.pb-tag`、`.pb-eyebrow`、`.pb-serif`、`.pb-paper`、`.pb-hidden`。尽量复用。
- 圆角 12–16px，卡片阴影 `0 8px 28px rgba(26,20,14,.18)`；入场/悬停动效克制；`prefers-reduced-motion` 与 `ctx.motionReduced()` 下降级。
- 可访问性：按钮用 `<button>`/`<a>`，有 `aria-label`；弹层 Esc 关闭、焦点可见；图片 alt；键盘可操作主要流程。
- 所有模块 CSS 加前缀（`.learn-`, `.cut-`, `.panel-`, `.house-`, `.home-`, `.ov-`），不要写裸元素选择器影响别人（可写自己前缀内）。

## 10. 构建与自测

- `node src/build-house3d.mjs` 生成 3D 包；`node src/build.mjs` 生成最终 HTML。
- 浏览器自测可用 lead 的 CDP 脚本（`.tmp_preview/cdp_shot.mjs`；用完删除）。本地 HTTP 服务：`python -m http.server 8765`（工作区 `p工作区`）。
- 文件用 UTF-8 无 BOM。字符串内出现 `</script>` 时转义。
