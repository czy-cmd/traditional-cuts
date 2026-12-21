# 纸上生花 · 江南雨夜四合院 3D 引擎（house3d）

> 当前版本 **v3.0.0**：在 v2 渐进加载基础上新增「身临其境」第一人称步行观赏、任意表面「新建窗位」（自定义窗位）、
> 任意窗位「删除窗位」与文案正常化。详见下方「v3.0 新增」章节。

「我的房子」页面的 3D 部分：把原 `p工作区/中式古风四合院/中式古风四合院` 的雨夜四合院工程改造为
**可离线嵌入单文件 HTML 的引擎**，并负责 9 个窗位挂载点、3D 贴花、空位/选中光晕与跟随相机投影的 DOM 标记。

> 原四合院工程未做任何修改。源码复制到 `src/house3d/engine/` 后改造；纹理压缩为 WebP 存在
> `src/house3d/textures/`，构建时以 base64 data URL 内联进 bundle，运行时零网络请求。

## 产物

| 文件 | 说明 |
|---|---|
| `src/house3d/house3d.bundle.js` | 构建产物（IIFE，约 1.82 MB，gzip ≈ 1.05 MB；38 张纹理 892 KB → base64 1.16 MB）。`<script>` 内联即可，自动挂载 `window.PaperBloomHouse3D`（当前 **v2.0.0**） |
| `src/house3d/engine/*.ts` | 引擎源码：`engine.ts`（挂载/相机/循环/销毁/渐进加载调度 + v3 沉浸步行/custom 窗位放置）、`walk.ts`（v3：第一人称行走区域/碰撞/地面高度）、`textureBank.ts`（Worker 池纹理解码 + 主线程回退）、`materials.ts`（材质改用 TextureBank，基础贴图 26 张 / 细节贴图 12 张）、`lighting.ts`（基础灯光组 + 完整灯光组 + PMREM 环境 + 灯笼点光）、`mountPoints.ts`（9 窗位与 5 视角）、`windowMounts.ts`（贴花/光晕/标记/遮挡检测 + v3 自定义窗位动态增删 + `setUiHidden()`）、`interior.ts`（导出固定灯位 `getInteriorLightSpecs()`）、`atmosphere.ts`、`water.ts`、`textures.ts`；其余 `architecture.ts` 等为原工程场景模块 |
| `src/house3d/textures/*.webp` | 原 38 张 PNG（11.3 MB）压缩后的 WebP（892 KB）：albedo 1024 q90、normal 1024 q82、roughness/puddle 512 q75、alpha 贴图保留 |
| `src/house3d/scripts/compress_textures.py` | 从原工程 PNG 重新生成 WebP（可复现；不修改原工程） |
| `src/build-house3d.mjs` | `node src/build-house3d.mjs`：esbuild 打包 + 虚拟模块 `virtual:textures` 内联纹理 |
| `src/js/house.js` / `src/styles/house.css` | 「我的房子」页面模块 `createHouseModule(ctx)` 与样式 |
| `.tmp_house/` | 测试用临时目录（harness、CDP 脚本、截图），交付前删除 |

## 构建

```bash
node src/build-house3d.mjs   # 生成 src/house3d/house3d.bundle.js（只需在改引擎/纹理后运行）
node src/build.mjs           # 生成 html/纸上生花.html（lead 的构建脚本会内联 bundle + house.js + house.css）
```

在项目根目录执行 `npm install` 后，`build-house3d.mjs` 会优先使用本项目的 `node_modules`（esbuild / three）；
未安装时自动回退复用原四合院工程的 `node_modules`，不修改原工程。
`src/house3d/textures/` 已随源码提交，通常无需重跑 `compress_textures.py`。

## 引擎 API

```js
const handle = window.PaperBloomHouse3D.mount(container, {
  slots: [{ id: 's1', mountId: 'hall_study', label: '正房·书房门', flowerId: 'f1' | null }],
  flowers: { f1: { id: 'f1', name: '福字团花', image: 'data:image/webp;...', decalImage: 'data:image/webp;...' } }, // 或数组
  selectedMountId: null,
  view: 'house',            // house | hall | east | moon | overview
  autoRotate: false,
  reducedMotion: false,     // 缺省跟随系统 prefers-reduced-motion
  pixelRatio: undefined,    // 缺省 ≤1.75（小屏 ≤1.5）
  onSlotSelect(mountId, slot) {},   // 点击 DOM 标记 / 3D 窗位 / 贴花
  onBackgroundClick() {},           // 点击 3D 空白处
  onProgress(ratio) {},             // 基础场景真实进度 0..1（基础贴图解码 + 构建 + 首帧）
  onReady() {},                     // 【v2】基础场景首帧已渲染、可旋转/贴花/切视角（此时即可关 loading，不必等细节）
  onStage(event) {},                // 【v2】细节阶段事件：{ phase:'base'|'detail'|'done', key, label, index, total, done, status, failed }
  onDetailsDone({ failed, timings }) {}, // 【v2】全部细节结束（含个别失败）；failed 为失败阶段 key 列表
  onError(error) {},                // 仅致命错误：error.code: 'webgl-unavailable' | 'build-failed' | 'context-lost' | 'bad-container'
  onViewChange(viewKey | null) {},  // 预设切换；用户拖动/缩放后为 null
  debugDisableWorkers: false,       // 【调试/测试】禁用 Worker 池，强制主线程回退解码
  debugFailStages: ['interiors'],   // 【调试/测试】让指定细节阶段抛错，验证失败隔离
});
```

### 渐进加载（v2.0，本次核心改造）

进入「我的房子」不再等整座院子就绪，而是分两段：

1. **基础阶段（先进入）**：底座 + 正房/东厢/回廊/月洞门等主体建筑 + **基础灯光**（冷色半球光 + 月光主光 +
   轮廓光 + 3 盏暖补光；无阴影、无 PMREM 环境贴图）+ 窗位标记/贴花/光晕 + 交互。
   首帧可交互即触发 `onReady`、`onProgress(1)`，house.js 立刻关闭 loading。
   Intel 集显（D3D11，headless Chrome 实测）：基础就绪 **约 1.0–2.3s**（页面导航 → `onReady` 约 1.1–1.3s 常见，
   反射/纹理较冷时 2.3s 左右），对比 v1 全量就绪 **约 9–11s**。
2. **细节阶段（进入后后台分片）**：5 个阶段依次进行，每阶段一个 `onStage` 事件对（loading → ok/failed），
   全部结束后发 `done`：
   | # | key | 文案 | 内容 | 依赖细节贴图 |
   |---|---|---|---|---|
   | 1 | `interiors` | 室内陈设 | 书房/客厅/茶室家具、瓷器、字画、书册（`buildInteriors`） | porcelain_bw、painting_landscape、screen_art、bark_*、bamboo_* |
   | 2 | `water` | 水池与锦鲤 | 水面、锦鲤、池底、平面反射（`buildPondAndKoi`） | koi_kohaku/sanke/gold |
   | 3 | `landscape` | 花木山石 | 古树/竹丛/芭蕉/太湖石/苔藓（`buildCourtyardLandscape`） | bark_*、bamboo_*、tree_leaf |
   | 4 | `atmosphere` | 雨丝与灯笼 | 夜空穹顶、雨丝、薄雾、屋檐滴水、灯笼本体与摆动（`buildAtmosphere`） | — |
   | 5 | `lights` | 灯光与光晕 | PMREM 环境贴图 + 完整灯组（月光主光带 2048/1024 阴影、7 室内灯、4 门廊溢光、池边补光、7 灯笼点光）+ Bloom 开启 | — |

   每个阶段的几何都在**场景外**构建，先用 `renderer.compileAsync()` 预编译着色器（关键：临时绑定一个
   RenderTarget，使预编译的 `outputColorSpace=Linear / toneMapping=NoToneMapping` 程序键与 EffectComposer
   实际渲染一致），完成后再挂入场景 → 挂入首帧基本不编译着色器（实测各阶段挂入帧耗时 ≈ 5–130ms）。
   `lights` 阶段更特殊：先用「同数量/同阴影标志的假灯 + 受光材质代理网格」在临时场景里把完整灯光下的所有
   材质程序预编译好，再一次性切换真实灯组与 `scene.environment`，最后开启 Bloom；切换后首帧只编译
   阴影深度材质 + Bloom 若干小着色器（合计约 0.1–0.8s，主要出现在该阶段挂入帧与反射帧）。
   - 细节贴图：`TextureBank` 用 **Blob Web Worker 池**（`min(3, max(1, hardwareConcurrency-1))` 个 Worker）
     把内联 WebP 解码成 `ImageBitmap`（`imageOrientation:'flipY'`，与主线程 Image 路径方向一致），
     每张贴图只解码一次；Worker 不可用/创建失败/超时/解码失败时自动回退主线程 `Image` 解码，
     只 `console.warn` 不报错。细节阶段前的等待上限 7s，超时也继续构建（最多贴图晚到）。
   - 任一细节阶段抛错：仅 `console.warn` + 该阶段 `status:'failed'`，其余阶段与基础场景照常；
     `onDetailsDone.failed` 与 `getStatus().failedStages` 可查。
   - 平面反射每 2 帧更新；完整灯光切换后 `renderer.shadowMap.autoUpdate=false + needsUpdate=true`，
     阴影贴图只渲染一次（场景/主光静态，观感与逐帧渲染一致，省掉每帧阴影开销）；反射 pass 不再关闭
     `shadowMap.enabled`（否则程序缓存键变化会让全场材质在反射里重编译一套无阴影程序，Intel 上要卡 2 秒）。
   - 3 盏室内点光**默认不投影立方体阴影**（`POINT_SHADOWS=false`，保留月光主光方向阴影）；可省约 3–4s
     着色器编译与每帧 18 次额外阴影渲染；如需 v1 的室内点光阴影，把 `engine.ts` 里 `POINT_SHADOWS` 改回 `true`。
   - `getStatus()` 返回 `{ version, baseReady, detailsDone, detailIndex, detailTotal, detailDone, detailKey, failedStages, workerMode: 'worker'|'main'|'pending', timings }`；
     `timings` 含 `materialsCreated / baseBuilt / archBuilt / baseTexturesReady / baseFrame1 / baseFrame1Ms / baseReady / detailsStart / detailsDone`
     与 `stages[key] = { start, texturesReady, built, precompiled, attached, frame, frameMs, preMs, loopMs, reflMs?, failed? }`（均为相对 `mount()` 的 ms），
     可直接用于性能回归。
   - `onStage` 事件形状：`{ phase:'base', status:'loading'|'ok', progress }`；
     `{ phase:'detail', key, label, index, total, done, status:'loading'|'ok'|'failed' }`；`{ phase:'done', total, done, failed }`。
   - 调试：`debugDisableWorkers:true` 验证主线程回退；`debugFailStages:['interiors','lights']` 验证失败隔离。

- `flowers[].image` 用于 DOM 标记圆钉与选中条缩略图，`decalImage` 用于 3D 贴花（缺省回退 `image`）。
  house.js 现在把两者都设为透明底窗花图（`window_f*.webp` / 自制 SVG），图鉴与面板仍使用 core 的原照片。
- 贴花按图片原始宽高比适配挂载点边长（`f6 218×320`、`f9 243×320` 等不会被拉成正方形）。
- `mount()` 返回 handle；WebGL 不可用或构建失败时回调 `onError` 并返回 `null`（house.js 显示降级卡片）。
- 上下文丢失（`webglcontextlost`）时回调 `onError({ code: 'context-lost' })`，house.js 显示降级卡片；
  点击「重新加载 3D」会 `destroy()` 旧实例并重新 `mount()`。

handle 方法：`isReady()`（v2：基础场景就绪）、`isDetailsDone()`、`getStatus()`（含 `immersive` / `placing` 字段）、
`enterImmersive()` / `exitImmersive()` / `isImmersive()` / `getImmersiveState()` / `setImmersiveCamera(pos?, yaw?, pitch?)`（调试）、
`startSlotPlacement({ size, onConfirm, onCancel })` / `cancelSlotPlacement()` / `isPlacing()` / `getPlacementState()`、`setSlots(slots, flowers?)`、`setFlowers(flowers)`、`setSelected(mountId)`、`getSelected()`、
`setView(key, { immediate, duration })`、`getView()`、`getViews()`、`setAutoRotate(bool)`、`getAutoRotate()`、
`isAutoRotating()`、`setReducedMotion(bool)`、`getMountPoints()`、`getMarkerScreenPositions()`、`projectMount(mountId)`、
`setCamera(pos, target)` / `getCamera()` / `debugOcclusion()`（调试/测试）、`resize()`、`destroy()`。
字段：`ok`、`version`（`2.0.0`）、`canvas`、`container`。`mount()` / handle 的既有字段与方法全部保持向后兼容。

静态成员：`version`、`mount`、`isSupported()`、`MOUNT_POINTS`、`MOUNT_POINT_MAP`、`DEFAULT_MOUNT_IDS`、`DEFAULT_VIEW`、
`VIEW_PRESETS`、`info`。

## 9 个窗位挂载点（world 坐标，见 `engine/mountPoints.ts`）

| mountId | label | 位置（世界坐标） | 朝向 | 说明 |
|---|---|---|---|---|
| `hall_west` | 正房·西书房窗 | (-5.72, 1.95, -4.34) | +Z | 正房南立面西书房大窗西侧窗格（东侧窗格被古树遮挡） |
| `hall_center` | 正房·中窗 | (0.30, 1.95, -4.34) | +Z | 正房南立面中窗 |
| `hall_east` | 正房·东暖阁窗 | (4.78, 1.90, -4.34) | +Z | 正房南立面东暖阁窗最西侧窗格（避开廊柱与东厢屋顶） |
| `east_north` | 东厢·北窗 | (4.90, 1.82, -1.10) | -X | 东厢西立面北窗 |
| `east_middle` | 东厢·茶室窗 | (4.90, 1.82, 1.75) | -X | 东厢西立面茶室门洞（原建筑为敞开隔扇门） |
| `east_south` | 东厢·南窗 | (4.90, 1.82, 4.60) | -X | 东厢西立面南窗 |
| `hall_study` | 正房·书房门 | (-2.40, 1.82, -4.36) | +Z | 正房南立面书房门洞 |
| `hall_living` | 正房·客厅门 | (3.00, 1.82, -4.36) | +Z | 正房南立面客厅门洞 |
| `moon_gate` | 月洞门·影壁 | (-4.98, 1.56, 2.87) | +Z | 月洞门影壁上的八角漏窗（花窗） |

**默认 6 个**（`core.data.js` 的 `DEFAULT_MOUNT_IDS`，顺序即 s1..s6）：
`hall_study, hall_living, east_north, east_middle, east_south, moon_gate`

原因：默认镜头（`house` 预设，SW 3/4 视角）下，`hall_west` 被西回廊屋顶遮挡、`hall_center` 被庭院古树遮挡、
`hall_east` 被东厢屋顶遮挡；其余 6 个经射线遮挡检测 + 实拍截图确认清晰可见。被遮挡的三处都在正房，
通过「添加窗位」加入时自动切到「正房」视角（`VIEW_FOR_MOUNT`），保证新窗位可见；`hall_east` 在全景可见，故切回全景。
`HOUSE_MOUNTS` 顺序保持 `hall_west, hall_center, hall_east, east_north, …`，自动添加时正好补上正房三窗。

## 视角预设（`VIEW_PRESETS`）

| key | label | 相机 | 目标 | 备注 |
|---|---|---|---|---|
| `house` | 全景 | (-8.8, 9.4, 15.2) | (1.4, 1.6, -1.7) | 默认；比原工程全景更近、略低，6 个默认窗位清晰可见 |
| `hall` | 正房 | (3.6, 2.7, 3.0) | (-1.8, 1.9, -4.4) | 从庭院东侧回望正房，避开西回廊屋顶与古树，可见西书房窗 / 中窗 / 书房门 |
| `east` | 东厢 | (-4.5, 4.0, 9.0) | (4.9, 1.8, 1.8) | 东厢三窗 + 廊下茶室 |
| `moon` | 月洞门 | (-5.8, 3.0, 11.2) | (-5.7, 1.4, 2.7) | 月洞门 + 八角漏窗 |
| `overview` | 鸟瞰 | (-21.2, 16.8, 22.0) | (0.25, 1.25, -0.15) | 原工程全景 |

- 交互：单指/左键拖动旋转、滚轮/双指缩放；`enablePan = false`（避免把房子拖丢），`minDistance 3.4 / maxDistance 46`。
- 窄屏（竖屏手机）自适应：保持与桌面一致的**水平视野**（`fov = 2·atan(tan(14°)·1.6/aspect)`，上限 88°），
  避免竖屏只看到院子中间一条；无需单独的移动端相机预设。
- 视角切换为 ~1.05s 缓动（用真实时间推进，低帧率设备也能按时完成）；减少动效时立即切换。
- 自动旋转：默认关闭；开启后 `OrbitControls.autoRotate`（约 0.058 rad/s），减少动效时强制关闭并禁用开关。
- 减少动效：自动旋转关闭、视角瞬切、光晕/呼吸动画静止（CSS `@media (prefers-reduced-motion)` + `body.pb-reduce-motion`）、
  场景内雨/水/灯的时间流速降为 0.35×、贴满庆祝花瓣不生成。

## 3D 贴花 / 光晕 / DOM 标记

- 贴花：`PlaneGeometry` + `MeshBasicMaterial`（透明、`alphaMap` 圆角柔边遮罩、`depthWrite:false`、`toneMapped`），
  位于窗面前 0.05m；贴花图片先栅格化到 Canvas 再上传 WebGL（SVG data URL 直接 `texImage2D` 在部分 Chrome/ANGLE
  组合下会报 `bad image data`，Canvas 纹理稳定）。
- 空位光晕：加法混合金色虚线框 + 柔光（Canvas 动态生成，不占 bundle 体积）；选中时叠加更亮的金色包角框。
- DOM 标记：引擎在容器内创建 `.house-markers` 层与 `button.house-marker`，**每帧**按相机投影写入
  `transform: translate3d(x,y,0) translate(-50%,-50%)`；标记位置/样式在 `house.css`。
  - 空位：`.is-empty`（金色 `+`、呼吸光圈、hover/选中显示标签）；已贴：`.is-filled`（透明底窗花缩略图圆钉）；
    选中：`.is-selected`（放大 1.16×、亮金环 + 外发光、标签常显）。
  - 可见性：背面（窗法线与相机方向点积 ≤ 0.12）隐藏；屏幕外隐藏；**遮挡检测**（从相机向窗位锚点射线，被屋檐/树/墙挡住
    则隐藏，节流 ≈0.45s 或相机移动 >2.5m 时重算），避免标记"浮"在遮挡物上。用户旋转视角后会自动重新判定。
  - 点击：`pointerdown` 阻止冒泡，不与 OrbitControls 冲突；点击 3D 窗位/贴花/空位光晕（非拖拽轻点）同样触发
    `onSlotSelect`；点击空白处触发 `onBackgroundClick`。
  - 可访问性：标记为 `<button>`，带 `aria-label`（含窗位名、已贴窗花名或"空窗位"）、`aria-pressed`（选中态）、
    `title`；不可见时 `tabIndex=-1` / `aria-hidden`。

## 已实现的 house.js 交互（`createHouseModule(ctx)`）

- 进入 `#/house` 全屏 3D；`ctx.getHouseSlots()` → 引擎 `slots`，`ctx.getOwnedFlowers()` → 引擎 `flowers`（含透明窗花图）。
- 点空窗位 → 高亮选中（3D 金色框 + 标记）→ `ctx.openFlowerPanel({ mode:'select', context:'house', selectedId, title:'选择窗花', onSelect })`
  → 选花后 `ctx.placeFlowerInSlot(slot.id, f.id)` → 3D 贴花 + 标记缩略图 + 进度更新；同一窗花可重复贴。
- 点已贴窗位 → 选中 + 底部操作条：`换一张`（打开面板并高亮当前花）、`取下`、`移除窗位`、`取消`；空窗位为「空着，还没贴」+ `贴窗花` / `移除窗位` / `取消`。
- 添加窗位：`ctx.getAvailableMounts()` 取第一个（`HOUSE_MOUNTS` 顺序）→ `ctx.addHouseSlot(mountId)`（id `s<n>` 递增）
  → 按 `VIEW_FOR_MOUNT` 切视角（正房西窗/中窗 → `hall`；东暖阁 → `house`；东厢 → `east`；月洞门 → `moon`）
  → 自动打开选花面板；9 个全加后按钮禁用。
- 移除窗位：`移除窗位` 进入移除模式（标记出现红色 × 角标 + 顶部提示「点一下要移除的窗位；再点一次或按 Esc 退出」；再点取消或 Esc 退出）；点标记移除；
  仅剩 1 个窗位时禁止（提示「至少留一个窗位」）；带窗花的窗位先 `ctx.confirm` 二次确认（「去掉这个窗位？」）；选中操作条里也可直接移除当前窗位。
- 重置房子：`ctx.confirm` 二次确认（danger）→ `ctx.resetHouse()` → 恢复默认 6 个空位、回全景、关闭自动旋转。
- 贴满：`is-full` 状态（进度胶囊描金）+ 20 片花瓣飘落动画（减少动效时省略）+ `ctx.toast` 成功提示。
- 视角按钮（全景/正房/东厢/月洞门/鸟瞰）、自动旋转开关（减少动效时禁用并提示）、返回主界面（`ctx.goHome()`；先关面板）。
- 加载态（v2）：全屏加载层只有印章 + 标题「正在打开院子…」+ 进度条（`onProgress` 驱动）；**基础场景 `onReady` 立即淡出**，不等人为延时、不等细节。
- 细节提示（v2）：基础就绪后右上/左上挂一枚不挡操作的小胶囊「细节加载 i/5」（`pointer-events:none`，`[data-house-detail]`，`title/aria-label` 带当前阶段名；`rootEl.dataset.detailState = 'loading' → 'done'`、`data-detail-key`、`data-details-done="1"` 便于自动化）；全部细节结束即隐藏。不挡选花、贴花、旋转、切视角。
- 降级态（v2 精简文案）：WebGL 不可用 →「3D 打不开」/上下文丢失 →「3D 断了」/脚本缺失 →「3D 没加载出来」；按钮「重新加载」「回主界面」；重试会销毁旧引擎重新挂载。
- 持久化：全部经 `ctx`（`placeFlowerInSlot` / `addHouseSlot` / `removeHouseSlot` / `resetHouse`），不直接碰 localStorage；
  监听 `house-changed`、`owned-changed`、`state` 自动同步（面板删除自制窗花、设置改动动效等）。
- 键盘/Esc：面板/确认框打开时 Esc 交给它们；否则 Esc 退出移除模式或取消选中。
- 触摸设备：标记标签仅在选中/移除模式显示，避免遮挡画面；移动端底部操作栏 + 选中操作条自动上移避让。

### house.js 使用的 ctx 接口

`ctx.state.houseSlots`（只读兜底）、`ctx.getHouseSlots()`、`ctx.getOwnedFlowers()`、`ctx.getAvailableMounts()`、
`ctx.addHouseSlot(mountId)`、`ctx.removeHouseSlot(slotId)`、`ctx.placeFlowerInSlot(slotId, flowerId)`、
`ctx.removeFlowerFromSlot(slotId)`、`ctx.resetHouse()`、`ctx.openFlowerPanel(opts)`、`ctx.closeFlowerPanel()`、
`ctx.on('house-changed' | 'owned-changed' | 'state', fn)`、`ctx.confirm(opts)`、`ctx.toast(msg, type)`、`ctx.playSfx(name)`、
`ctx.motionReduced()`、`ctx.icon(name, size)`、`ctx.esc(str)`、`ctx.goHome()`、`ctx.update(fn)`（仅当上述 house 专用方法缺失时的兜底）。

## v3.0 新增（身临其境 + 新建窗位 + 删除窗位 + 文案正常化）

### 1. 观看位置移到下方 +「身临其境」

- `.house-views` 从左上移到**左下**（桌面 `left:20; bottom:20`；移动端在底部操作栏上方一行，可横向滚动）；`.house-actions` 仍在右下；
  `.house-selection` 底部居中并上移避让（桌面 `bottom:76px`；移动端 `bottom:100px`，位于视角行上方）；三者实测不重叠。
- 视角行最后新增 **「身临其境」**（`.house-view--immersive`，`data-act="immersive"`，金色描边更醒目）；点击进入第一人称步行：
  - 相机切到人眼高度 1.6m，初始位于庭院池塘南侧 `(1.05, 1.66, 5.45)` 面向正房；FOV 58°（竖屏自动加宽保持水平视野）。
  - **WASD / 方向键** 走动（2.35 m/s），**Shift** 加速（3.9 m/s）；**鼠标/单指拖拽**环顾（约 0.0032 rad/px，无需 pointer lock），俯仰限制 ±55°；轻微步行起伏（减少动效时关闭）。
  - **碰撞/边界**（`walk.ts`）：可行走矩形 = 庭院南北两片 / 正房前廊 / 正房室内（书房+客厅）/ 西回廊 / 东厢台阶与西侧廊 / 茶室门洞 / 东厢室内；
    阻挡矩形 = 正房南立面（仅书房门、客厅门两处门洞可穿）、东厢西立面（仅茶室门洞可穿）、月洞门墙；池塘多边形外扩 14% 禁入（不落水）；
    另有古树/太湖石/石缸/芭蕉圆形障碍。带 X/Z 滑动：可沿墙滑行，不穿墙、不出院子；可沿台阶/廊道走进正房室内（视线高度随地面 0.06→0.36→0.40 平滑过渡）。
  - 进入后 **隐藏所有界面**：house.js 给 `.house-screen` 加 `is-immersive`（CSS 隐藏顶栏、视角行、操作栏、选中条、细节提示、模式提示、加载层、`.house-markers`、花瓣），
    引擎 `windows.setUiHidden(true)` 隐藏空位光晕/选中环/3D 标记；**保留 3D 窗花贴花**；同时清除已有 toast、关闭面板；右下角只显示「退出」按钮
    （`data-act="exit-immersive"`，`.house-immersive-exit`）；Esc / 该按钮均可退出；无任何教程/说明文字。
  - 自动旋转进入时暂停（`controls.autoRotate=false`、`controls.enabled=false`）；退出时恢复相机位置/目标、当前视角、选中窗位、自动旋转
    （先关 autoRotate 再 `update(0)`，确保相机精确回到进入前位置，然后恢复自动旋转）。
  - 移动端：支持拖拽环顾与退出（不显示额外控件；键盘设备同样可走动）。
- 引擎事件：`onImmersiveChange(active)`；`getStatus().immersive`；`root.__house.isImmersive()/getImmersive()/getImmersiveState`（调试）。
  `rootEl.dataset.mode = 'immersive'`、`data-immersive="1"`、class `is-immersive`。

### 2. 新建窗位（任意表面自定义窗位）

- 底部操作改为 **「新建窗位」**（`data-act="new-slot"`）+ **「重置房子」**（`data-act="reset"`）；旧「添加窗位」「移除窗位」按钮移除。
- 点击「新建窗位」进入放置模式（按钮变「取消新建」+ 顶部提示条「点击场景表面放置窗位，按 Esc 或右键取消」，`rootEl.dataset.mode = 'placing'`、class `is-placing`）：
  - 鼠标/触摸移动时对场景**实体表面**做 raycast（`collectPlacementSolids()`：底座、正房/东厢/回廊/月洞门、室内家具、山石/花缸等不透明实体；排除天空/雨丝/雾/灯笼/水面/树叶/贴花/光晕/标记）；
    命中时在表面上方 6cm 显示 **3D 矩形框预览**（4 边 + 四角 + 半透明填充，`depthTest:false`，朝法线贴合、法线始终朝相机一侧 → 正面/背面/室内/地面都能放）；法线与视线几乎平行（侧面）或未命中表面时隐藏预览。
  - **单击确认**（按下-抬起位移 ≤7px、≤650ms）创建；预览框隐藏期间点击无效；**Esc / 右键**取消；拖动仍由 OrbitControls 旋转视角（用于转到背面/侧面），拖动不触发创建。
  - 创建后调用 `ctx.addCustomHouseSlot({ pos, normal, size })`，写入 `state.houseSlots`：
    `{ id:'s<n>', mountId:'custom_s<n>', label:'窗位 N', flowerId:null, custom:true, pos:[x,y,z], normal:[nx,ny,nz], size:1.1 }`；随后自动选中、标记/光晕/贴花就绪，toast「已新建「窗位 N」。」。
- 引擎 `WindowMountSystem`：`setSlots` 接受固定窗位与自定义窗位（`custom + pos/normal/size`）；自定义视觉（贴花/空位光晕/选中环/DOM 标记）按需动态创建、
  删除时整体移除并释放；贴花按 `pos + normal*0.05` 摆放、法线朝向、圆角遮罩、不闪烁不穿墙；3D 点击（`userData.mountId`）与 DOM 标记点击均走 `onSlotClick`；
  自定义窗位不做遮挡射线裁剪（只按 facing/屏幕裁剪），背面视角转过来后标记/贴花可见。
- core：`normalizeSlots` 兼容 v2 旧存档并清洗 custom 项（pos/normal 有限、|pos|≤12、normal 归一化、size 0.5–2.4、label 唯一、id/mountId 去重/补全、最多 40 个窗位）；
  `addCustomHouseSlot({pos, normal, size})` 返回 slot 或 null；`ctx.addCustomHouseSlot` 暴露；`removeHouseSlot(slotId)`/`placeFlowerInSlot`/`removeFlowerFromSlot` 天然支持自定义窗位；
  `resetHouse()` 恢复默认 6 空位并清除 custom；`getAvailableMounts()`/`addHouseSlot()` 保留兼容。
- 刷新/重进：自定义窗位（位置/法线/大小/贴花）随 `state.houseSlots` 持久化；`normalizeLoaded` 会清掉未拥有窗花的 `flowerId`。

### 3. 删除窗位

- 点击任意窗位（含固定/自定义、空/已贴）→ `.house-selection` 提供 **「删除窗位」**（`data-act="remove-slot"`，文字「删除窗位」；仅剩 1 个时禁用并提示「至少保留一个窗位」）。
- 点击后 `ctx.confirm` 二次确认：标题「删除窗位？」，已贴花时 `「label」上贴有《X》，删除窗位会一并取下；窗花仍保留在「我的窗花」中。`，空位时 `确定删除窗位「label」？`；
  确认 → `ctx.removeHouseSlot(slotId)` → 状态与 3D 场景（贴花/标记/光晕/选中环）移除，toast「已删除窗位「label」。」。旧「移除窗位」模式逻辑已移除。
- Esc 行为：面板/确认框打开时交给它们；放置模式取消放置；沉浸模式退出；普通模式取消选中。

### 4. 文案正常化（书面、简洁）

- loading：「正在加载院子…」；细节提示仍为「细节加载 i/5」。
- 选中条：`未贴窗花` / `已贴《X》` + `贴窗花 / 换一张 / 取下 / 删除窗位 / 取消`。
- toast：`已贴上《X》。`、`已取下《X》。`、`已新建「窗位 N」。`、`已删除窗位「X」。`、`已重置为默认窗位。`、`已贴满全部窗位。`、
  `已开启自动旋转。`/`已关闭自动旋转。`、`已开启减少动效，自动旋转不可用。`、`添加失败，请重试。`、`删除失败，请重试。`、`取下失败，请重试。`、`重置失败，请重试。`、`至少保留一个窗位。`、`尚未拥有这张窗花。`、`3D 场景尚未就绪，请稍后再试。` 等。
- 确认框：`删除窗位？` / `重置房子？`（说明精简）；放置提示：`点击场景表面放置窗位，按 Esc 或右键取消`；降级卡片保持 v2 简短文案。
- 测试钩子保留：`data-ready` / `data-loading` / `data-detail-state` / `data-detail-key` / `data-details-done` / `data-filled` / `data-total` / `data-mode` / `data-immersive`、
  `root.__house` 扩展 `isImmersive()/isPlacing()/getImmersive()/getPlacement()/getStatus()`；按钮 `data-act="view|immersive|exit-immersive|new-slot|reset|remove-slot|replace|remove-flower|place|close|autorotate|back"`。

## 验证摘要（v3 交付前实测，真实 Intel 集显 D3D11，`file://` 打开临时整页构建 `paperbloom-v3-test.html`）

> v3 变更只改 `src/house3d/**`、`src/js/house.js`、`src/styles/house.css`、`src/js/core.js` 的窗位相关函数；整页由 lead 统一构建。
> 测试用临时构建与脚本在 `.tmp_house_v3/`（已删除），未触碰 `html/纸上生花.html` 与 `src/generated`。

- **桌面整页 1440×900：54/54 通过**。要点：
  - 渐进加载不回归：基础就绪 ≈1.1s、5 细节全部完成、无 console.error、无外部请求。
  - 布局：视角行 6 个按钮在左下（`[20,844,518,36]`）、操作栏在右下（`[1213,840,207,40]`、只有「新建窗位」「重置房子」）不重叠；「身临其境」在最后。
  - 新建窗位：放置模式（`mode=placing`、提示条、隐藏标记）→ 鼠标移到正房立面命中（pos `[1.1856,0.8806,-4.37]`、normal `[0,0,1]`）出现 3D 框 → 单击创建 `custom_s7/窗位 1`（total 7，选中条「未贴窗花 / 贴窗花 / 删除窗位」，toast 正常）→ 选 f1 贴花（贴花/标记/进度同步）；**刷新后** custom 位置/法线/贴花保持且标记可见；
    删除（确认框「删除窗位？」含窗花说明；取消保留；确认 → total 6、标记消失、toast「已删除窗位…」）；Esc 取消、右键取消、未命中天空单击不创建（仍在放置模式）；
    **背面**：`setCamera` 转到正房背面后命中背面墙（normal.z≈-1）→ 创建 `pos.z≈-9.2` 的窗位且背面标记可见；
    重置：确认「重置房子？」→ 恢复默认 6 空位、custom 清除、toast「已重置为默认窗位。」、回全景。
  - 身临其境：进入后 `mode=immersive`、`.house-top/.house-views/.house-actions/.house-selection/.house-detail/.house-markers` 全部 `display:none`、`exitBtn` 在右下 `[1329,836,91,44]`、可见按钮只有 `exit-immersive`、旧 toast 被清空、autoRotate 暂停、相机 `(1.05,1.66,5.45)` yaw 0 朝正房；
    W 前进（0.75s 移动 >1m）、Shift+W 0.5s 移动 2.05m；朝池塘直走停在 `z=4.37`（不落水）；从 `(3.3,1.0)` 经客厅门走进正房到 `z=-8.25`（视线高度 2.02m，能进正房）、继续走被后墙挡在 `z=-8.55`（不穿墙）；拖拽 yaw 改变 -0.80 rad；上/下拖拽 pitch clamp 在 ±0.96 rad（±55°）；
    Esc 退出：界面/标记/选中条恢复、相机回到进入前（`[3.54,2.7,3.04]`→退出后 80ms `[3.51,2.7,3.07]`，之后自动旋转恢复继续缓慢转动）、视角仍为正房、选中仍为 hall_study、自动旋转恢复开启；右下「退出」按钮同样可退出并恢复。
  - 已知非错误 GL warning：`Feedback loop formed between Framebuffer and active Texture` 3–4 次（反射/水体 pass，v2/v1 同款；无 error、画面正常）。
- **移动端 390×844：15/15 通过**：视角行 `[10,748,370,38]` 与操作栏 `[10,796,370,38]` 上下相邻不重叠；点空窗位选花贴上；选中条 `[10,644,370,100]` 在视角行上方不重叠且无横向溢出；点「新建窗位」→ 指针移动出框 → 点按确认创建（total 7）→ 删除回 6；进入沉浸后仅 `exit-immersive` 可见且在视口内（`[295,788,83,42]`）、拖拽 yaw 改变 -0.51 rad、点退出恢复界面/选中/无溢出；无 console.error/无外部请求。
- 说明：v2 的细节失败隔离 / Worker 回退 / 降级等逻辑本次未改动；整页渐进加载路径在桌面测试中复测通过（基础就绪、细节完成、无报错）。

## 验证摘要（v2 交付前实测：headless Chrome，真实 Intel 集显 D3D11 路径，`file://` 直接打开）

> 注：本机 headless Chrome 默认参数即走真实 Intel GPU（`ANGLE (Intel, Intel(R) Graphics ... Direct3D11)`），
> 只有显式加 `--use-angle=swiftshader` 才走软件渲染；下面的耗时均为真实 GPU 数据，机器上同时有其它 headless
> 任务时会有 ±30–50% 波动。测试脚本与截图在 `.tmp_house_v2/`，交付前已全部删除。

- 真实单文件 `html/纸上生花.html`（`file://#/house`）整页验收 **38/38** 通过：
  - 基础场景先出现：导航 → `[data-ready="1"]` **约 1.1–1.3s**（engine `timings.baseReady` ≈ 0.5–1.1s，冷启动/其它任务抢 GPU 时 2.3s 左右）；
    就绪瞬间 loading 遮罩 `.is-done` 淡出、`data-loading="done"`，此时 `__house.isDetailsDone()===false`（确实没等细节）；
  - 5 个细节阶段自动后台加载，`onStage` 5×loading + 5×ok + done；从基础就绪到 `[data-details-done="1"]` **约 +2.4–2.6s**
    （即整座院子全细节约 3.7–4.0s；v1 全量就绪约 9–11s）；各细节挂入帧耗时 5–130ms（预编译生效），
    `lights` 阶段有一次 0.55–0.85s 的反射/阴影首帧（该阶段总增量约 1.0–1.2s）；
  - 细节小提示真实显示「细节加载 2/5 … 4/5」+ 当前阶段 title，`pointer-events:none`，在视口内、不挡操作；完成即隐藏；
  - 真实面板：点空窗位 → 选花 → 贴上；换一张；取下；多窗位；添加窗位（总数 7、自动切正房视角并开面板、Esc 关面板）；
    移除模式 + 带花确认（取消/确认）；重置确认；自动旋转开/关；视角切换；贴花 toast、确认文案、选中条按钮均为精简口语化文案；
  - 返回 `#/home` 再进 `#/house`：窗位持久化、基础场景再次快速就绪、细节再次全部加载完；
  - 全程无外部网络请求、无未捕获异常、无 `console.error`；`workerMode='worker'`。
- 移动端 390×844 **12/12** 通过：基础就绪 ≈1.3s；无横向溢出；默认 6 标记都在视口内；细节提示在视口内且不挡操作；
  完成态无溢出；点空窗位→选花→贴上；选中条与底部操作栏不重叠（rect 实测）；切东厢视角后仍无溢出；无控制台报错。
- WebGL 不可用（拦截 `getContext('webgl*')`）**4/4**：降级卡片「3D 打不开」+「重新加载」「回主界面」，可回主界面；
  仅 THREE/house 自身的可预期降级日志，无其它报错。
- 上下文丢失（`WEBGL_lose_context.loseContext()`）**4/4**：降级卡片「3D 断了」→ 点「重新加载」→ 基础场景恢复 → 细节再次全部加载完。
- Worker 不可用（`window.Worker` 抛错）**3/3**：自动回退主线程解码（`workerMode='main'`），仅一条 `console.warn`；
  基础就绪 + 5 个细节全部加载完成，无 `console.error`。
- 失败隔离（`debugFailStages:['interiors','lights']`，独立引擎页）**4/4**：两阶段失败仅 `console.warn`，其余 3 阶段照常完成，
  `onStage` 以 `failed` 上报且最后仍发 `done`；基础场景在失败后仍可点窗位。
- 引擎独立页渐进/时序测试 **12/12**：基础就绪先于细节、26 张基础贴图先解码、Worker 池生效、无外部请求、无脚本报错、
  各阶段挂入帧 ≤ 270ms。
- 已知非错误提示：个别运行会看到 0–4 条 GL 驱动 warning `Feedback loop formed between Framebuffer and active Texture`
  （水面/地面反射 pass 采样反射目标，v1 同款路径；不影响画面与交互，控制台无 error）。
- 测试用 `.tmp_house_v2/`（harness、CDP 脚本、截图、日志）已在交付前全部删除；整页截图见项目根 `screenshots/`（lead 维护）。

## 已知限制

- 默认视角下 `hall_west` / `hall_center` 被建筑/古树遮挡，`hall_east` 被东厢屋顶遮挡，故默认 6 个不含它们；
  添加后切到「正房」/「全景」即可看到。若需在默认视角显示 `hall_center`，需接受其约 1/3 被树枝遮挡。
- 全场景（含水面实时反射、Bloom、2048 阴影）在原工程基础上未削减；极低端集显上帧率可能偏低。
  `pixelRatio` 上限 1.75（小屏 1.5）与 1024 阴影（小屏）已做折中；如需更轻量可在 `engine.ts` 调低 `bloomPass`/阴影。
- v2 默认关闭 3 盏室内点光阴影（`POINT_SHADOWS=false`）；月光主光方向阴影保留。与 v1 的差异仅在室内家具的
  点光阴影细节，全景/正房/东厢目视对比基本一致。
- 完整灯光切换（`lights` 阶段）在部分设备/冷缓存下可能出现约 0.5–1.5s 的短暂卡顿（反射/阴影首帧 + Bloom 着色器编译）；
  这是目前渐进链路里唯一可能被感知的卡点，若后续需要进一步优化，可考虑把 Bloom 着色器也做临时场景预编译。
- 个别运行出现的 GL `Feedback loop` warning 未定位到具体 draw call（疑似反射 pass 与阴影/水体交互），
  不影响渲染结果与交互，按 GL 驱动 warning 容忍。
- v3 沉浸碰撞为简化 2D 模型（矩形区域 + 少量圆形障碍），不逐像素贴合家具/台阶（室内家具不阻挡走动、可穿桌案）；
  西侧月洞门墙外（后花园）与东厢以南花木区不可进入；东厢室内可经茶室门洞进入。移动端沉浸不提供走动虚拟摇杆（满足「拖拽环顾 + 退出」最低要求，键盘设备可走动）。
- 新建窗位放置面为不透明实体表面（排除天空/雨丝/雾/灯笼/水面/树叶贴片/窗位标记）；窗花贴花默认按方形边长适配 1.1m，可在 `startSlotPlacement({size})`/`addCustomHouseSlot({size})` 调整（0.5–2.4m）。
- 放置模式下若在细节阶段尚未加载完时进入，可放置表面以当时已挂载的建筑/室内为准（重建/刷新后仍保持）。
- 遮挡检测为节流射线检测（非逐帧），快速拖动视角时标记显隐可能延迟 ≤0.45s。
