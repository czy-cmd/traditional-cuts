# 素材与授权说明（README-assets）

> 位置：`src/assets/images/` · 内容：**10 张窗花目录图 + 5 张主界面背景图 + 10 张 3D 透明窗花贴图（`window_f1..f10.webp`）** + `manifest.json`
> 更新：2026-12-17 · 负责人：assets
>
> **2.0 更新说明（2026-12-18）**：2.0 起主界面背景已换成 **`src/assets/v2/backgrounds/`** 里的 5 张无人物老宅/老门窗实拍，清单、无人物核查与授权见 [`assets/v2/backgrounds/README-v2-backgrounds.md`](assets/v2/backgrounds/README-v2-backgrounds.md)。本文件第 3 节的 5 张旧背景图仅保留在 1.0 与旧素材目录中，**2.0 构建不再使用**（`build.mjs` 优先读取 v2 背景 manifest）；窗花图鉴 10 张与 3D 透明贴花仍按本文件第 2、4 节使用。
>
> 所有图片均来自 **Wikimedia Commons** 的真实摄影（剪纸作品、剪纸艺人、剪纸课堂、剪纸展览），**逐张打开查看画面内容后再命名、裁切**；不使用矢量图、插画、AI 生成图或百度图片。所有图片均允许再利用（CC0 / CC BY / CC BY-SA），来源与授权逐张记录在 `manifest.json` 和本文件中。

---

## 1. 处理规格

| 项目 | 目录图（10 张） | 背景图（5 张） |
|---|---|---|
| 文件 | `flower_*.webp` | `bg_0*.webp` |
| 尺寸 | 长边 **720px**（方形或按主体裁切，见各图实际尺寸） | **1600×900**（16:9 裁切，主体居中或按人物位置微调） |
| 格式 / 质量 | WebP，Pillow `method=6`，quality **82** | WebP，`method=6`，quality **80**（bg2 因体积降到 78） |
| 单张体积 | 12–140 KB | 55–284 KB（全部 **≤300KB**） |
| 合计 | 约 0.86 MB（881KB） | 约 0.77 MB（793KB） |

- 15 张照片合计约 **1.63 MB**（1674KB），符合「总资源控制在 2MB 内」的要求；另有 10 张 3D 透明窗花贴图约 629KB（见 1.1，合计约 2.30MB）。
- 处理流程：Commons 原图或 1920px / 1280px 缩放版 → 裁切 → Lanczos 缩放 → WebP → 写 `manifest.json`。**未做修图/合成/去水印**；画面中相机时间戳（`2024.06.04 16:xx`）仅通过裁切去除，个别保留的印章/展签见第 2 节备注。
- 素材均为照片，**画质受原拍摄条件限制**（部分有玻璃反光、展柜灯光、现场背景），已尽量裁掉干扰元素。`sourceUrl` 均为对应 Commons 文件页，可核对原始大图与授权。

### manifest.json 结构

```json
{
  "flowers": [
    { "key": "f1", "file": "flower_fu.webp", "title": "福字团花", "theme": "福",
      "meaning": "福气盈门、百福齐聚", "region": "江西九江·瑞昌（瑞昌剪纸）",
      "author": "Fsautaao Yuenam", "license": "CC0",
      "licenseUrl": "https://creativecommons.org/publicdomain/zero/1.0/",
      "sourceUrl": "https://commons.wikimedia.org/wiki/File:...",
      "description": "……", "width": 720, "height": 720, "bytes": 113900,
      "windowFile": "window_f1.webp",
      "windowNote": "由原照片提取红纸镂空纹样、裁切并透明化，仅用于 3D「我的房子」窗上贴花；图鉴与原图授权相同。" }
  ],
  "backgrounds": [
    { "key": "bg1", "file": "bg_01.webp", "title": "把窗花贴起来", "theme": "工序·贴 / 艺人手部特写",
      "author": "Auongkinghe", "license": "CC BY-SA 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0/",
      "sourceUrl": "https://commons.wikimedia.org/wiki/File:...",
      "description": "……", "overlay": 0.55, "width": 1600, "height": 900, "bytes": 81896 }
  ]
}
```

- 任务要求的字段 `key / file / title / author / license / licenseUrl / sourceUrl / description` 均已填写；另附 `theme / meaning / region / width / height / bytes`（目录图）与 `theme / overlay / width / height / bytes`（背景图）供 `src/js/data.js` 直接取用，**不影响**只读必需字段的代码；`flowers` 每项另有 `windowFile / windowNote`（3D 透明贴图，见 1.1）。
- `key`：`f1..f10` 与 `core` 的 10 个目录条目 id 一一对应；`bg1..bg5` 为主界面背景轮播顺序。
- `author`：Commons 元数据中的作者/上传者（摄影者）。f4、f5 的元数据原文为 `Made by Fanghong`，此处简写为 `Fanghong`（同一作者，但两图授权不同，见第 4 节）。
- `description` 中的寓意、常见地区为**教学文案建议**，可按课程需要改写；但**画面内容描述与实物一致**，标题按画面实际内容命名，不硬套主题。

### 1.1 透明窗花贴图 `window_f1..f10.webp`（3D「我的房子」窗上贴花）

> 这 10 张是**从目录图派生的透明底 RGBA WebP**（不是新增照片），专供 3D 房子窗面贴花；图鉴、目录、我的窗花面板仍用 `flower_*.webp` 原图。贴图由目录照片经抠图、裁切与透明化派生，逐张核对后登记在 `manifest.json` 中。

| key | 文件 | 尺寸 | 大小 | 透明区* | 抠图方式 | 授权（随原图） |
|---|---|---|---|---|---|---|
| f1 | `window_f1.webp` | 306×320 | 83KB | 51% | 红纸提取 | CC0 |
| f2 | `window_f2.webp` | 298×320 | 20KB | 32% | 红纸提取 | CC BY-SA 4.0 |
| f3 | `window_f3.webp` | 320×311 | 69KB | 47% | 红纸提取 | CC BY-SA 4.0 |
| f4 | `window_f4.webp` | 320×266 | 39KB | 49% | 红纸提取 | CC BY 2.5 |
| f5 | `window_f5.webp` | 320×303 | 54KB | 60% | 红纸提取 | CC BY-SA 3.0 |
| f6 | `window_f6.webp` | 218×320 | 57KB | 50% | 红纸提取 | CC0 |
| f7 | `window_f7.webp` | 315×320 | 98KB | 38% | 红纸提取 | CC0 |
| f8 | `window_f8.webp` | 320×285 | 67KB | 36% | 红纸提取 | CC0 |
| f9 | `window_f9.webp` | 243×320 | 68KB | 13% | 红纸提取（整张红纸、福字镂空） | CC BY-SA 3.0 |
| f10 | `window_f10.webp` | 320×272 | 76KB | 41% | 色彩饱和度抠图（多色纸片保留，白底/展框/展签透明） | CC0 |

\* 透明区 = alpha<10 的像素占比，供判断贴花镂空程度（f9 百福图本身是整张红纸，故透明区最小；f10 为多色拼贴，透明区约四成）。

- **对应关系**：`window_fN.webp` 严格对应 `fN` 的 `flower_*.webp`（f1→window_f1 … f10→window_f10）；`manifest.json` 每个 `flowers` 项的 `windowFile` 字段给出对应文件名。
- **尺寸**：长边 320px、约 300×320，未裁掉窗花主体边缘；f6/f9 为竖长构图（218×320 / 243×320），f4 偏横（320×266）。贴花按图片实际比例显示，**不要拉伸成固定方形**。
- **生成方式**：f1–f9 按红纸色相/饱和度/亮度阈值提取 alpha（红纸不透明、白底与展框透明、镂空处透明）；**f10 为多色纸拼贴**，无法用红纸阈值，改为按色彩饱和度抠出彩色纸片、把白底/展框/展签处理为透明（透明区约四成）。
- **授权**：window 贴图是原照片的改编（裁切/抠图/缩放），**授权与原图相同**：f2/f3/f5/f9 的贴图仍为 CC BY-SA（署名 + 相同方式共享），f4 为 CC BY 2.5（署名），f1/f6/f7/f8/f10 为 CC0。详见第 4 节。
- **使用**：`manifest.flowers[i].windowFile` 给 3D 贴花（引擎 `decalImage`），`file` 给图鉴/缩略图/面板；**不要用 window 贴图替换目录图**（透明底在纸色卡片上会透底且构图不同）。
- **体积**：10 张贴图合计约 **629KB**；15 张照片 1674KB + 贴图 629KB = 约 **2.30MB**（若最终单文件 HTML 全量内联，base64 后约 3.1MB；如「总资源 ≤2MB」是硬指标，请 lead 决定是否只内联 3D 需要的贴图或接受略超）。
- **核查方式**：10 张贴图均已在米色纸底与深蓝夜色底上对照检查，确认透明区与主体完整。

---

## 2. 目录图（10 张，可直接用于 10 个目录条目）

| key | 文件 | 标题（主题） | 尺寸 / 大小 | 作者 | 授权 | 来源（Commons 文件页） |
|---|---|---|---|---|---|---|
| f1 | `flower_fu.webp` | **福字团花**（福） | 720×720 · 111KB | Fsautaao Yuenam | **CC0** | [HK CWB R12S 130](https://commons.wikimedia.org/wiki/File:HK_CWB_%E9%8A%85%E9%91%BC%E7%81%A3_Causeway_Bay_%E7%B6%AD%E5%A4%9A%E5%88%A9%E4%BA%9E%E5%85%AC%E5%9C%92_Victoria_Park_event_%E5%AE%B6%E9%84%89%E5%B8%82%E9%9B%86%E5%98%89%E5%B9%B4%E8%8F%AF_Chinese_Folk_Cultural_Carnival_June_2024_R12S_130.jpg) |
| f2 | `flower_xi.webp` | **双喜（囍）**（喜） | 720×720 · 12KB | OlgaTkachenko | **CC BY-SA 4.0** | [Ієрогліф "Подвійне щастя".jpg](https://commons.wikimedia.org/wiki/File:%D0%86%D1%94%D1%80%D0%BE%D0%B3%D0%BB%D1%96%D1%84_%22%D0%9F%D0%BE%D0%B4%D0%B2%D1%96%D0%B9%D0%BD%D0%B5_%D1%89%D0%B0%D1%81%D1%82%D1%8F%22.jpg) |
| f3 | `flower_chun.webp` | **春字团花**（春 / 团花） | 720×718 · 80KB | Lanneixi | **CC BY-SA 4.0** | [Chinese Paper Cutting.png](https://commons.wikimedia.org/wiki/File:Chinese_Paper_Cutting.png) |
| f4 | `flower_zodiac_pig.webp` | **生肖·猪（福猪）**（生肖·猪） | 720×582 · 43KB | Fanghong | **CC BY 2.5** | [Chinese paper cutting-Pig.jpg](https://commons.wikimedia.org/wiki/File:Chinese_paper_cutting-Pig.jpg) |
| f5 | `flower_zodiac_dog.webp` | **生肖·狗（瑞犬）**（生肖·狗） | 720×691 · 51KB | Fanghong | **CC BY-SA 3.0** | [DogYearPaperCutting.jpg](https://commons.wikimedia.org/wiki/File:DogYearPaperCutting.jpg) |
| f6 | `flower_zodiac_horse.webp` | **生肖·马（马到成功）**（生肖·马） | 545×720 · 108KB | Fsautaao Yuenam | **CC0** | [HK CWB R12S 141](https://commons.wikimedia.org/wiki/File:HK_CWB_%E9%8A%85%E9%91%BC%E7%81%A3_Causeway_Bay_%E7%B6%AD%E5%A4%9A%E5%88%A9%E4%BA%9E%E5%85%AC%E5%9C%92_Victoria_Park_event_%E5%AE%B6%E9%84%89%E5%B8%82%E9%9B%86%E5%98%89%E5%B9%B4%E8%8F%AF_Chinese_Folk_Cultural_Carnival_June_2024_R12S_141.jpg) |
| f7 | `flower_zodiac_dragon.webp` | **生肖·龙（云龙团花）**（生肖·龙） | 720×720 · 140KB | Fsautaao Yuenam | **CC0** | [HK CWB R12S 133](https://commons.wikimedia.org/wiki/File:HK_CWB_%E9%8A%85%E9%91%BC%E7%81%A3_Causeway_Bay_%E7%B6%AD%E5%A4%9A%E5%88%A9%E4%BA%9E%E5%85%AC%E5%9C%92_Victoria_Park_event_%E5%AE%B6%E9%84%89%E5%B8%82%E9%9B%86%E5%98%89%E5%B9%B4%E8%8F%AF_Chinese_Folk_Cultural_Carnival_June_2024_R12S_133.jpg) |
| f8 | `flower_bird.webp` | **花鸟团花**（花鸟 / 团花） | 720×642 · 140KB | Fsautaao Yuenam | **CC0** | [HK CWB R12S 142](https://commons.wikimedia.org/wiki/File:HK_CWB_%E9%8A%85%E9%91%BC%E7%81%A3_Causeway_Bay_%E7%B6%AD%E5%A4%9A%E5%88%A9%E4%BA%9E%E5%85%AC%E5%9C%92_Victoria_Park_event_%E5%AE%B6%E9%84%89%E5%B8%82%E9%9B%86%E5%98%89%E5%B9%B4%E8%8F%AF_Chinese_Folk_Cultural_Carnival_June_2024_R12S_142.jpg) |
| f9 | `flower_baifu.webp` | **百福图**（福 / 百福） | 603×720 · 102KB | Patricia Bjaaland Welch | **CC BY-SA 3.0** | [100 Fu (a papercut).JPG](https://commons.wikimedia.org/wiki/File:100_Fu_(a_papercut).JPG) |
| f10 | `flower_pomegranate.webp` | **榴鱼花果（旬邑彩贴剪纸）**（石榴·多子 / 鱼·余） | 720×704 · 93KB | Fsautaao Yuenam | **CC0** | [HK CWB R12S 138](https://commons.wikimedia.org/wiki/File:HK_CWB_%E9%8A%85%E9%91%BC%E7%81%A3_Causeway_Bay_%E7%B6%AD%E5%A4%9A%E5%88%A9%E4%BA%9E%E5%85%AC%E5%9C%92_Victoria_Park_event_%E5%AE%B6%E9%84%89%E5%B8%82%E9%9B%86%E5%98%89%E5%B9%B4%E8%8F%AF_Chinese_Folk_Cultural_Carnival_June_2024_R12S_138.jpg) |

### 逐张画面核对与裁切备注

- **f1 福字团花**：实拍装框作品。大红圆形团花，中心一个大「福」字，外圈层层小「福」字，最外为花瓣形花边；左下角有「瑞昌剪纸」印章。裁切保留团花与印章，裁掉右下相机时间戳。有轻微玻璃反光。
- **f2 双喜（囍）**：实拍剪纸。大红「囍」字，左右对称，笔画方正，白墙/白纸底。已裁紧使「囍」占满画面；画面上部有轻微光照渐变，非水印。
- **f3 春字团花**：实拍剪纸。圆形团花由内到外层层剪出「春」字，外缘花瓣形镂空；红纸贴在金色反光底面上，故底色呈金褐色。画面无文字/时间戳。
- **f4 生肖·猪**：实拍剪纸作品扫描式白底图。红纸胖猪，饰花朵与铜钱纹，白底干净；作者 Fanghong（2007 猪年作品，CC BY 2.5）。
- **f5 生肖·狗**：实拍剪纸作品白底图。红纸狗立于花枝间，饰花朵与卷草纹；作者 Fanghong（2005 狗年作品，CC BY-SA 3.0）。
- **f6 生肖·马**：实拍立轴装裱作品。骏马昂首扬蹄，饰牡丹、铜钱与花卉，下方大朵牡丹，左上与右下有印章；裁切保留立轴主体与印章，裁掉右下相机时间戳。
- **f7 生肖·龙**：实拍装框作品。圆形团花中巨龙穿行祥云，旁有宝珠，右下有印章；保留画心与印章，裁掉右下相机时间戳。
- **f8 花鸟团花**：实拍装裱作品。圆形团花中一只冠羽华丽的长尾鸟立于牡丹花丛上，花叶层层环绕，右上/左下有印章；裁掉右下相机时间戳，保留两枚印章与金色锦边。
- **f9 百福图**：实拍剪纸。红纸方阵剪出上百个不同篆体「福」字，上方题「百福图」三字；保留完整红纸与题字，白底干净。
- **f10 榴鱼花果**：实拍装框作品，标签为「国家非遗 旬邑彩贴剪纸」（陕西旬邑彩贴剪纸，多色纸剪贴）。画面中可辨认**石榴**（裂开露籽的圆果）、**鱼**（右下蓝紫鳞鱼，左侧亦有鱼形）、花卉与蝴蝶；保留底部「国家非遗 旬邑彩贴剪纸」标签条，裁掉右下相机时间戳。**这是 10 张中唯一的彩色剪纸，也是唯一覆盖「石榴·多子」「鱼·余」的图。**

### 主题覆盖与缺口（请 lead 知悉）

- **已覆盖**：福（f1、f9）、喜（f2）、春（f3）、生肖（f4 猪、f5 狗、f6 马、f7 龙）、团花（f3 / f7 / f8）、花鸟（f8）、石榴·多子 + 鱼·余（f10）。
- **缺「寿」**：Wikimedia Commons 上未检索到可确认的、授权清晰的独立「寿」字/寿星/松鹤平面剪纸照片。曾选中一张「富贵长春」松鹤图（HK R12S 119），逐张放大查看后发现是**立体纸艺/通草画类工艺画，不是平面剪纸**，已弃用（宁缺毋滥，避免图文不符）。**替代方案**：① 目录第 10 项用 f10 石榴鱼（已落地）；② 若课程必须出现「寿」，可由 lead 在文案/小游戏配对中保留「桃—寿」寓意，或由 craft 模块用自制矢量团花补一张「寿」字窗花；③ 也可用 f9 百福图（福寿绵长）作过渡。
- **无独立「鱼」图**：f10 一张同时含石榴与鱼，可在文案里分别点出「石榴—多子」「鱼—余」，满足小游戏「配对」的知识点。
- **数量**：真实照片 10 张目录图 + 5 张背景图均已落地，无需替代占位图。

### 前端使用提醒

- 尺寸不全是 720×720：f1/f2/f3/f7/f10 为 720×720；f4 720×582、f5 720×691、f6 545×720、f8 720×642、f9 603×720。**请用固定比例容器 + `object-fit: cover`**，不要写死 720×720，也不要 `object-fit: contain`（会露白边）。
- 卡片底色建议纸色 `#f7f3ea` / 白，图片本身多为白底或白纸边，阴影下观感统一。
- `f2`（12KB）非常轻，适合首屏或预加载；`f7`/`f8` 最大（约 140KB）仍远低于预算。
- 图片文件名固定，直接 `<img src="assets/images/flower_xxx.webp">` 或由 `build.mjs` 内联为 data URL 均可；`manifest.json` 的 `file` 即相对 `src/assets/images/` 的文件名。

---

## 3. 背景图（5 张，1.0 旧版；2.0 已改用 `src/assets/v2/backgrounds/`）

| 推荐序 | key | 文件 | 标题（主题） | 大小 | 作者 | 授权 | 建议 `overlay` |
|---|---|---|---|---|---|---|---|
| 1 | bg1 | `bg_01.webp` | **把窗花贴起来**（工序·贴 / 手部特写） | 81KB | Auongkinghe | **CC BY-SA 4.0** | 0.50–0.55 |
| 2 | bg2 | `bg_02.webp` | **工坊里的剪纸素材**（工坊 / 剪纸素材） | 284KB | Auongkinghe | **CC BY-SA 4.0** | 0.58–0.62 |
| 3 | bg3 | `bg_03.webp` | **剪纸课堂**（课堂 / 传承） | 196KB | Auongkinghe | **CC BY-SA 4.0** | 0.55–0.60 |
| 4 | bg4 | `bg_04.webp` | **沈松柏在剪纸**（剪纸艺人 / 工作场景） | 55KB | Auongkinghe | **CC BY-SA 4.0** | 0.55–0.60 |
| 5 | bg5 | `bg_05.webp` | **走进剪纸展厅**（剪纸展览 / 纸艺空间） | 177KB | ALB 302 AOE woapsing | **CC0** | 0.62–0.68 |

> `overlay` 为建议的深色遮罩强度（0=原图，1=全黑）；清单里的数值是主界面「底部 55% 渐变遮罩」之外的整图压暗参考值，可按实际卡片对比度微调。`manifest.json` 中已给出默认 `overlay`。

### 逐张画面核对与用途建议

- **bg1 把窗花贴起来**（源：`粘贴剪纸 20240630.jpg`，3807×2537）：双手特写——一手按住白纸上的红色团花，一手拿胶棒涂抹，旁边散落红纸屑。画面重心在中间、文字最少、暖色红纸突出，**最适合首屏**；主界面 Logo 居中偏上、卡片居中时，红团花正好落在卡片后方，不会显得杂乱。
- **bg2 工坊里的剪纸素材**（源：`剪纸素材 20240630.jpg`，4096×2730）：桌面俯拍——彩色剪纸（脸谱、生肖等）、红纸、剪刀、胶棒、笔筒。色彩最丰富、最有「工坊」感；画面偏满，建议 overlay 略高（0.58–0.62）保证卡片可读。
- **bg3 剪纸课堂**（源：`沈松柏的剪纸课 20240630.jpg`，4096×2730）：剪纸艺人沈松柏在教室前方讲课，孩子们围坐桌前动手剪；投影幕上有剪人像口诀。故事感强，契合「开始学习」；原上传者已对儿童面部做马赛克处理，可放心使用。画面偏亮，overlay 0.55–0.60。
- **bg4 沈松柏在剪纸**（源：`沈松柏在剪纸 20240630.jpg`，3456×4608）：艺人低头伏案运剪的半身特写，红衣蓝袖、戴眼镜，正在绿色垫板上剪黑色剪纸；右侧背景有投影字样「后剪」（裁切后只剩局部两字）。人物情绪最集中，**适合作为「剪纸艺人」代表图**；建议 overlay 0.55–0.60。
- **bg5 走进剪纸展厅**（源：`SZ 深圳 ... R12S 103.jpg`，4000×3000）：深圳美术馆剪纸展入口，巨大的红色剪纸花叶拱门、展标「THE GLORIES OF THE BLACK SOIL / 黑土浓情」与展厅内装框剪纸，一位观众驻足观看。视觉冲击最强、红色面积大，但右侧有展标文字；如担心与 Logo/卡片冲突，**放最后一张**并 overlay 0.62–0.68，或作为「我的房子/学习」等次级页面的背景。
- 备选未采用：**「满墙窗花」**（`Chinese paper cuttings.jpg`，ProjectManhattan，CC BY-SA 3.0，3567×2204）——摊位挂满福/春/囍窗花，内容很贴题，但细节极密，1600×900 即使压到 q55 仍约 333KB，超出 300KB 限制，故未纳入。若放宽单张体积或接受降分辨率，可随时替换 bg3/bg5。

### 背景图使用提醒

- 均已做 16:9 裁切（1600×900）；移动端 `<img>`/`background-size: cover` 会自动再裁，人物类（bg3/bg4）主体居中偏上，竖屏裁切时仍能保留人物。
- 主界面遮罩：建议底部 55% 深色渐变 + 图片级 `overlay` 微调（`bg` 里已给建议值）。bg5/bg2/bg3 较亮，可适当加高；bg1/bg4 可略低。
- 全部为 WebP；如需 JPG 兜底可临时转码，但建议直接 WebP（现代浏览器均支持）。

---

## 4. 授权汇总与发布注意（重要）

### 4.1 授权分布

| 授权 | 数量 | 图片 | 发布要求 |
|---|---|---|---|
| **CC0 1.0**（公有领域贡献） | 6 | f1、f6、f7、f8、f10、bg5 | 无需署名，可自由使用；建议仍注明来源（本 README 已记录） |
| **CC BY 2.5** | 1 | f4（Fanghong） | **必须署名**作者 + 标明授权 + 链接授权条款 + 注明是否修改 |
| **CC BY-SA 3.0** | 2 | f5（Fanghong）、f9（Patricia Bjaaland Welch） | **必须署名 + 相同方式共享**（见下） |
| **CC BY-SA 4.0** | 6 | f2（OlgaTkachenko）、f3（Lanneixi）、bg1–bg4（Auongkinghe） | **必须署名 + 相同方式共享**（见下） |

> 透明贴图 `window_f2/f3/f5/f9.webp` 是 f2/f3/f5/f9 的派生改编，**同样受 CC BY-SA 约束**；其余贴图随原图为 CC BY 2.5 或 CC0（见 1.1 表）。

授权文本来自 Commons 文件页元数据（`LicenseShortName` / `License`，经 API 逐张读取，2026-12-17）。
授权条款链接：CC0 <https://creativecommons.org/publicdomain/zero/1.0/> · CC BY 2.5 <https://creativecommons.org/licenses/by/2.5/> · CC BY-SA 3.0 <https://creativecommons.org/licenses/by-sa/3.0/> · CC BY-SA 4.0 <https://creativecommons.org/licenses/by-sa/4.0/>。

### 4.2 必须署名与相同方式共享的图片（CC BY-SA，共 8 张）

> 以下 **8 张为 CC BY-SA**，发布时**必须署名 + 注明授权 + 附授权链接 + 注明已修改（裁切/缩放/转 WebP）**；其中 **CC BY-SA 还要求「相同方式共享」**——若公开传播包含这些图片的作品，需以相同或兼容的 CC BY-SA 协议共享（至少图片及其改编部分）。课程作业如仅在校内提交/展示且保留署名，风险较低；若上线公开网页，建议在页脚/「关于」/设置弹层中加入「素材与授权」清单。

| 图片 | 作者 | 授权 |
|---|---|---|
| f2 双喜（囍） | OlgaTkachenko | CC BY-SA 4.0 |
| f3 春字团花 | Lanneixi | CC BY-SA 4.0 |
| f5 生肖·狗 | Fanghong | CC BY-SA 3.0 |
| f9 百福图 | Patricia Bjaaland Welch | CC BY-SA 3.0 |
| bg1 把窗花贴起来 | Auongkinghe | CC BY-SA 4.0 |
| bg2 工坊里的剪纸素材 | Auongkinghe | CC BY-SA 4.0 |
| bg3 剪纸课堂 | Auongkinghe | CC BY-SA 4.0 |
| bg4 沈松柏在剪纸 | Auongkinghe | CC BY-SA 4.0 |

其余 **7 张**：
- **CC BY 2.5（需署名）**：f4 生肖·猪 —— Fanghong；
- **CC0（无需署名）**：f1、f6、f7、f8、f10（Fsautaao Yuenam，2024 香港维多利亚公园家乡市集嘉年华实拍）、bg5（ALB 302 AOE woapsing，2025 深圳美术馆剪纸展实拍）。

### 4.3 建议的署名文案（可直接放入页面「素材与授权」）

```text
本页图片来自 Wikimedia Commons，已裁切、缩放并转为 WebP：
· 福字团花、生肖·马、生肖·龙、花鸟团花、榴鱼花果、走进剪纸展厅 © Fsautaao Yuenam / ALB 302 AOE woapsing，CC0 1.0
· 生肖·猪 © Fanghong，CC BY 2.5
· 双喜（囍） © OlgaTkachenko，CC BY-SA 4.0；春字团花 © Lanneixi，CC BY-SA 4.0；
  生肖·狗 © Fanghong，CC BY-SA 3.0；百福图 © Patricia Bjaaland Welch，CC BY-SA 3.0；
  把窗花贴起来、工坊里的剪纸素材、剪纸课堂、沈松柏在剪纸 © Auongkinghe，CC BY-SA 4.0
以上 CC BY / CC BY-SA 作品均经过裁切、缩放与格式转换，授权条款见 creativecommons.org。
```

### 4.4 其他风险提示

1. **摄影著作权 vs 剪纸作品著作权**：照片的著作权属于摄影师/上传者（上述授权即为照片授权）；画面中的剪纸作品本身可能另有著作权（f4/f5 为 Fanghong 创作，f9 为 Patricia Bjaaland Welch 拍摄的百福图，f1/f6/f7/f8/f10 为九江瑞昌剪纸摊位展品，f2/f3 为民间样式）。本项目为**课程作业、非商业、注明来源**；若要公开商用或参赛出版，建议复核剪纸作品本身的授权，或替换为 CC0 图。
2. **CC BY-SA 的「相同方式共享」**：若发布整页，建议在页脚明示「本页素材部分采用 CC BY-SA 4.0/3.0，转载请注明作者与协议」；如不能接受相同方式共享，建议用 CC0 图替换（目录图中 f1/f6/f7/f8/f10 为 CC0；背景中仅 bg5 为 CC0，其余 4 张需替换为其他 CC0 实拍）。
3. **肖像/隐私**：bg3 中儿童面部已由原上传者在 Commons 版本中做马赛克处理；bg4 为公开活动中的艺人工作照；均无特写敏感信息。如学校有额外肖像要求，可只用 bg1/bg2/bg5。
4. **水印/时间戳**：f1/f6/f7/f8/f10 原图为展会展品实拍，右下角带相机时间戳；已通过裁切去除（f1 左下「瑞昌剪纸」印章、f10 底部「国家非遗 旬邑彩贴剪纸」展签为作品/展陈信息，已保留，属正常内容）。
5. **图片质量**：实拍照片存在玻璃反光（f1、f7）、装裱金边（f8、f10）、展陈背景（f6 立轴边缘）等；已尽量裁切。若 lead 觉得某张影响整体质感，可直接用备选替换（见下）。

---

## 5. 备选与后续替换（未纳入交付）

| 候选 | 来源 / 授权 | 情况 |
|---|---|---|
| 富贵长春·松鹤图 | HK CWB R12S 119 · CC0 | 画面为松、鹤、牡丹与「富贵长春」题字，但放大查看是**立体工艺画**而非平面剪纸，**已弃用**（避免图文不符） |
| 满墙窗花 | `Chinese paper cuttings.jpg` · ProjectManhattan · CC BY-SA 3.0 | 满墙福/春/囍窗花，内容贴题；1600×900 WebP 最低约 333KB（q55），超 300KB 未采用；放宽体积即可用 |
| 生肖·虎（艺人手持） | `沈松柏 20240630 101115.jpg` · Auongkinghe · CC BY-SA 4.0（竖图 1944×2593） | 沈松柏手持红色虎剪纸，可作「生肖·虎」或「艺人」补充 |
| 十二生肖彩色系列 | HK CWB R12S 124–155 等 · CC0 | 九江瑞昌剪纸「十二生肖」彩色装框作品（鼠/牛/虎/兔/龙/蛇/马/羊/猴/鸡/狗/猪），可替换 f4–f7 或扩展 |
| 云南博物馆剪纸展柜 | `Paper cuts (jian zhi) - Yunnan Provincial Museum` · Public domain | 展柜内多幅红色剪纸，可作背景/讲解配图 |
| 窗花市集（另一张） | `Chinese paper cuttings.jpg` 同源 | 即上表「满墙窗花」 |

> 若需补充「寿」或独立「鱼」：Commons 现有检索结果中未见可确认的对应实拍；建议由 craft 模块生成红色「寿」字/鱼形矢量窗花作为教学补充，或保留 f10 的石榴+鱼组合并在文案中说明。

---

## 6. 审查与复现

- 审查用总览图与临时脚本不随交付保留；最终素材以 `src/assets/images/` 下的 15 张照片、10 张贴图与 `manifest.json` 为准。
- 复现：`manifest.json` 中每张的 `sourceUrl` 为 Commons 文件页；按第 1 节参数（裁切 → Lanczos → WebP q82/80）即可重建。裁切框与脚本为临时文件，未随交付保留。
- 校验：15 个 `sourceUrl` 均已请求验证可打开（HTTP 200，2026-12-17）；15 张输出文件均已逐张查看确认画面与命名一致；背景图单张均 ≤300KB；目录图长边均 720px。

---

*本文件与 `manifest.json` 为素材交付的一部分；如替换/增删图片，请同步更新两处。*
