# 纸上生花 · 江南雨夜四合院 3D 引擎（house3d）

「我的房子」页面的 3D 部分：把原 `p工作区/中式古风四合院/中式古风四合院` 的雨夜四合院工程改造为
**可离线嵌入单文件 HTML 的引擎**，并负责 9 个窗位挂载点、3D 贴花、空位/选中光晕与跟随相机投影的 DOM 标记。

> 原四合院工程未做任何修改。源码复制到 `src/house3d/engine/` 后改造；纹理压缩为 WebP 存在
> `src/house3d/textures/`，构建时以 base64 data URL 内联进 bundle，运行时零网络请求。

## 产物

| 文件 | 说明 |
|---|---|
| `src/house3d/house3d.bundle.js` | 构建产物（IIFE，约 1.8 MB，gzip ≈ 1.0 MB；38 张纹理 892 KB → base64 1.16 MB）。`<script>` 内联即可，自动挂载 `window.PaperBloomHouse3D` |
| `src/house3d/engine/*.ts` | 引擎源码：`engine.ts`（挂载/相机/循环/销毁）、`mountPoints.ts`（9 窗位与 5 视角）、`windowMounts.ts`（贴花/光晕/标记/遮挡检测）、`textures.ts`；其余 `architecture.ts` 等为原工程场景模块（仅改 `materials.ts` 纹理读取与 `lighting.ts` 阴影分辨率参数） |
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

`build-house3d.mjs` 复用原四合院工程的 `node_modules`（esbuild / three），不额外安装依赖。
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
  onProgress(ratio) {},             // 纹理加载进度 0..1
  onReady() {},                     // 纹理就绪 + 首帧已渲染
  onError(error) {},                // error.code: 'webgl-unavailable' | 'build-failed' | 'context-lost' | 'bad-container'
  onViewChange(viewKey | null) {},  // 预设切换；用户拖动/缩放后为 null
});
```

- `flowers[].image` 用于 DOM 标记圆钉与选中条缩略图，`decalImage` 用于 3D 贴花（缺省回退 `image`）。
  house.js 现在把两者都设为透明底窗花图（`window_f*.webp` / 自制 SVG），图鉴与面板仍使用 core 的原照片。
- 贴花按图片原始宽高比适配挂载点边长（`f6 218×320`、`f9 243×320` 等不会被拉成正方形）。
- `mount()` 返回 handle；WebGL 不可用或构建失败时回调 `onError` 并返回 `null`（house.js 显示降级卡片）。
- 上下文丢失（`webglcontextlost`）时回调 `onError({ code: 'context-lost' })`，house.js 显示降级卡片；
  点击「重新加载 3D」会 `destroy()` 旧实例并重新 `mount()`。

handle 方法：`isReady()`、`setSlots(slots, flowers?)`、`setFlowers(flowers)`、`setSelected(mountId)`、`getSelected()`、
`setView(key, { immediate, duration })`、`getView()`、`getViews()`、`setAutoRotate(bool)`、`getAutoRotate()`、
`isAutoRotating()`、`setReducedMotion(bool)`、`getMountPoints()`、`getMarkerScreenPositions()`、`projectMount(mountId)`、
`setCamera(pos, target)` / `getCamera()` / `debugOcclusion()`（调试/测试）、`resize()`、`destroy()`。
字段：`ok`、`version`、`canvas`、`container`。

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
- 点已贴窗位 → 选中 + 底部操作条：`替换窗花`（打开面板并高亮当前花）、`取下窗花`、`移除窗位`、`取消`。
- 添加窗位：`ctx.getAvailableMounts()` 取第一个（`HOUSE_MOUNTS` 顺序）→ `ctx.addHouseSlot(mountId)`（id `s<n>` 递增）
  → 按 `VIEW_FOR_MOUNT` 切视角（正房西窗/中窗 → `hall`；东暖阁 → `house`；东厢 → `east`；月洞门 → `moon`）
  → 自动打开选花面板；9 个全加后按钮禁用。
- 移除窗位：`移除窗位` 进入移除模式（标记出现红色 × 角标 + 顶部提示；再点取消或 Esc 退出）；点标记移除；
  仅剩 1 个窗位时禁止；带窗花的窗位先 `ctx.confirm` 二次确认。选中操作条里也可直接移除当前窗位。
- 重置房子：`ctx.confirm` 二次确认（danger）→ `ctx.resetHouse()` → 恢复默认 6 个空位、回全景、关闭自动旋转。
- 贴满：`is-full` 状态（进度胶囊描金）+ 20 片花瓣飘落动画（减少动效时省略）+ `ctx.toast` 成功提示。
- 视角按钮（全景/正房/东厢/月洞门/鸟瞰）、自动旋转开关（减少动效时禁用并提示）、返回主界面（`ctx.goHome()`；先关面板）。
- 加载态：全屏加载层（印章 + 进度条 + 百分比；`onProgress` 驱动）；`onReady` 后淡出。
- 降级态：WebGL 不可用 / 引擎缺失 / 上下文丢失 → 降级卡片（原因 + 提示 + `重新加载 3D` + `返回主界面`）；重试会销毁旧引擎重新挂载。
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

## 验证摘要（交付前实测，headless Chrome + SwiftShader）

- 真实单文件 `html/纸上生花.html`（`file://` 直接打开）：`#/house` 3D 就绪、无外部网络请求、无脚本报错；默认 6 标记全部可见。
- 真实「我的窗花」面板选花 / 替换 / 重复贴 / 取下 / 添加窗位（hall_west → 正房视角、hall_center、hall_east → 全景）/
  移除模式（带花确认）/ 重置二次确认 / 贴满庆祝 / 自动旋转 / 返回主界面销毁 → 重新进入持久化 / 模拟 `webglcontextlost` 降级与重试 → 全部通过。
- 移动端 390×844：无横向溢出、顶栏/视角/操作栏/选中条均在视口内、默认 6 标记在视口内、添加窗位切正房视角后标记可见。
- 加载耗时：headless SwiftShader（纯软件渲染）约 4–8s；真实 GPU 浏览器通常 1–3s。
- 测试用 `.tmp_house/`（harness、CDP 脚本、截图、日志）已在交付前全部删除；整页截图见项目根 `screenshots/`（lead 维护）。

## 已知限制

- 默认视角下 `hall_west` / `hall_center` 被建筑/古树遮挡，`hall_east` 被东厢屋顶遮挡，故默认 6 个不含它们；
  添加后切到「正房」/「全景」即可看到。若需在默认视角显示 `hall_center`，需接受其约 1/3 被树枝遮挡。
- 全场景（含水面实时反射、Bloom、2048 阴影）在原工程基础上未削减；极低端集显上帧率可能偏低。
  `pixelRatio` 上限 1.75（小屏 1.5）与 1024 阴影（小屏）已做折中；如需更轻量可在 `engine.ts` 调低 `bloomPass`/阴影。
- 遮挡检测为节流射线检测（非逐帧），快速拖动视角时标记显隐可能延迟 ≤0.45s。
