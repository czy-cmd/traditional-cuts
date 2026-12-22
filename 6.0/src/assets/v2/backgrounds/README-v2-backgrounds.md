# 纸上生花 2.0 · 背景轮播图说明（README-v2-backgrounds）

> 位置：`src/assets/v2/backgrounds/` · 内容：**5 张 1600×900 WebP**（`bg_01..bg_05.webp`）+ `manifest.json` + 本文件
> 更新：2026-12-18 · 负责人：assets（task-5）
> 主题：**画面中无人物**的中国老房子 / 老宅院 / 木格窗，贴着春联、福字、红灯笼、剪纸。
> 来源：全部为 **Wikimedia Commons** 真实摄影；逐张打开 1920px 原图核对画面（含远处角落）后才定稿。

---

## 1. 清单与授权

| key | 文件 | 标题 | caption | 尺寸 / 大小 | 作者 | 授权 | 来源（Commons 文件页） |
|---|---|---|---|---|---|---|---|
| bg1 | `bg_01.webp` | **平遥老院门** | 平遥老院门，灯笼映着春联。 | 1600×900 · 186KB | Severin.stalder | **CC BY-SA 3.0** | [Backyard Door in Pingyao.jpg](https://commons.wikimedia.org/wiki/File:Backyard_Door_in_Pingyao.jpg) |
| bg2 | `bg_02.webp` | **老宅红门春联** | 红门春联，福字居中。 | 1600×900 · 196KB | Fred Zheng | **CC BY-SA 3.0** | [過年啦﹗﹗﹗～ - panoramio.jpg](https://commons.wikimedia.org/wiki/File:%E9%81%8E%E5%B9%B4%E5%95%A6%EF%B9%97%EF%B9%97%EF%B9%97%EF%BD%9E_-_panoramio.jpg) |
| bg3 | `bg_03.webp` | **四世一品·古村老宅** | 四世一品，春联映着灰砖老墙。 | 1600×900 · 285KB | LANENWM Meso Amermbalin | **CC0** | [GD 廣東 河源 南源古村 新衙門 N13P 01](https://commons.wikimedia.org/wiki/File:GD_%E5%BB%A3%E6%9D%B1_Guangdong_%E6%B2%B3%E6%BA%90%E5%B8%82_HeYuan_%E6%9D%B1%E6%BA%90%E5%A4%A7%E9%81%93_DongYuan_Avenue_%E5%8D%97%E6%BA%90%E5%8F%A4%E6%9D%91_Nanyuan_Ancient_Village_%E6%96%B0%E8%A1%99%E9%96%80_New_Yamen_door_n_red_CNY_couplets_stickers_April_2026_N13P_01.jpg) |
| bg4 | `bg_04.webp` | **奉政第·古村老宅** | 奉政第前，灯笼高挂。 | 1600×900 · 289KB | LANENWM Meso Amermbalin | **CC0** | [GD 廣東 河源 南源古村 新衙門 N13P 06](https://commons.wikimedia.org/wiki/File:GD_%E5%BB%A3%E6%9D%B1_Guangdong_%E6%B2%B3%E6%BA%90%E5%B8%82_HeYuan_%E6%9D%B1%E6%BA%90%E5%A4%A7%E9%81%93_DongYuan_Avenue_%E5%8D%97%E6%BA%90%E5%8F%A4%E6%9D%91_Nanyuan_Ancient_Village_%E6%96%B0%E8%A1%99%E9%96%80_New_Yamen_door_n_red_CNY_couplets_stickers_April_2026_N13P_06.jpg) |
| bg5 | `bg_05.webp` | **木格窗上的剪纸** | 木格窗里，剪纸成画。 | 1600×900 · 201KB | Guangywatchwii | **CC BY-SA 4.0** | [HKU 香港大學美術博物館 Gallery UMAG wood window Chinese cutting April 2018 LGM.jpg](https://commons.wikimedia.org/wiki/File:HKU_%E9%A6%99%E6%B8%AF%E5%A4%A7%E5%AD%B8%E7%BE%8E%E8%A1%93%E5%8D%9A%E7%89%A9%E9%A4%A8_Gallery_UMAG_wood_window_Chinese_cutting_April_2018_LGM.jpg) |

- 5 张合计约 **1.16MB**（1159KB），每张均 **1600×900、≤300KB**，WebP（Pillow `method=6`，quality 按体积自适应：bg1/bg2/bg5 为 80，bg4 为 76，bg3 为 52）。
- 授权分布：**CC BY-SA 3.0 ×2**（bg1、bg2）、**CC BY-SA 4.0 ×1**（bg5）、**CC0 ×2**（bg3、bg4）。
- 授权文本来自 Commons 文件页元数据（`LicenseShortName` / `License`，经 API 读取，2026-12-18）；5 个 `sourceUrl` 均已请求验证 HTTP 200。

### manifest.json 结构

```json
{
  "backgrounds": [
    { "key": "bg1", "file": "bg_01.webp", "title": "平遥老院门",
      "caption": "平遥老院门，灯笼映着春联。",
      "author": "Severin.stalder", "license": "CC BY-SA 3.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0/",
      "sourceUrl": "https://commons.wikimedia.org/wiki/File:Backyard_Door_in_Pingyao.jpg",
      "description": "……", "overlay": 0.42, "width": 1600, "height": 900, "bytes": 190029 }
  ]
}
```

- 字段：`key`（bg1..bg5）、`file`、`title`、`caption`（短句，可作轮播题注/氛围文案）、`author`、`license`、`licenseUrl`、`sourceUrl`、`description`、`overlay`（整图压暗建议值，配合「底部 55% 深色渐变」使用）、`width`/`height`/`bytes`。
- 轮播顺序按 `bg1 → bg5` 即可；推荐排序与遮罩见第 3 节。

---

## 2. 逐张说明与「无人物」核查

> 核查方法：每张候选都下载 **1920px 大图**逐张查看（含门洞内、窗内、远处、地面、招贴），确认**没有真实人物**（无脸、无背影、无远处小人、无手部、无人群）。下列 5 张全部通过；被淘汰的含人候选见第 5 节。

### bg1 平遥老院门（CC BY-SA 3.0 · Severin.stalder）
- **画面**：山西平遥古城一座老宅的后院门。青砖老墙斑驳，瓦檐上有脊兽，两盏红灯笼挂在门两侧，门框贴红春联与横批；镜头从圆形门洞内往外拍，四周是门洞的黑色暗角。
- **无人物**：门内外、墙头、门洞暗部均无人；无手部/招贴人脸。
- **裁切**：原图 4010×2663（1920×1275 缩略版）→ 取 `(0, 40) – (1920, 1120)` 的 1920×1080 区域，保留瓦檐脊兽、灯笼、春联与门洞，裁掉底部少量台阶；**无相机水印**。
- **适合度**：★★★★★ 最有「老宅 + 灯笼 + 春联」氛围；暗角天然压边，白色 Logo 与卡片叠上去清晰。`overlay` 建议 0.40–0.45。

### bg2 老宅红门春联（CC BY-SA 3.0 · Fred Zheng）
- **画面**：一户老宅的红色木门，两侧贴春联「华夏龙腾气象新／风和日丽好春光」，门心贴菱形「福」字与两张传统年画（骑马门神图案），上方横批「喜迎新春」，门楣为老式木格玻璃气窗。
- **无人物**：门口、窗内、墙面均无真实人物。**注意**：两张年画里有传统骑马人物纹样（印刷图案，非真实人物/照片人脸，尺寸很小）；如审核要求「连印刷人物也不能有」，可把 bg2 换成备选 bg6（见第 5 节）。
- **裁切**：原图 2048×1536（panoramio 老照片，略软）→ 取 `(0, 175) – (1920, 1255)`，保留横批、两侧春联全句、「福」与年画；裁掉门下部与两侧墙面；**无相机水印**。
- **适合度**：★★★★ 红色最集中、年味最足；左/右两侧粉白瓷砖墙偏亮，白字放两侧时需 overlay 0.48–0.55（或让 Logo/卡片居中压在红门上）。

### bg3 四世一品·古村老宅（CC0 · LANENWM Meso Amermbalin）
- **画面**：广东河源南园古村「新衙门」：灰砖老宅门头悬「四世一品」木匾与「春祥」横批，两侧大红春联「秋稔冬祥／春安夏泰」，檐下两盏红灯笼，门前有古村导览牌与「南园古村」标识；背景是古树、旧墙与蓝天。
- **无人物**：门洞内、导览牌、屋檐、地面均无人；导览牌上只有文字与线描小图，无照片人脸。
- **裁切**：原图 4080×3060（1920×1440）→ 取 `(0, 35) – (1920, 1115)`；**裁掉底部手机水印「REDMI NOTE 13 PRO」与日期「2026.04.18 11:31」**，以及部分地面。
- **适合度**：★★★★ 主题最正（老宅 + 春联 + 灯笼 + 匾额）；画面细节很密（砖墙/树叶），1600×900 需压到 **q52** 才 ≤300KB（约 285KB）——在暗色遮罩下观感正常，放大看砖墙会略软；如介意可换备选或放宽体积到 350KB（q72 约 360KB）。`overlay` 建议 0.50–0.56。

### bg4 奉政第·古村老宅（CC0 · LANENWM Meso Amermbalin）
- **画面**：南园古村另一座老宅「奉政第」：青砖瓦顶、石阶、门楣挂「奉政第」木匾，门贴春联「迎春吉祥／春来富贵」与横批，檐下两盏红灯笼；左侧另有小门与灯笼，天空多云。
- **无人物**：两处门洞内均暗、无人；台阶、地面、天空均无人；导览牌文字为村史介绍（无照片人脸）。
- **裁切**：原图 3280×2464（1920×1442）→ 取 `(0, 90) – (1920, 1170)`；裁掉底部手机水印与日期，保留屋顶、石阶、春联与灯笼。压缩 q76 约 289KB。
- **适合度**：★★★★ 构图完整、最有「古村老宅」建筑感；画面偏亮，`overlay` 建议 0.50–0.58。

### bg5 木格窗上的剪纸（CC BY-SA 4.0 · Guangywatchwii）
- **画面**：香港大学美术博物馆（UMAG）内一扇深色木格窗，窗心嵌着三幅红框剪纸：左「博古清供」、中「人物（高士/仕女）」、右「花鸟瓶花」；窗格为冰裂纹/步步锦式木棂，整体深棕色调。
- **无人物**：无真实人物；**中间一幅剪纸内是传统人物纹样**（剪纸作品，不是真人/照片人脸）。若「窗花」必须是红色镂空贴窗，这张是「馆藏剪纸+木格窗」的展陈实景，属于主题内的「木格窗」项。
- **裁切**：原图 4160×3120（1920×1440）→ 取 `(0, 180) – (1920, 1260)` 居中裁切；保留三幅剪纸与大部分木格，**无相机水印**。
- **适合度**：★★★★ 色调最深、白字对比最好，且是唯一直接出现「窗花/剪纸」的图；`overlay` 建议 0.40–0.46。注意它是博物馆展陈而非「贴在老屋窗上的红窗花」。

---

## 3. 轮播与遮罩建议

- **推荐顺序**：`bg1 平遥老院门`（暗角开场最稳）→ `bg2 老宅红门春联`（红门福字，年味）→ `bg3 四世一品`（古村门头）→ `bg4 奉政第`（古村老宅全景）→ `bg5 木格窗剪纸`（暗调收尾，呼应剪纸）。也可按 `manifest.json` 的 bg1→bg5 顺序轮播。
- **overlay 建议**：bg1 0.40–0.45、bg2 0.48–0.55、bg3 0.50–0.56、bg4 0.50–0.58、bg5 0.40–0.46；叠加主界面原有「底部 55% 深色渐变」后，白色 Logo 与半透明卡片都清晰。
- **可读性**：bg1/bg5 整体偏暗，白字对比最好；bg3/bg4 天空与墙面亮，白字/浅色卡片需靠遮罩；bg2 中央红门区域暗、两侧亮，Logo 居中或顶部时没问题。
- 5 张均为 1600×900 横图；移动端 `cover` 裁切时主体（门/窗/灯笼）都位于中部，不会裁掉。

---

## 4. 授权与发布注意（重要）

### 4.1 必须署名（CC BY-SA，共 3 张）

| 图片 | 作者 | 授权 | 要求 |
|---|---|---|---|
| bg1 平遥老院门 | Severin.stalder | CC BY-SA 3.0 | 署名 + 注明授权 + 链接条款 + 注明已修改（裁切/缩放/转 WebP）+ **相同方式共享** |
| bg2 老宅红门春联 | Fred Zheng | CC BY-SA 3.0 | 同上 |
| bg5 木格窗上的剪纸 | Guangywatchwii | CC BY-SA 4.0 | 同上 |

- **CC0 2 张**（bg3、bg4，作者 LANENWM Meso Amermbalin）：无需署名，可自由使用；建议仍注明来源。
- 授权条款链接：CC BY-SA 3.0 <https://creativecommons.org/licenses/by-sa/3.0/> · CC BY-SA 4.0 <https://creativecommons.org/licenses/by-sa/4.0/> · CC0 1.0 <https://creativecommons.org/publicdomain/zero/1.0/>。
- **相同方式共享**：若公开传播包含 bg1/bg2/bg5 的整页作品，需以相同或兼容的 CC BY-SA 协议共享（至少图片及其改编部分）。课程作业/校内提交并保留署名风险较低；若上线公开网页，请在页脚/「关于」加入下方署名文案，或改用 CC0 图片。

### 4.2 建议署名文案（可直接放入页面「素材与授权」）

```text
2.0 背景图来自 Wikimedia Commons，均经裁切、缩放并转为 WebP：
· 平遥老院门 © Severin.stalder，CC BY-SA 3.0
· 老宅红门春联 © Fred Zheng，CC BY-SA 3.0
· 木格窗上的剪纸 © Guangywatchwii，CC BY-SA 4.0
· 四世一品·古村老宅、奉政第·古村老宅 © LANENWM Meso Amermbalin，CC0 1.0
```

### 4.3 风险提示

1. **CC BY-SA 约束**：5 张里 3 张为 CC BY-SA（bg1/bg2/bg5）。若 v2 发布场景不能接受「署名 + 相同方式共享」，可只用 CC0 的 bg3/bg4，并从南源古村 CC0 系列补 2–3 张（如 `N13P 02/04` 等同系列无人门头，见第 5 节）或另找 CC0 老宅红灯笼图；这样可做到全 CC0。
2. **人物**：5 张均无真实人物。仅 bg2 年画中的骑马人物纹样、bg5 剪纸中的人物纹样属于传统图案；如审核极严格（「任何人物形象都不行」），建议用 bg6（夜景灯笼福门，零人像）替换 bg2 或 bg5。
3. **版权归属**：照片著作权属于摄影师/上传者（授权如上）；画面中的春联书法、年画、剪纸、匾额等作品本身可能另有著作权，本项目为课程/非商业用途并注明来源；公开商用前请复核。
4. **画质**：bg2 为 2048×1536 的老照片，放大到 1600×900 略软；bg3 为压到 q52 的 285KB（细节密），属于「≤300KB」约束下的折中；bg1/bg5 画质最好。
5. **水印**：bg3/bg4 原图底部有手机水印（REDMI NOTE 13 PRO + 日期），已通过 16:9 裁切去掉，未做修图；bg1/bg2/bg5 原本无水印。
6. **地点/题材**：bg1 为平遥古城老宅后院门；bg3/bg4 为广东河源南园古村（2026 年 4 月实拍）；bg2 为民间老宅红门（未注明地点）；bg5 为香港大学美术博物馆展陈。均非「贴红色窗花的老屋窗户」，真正的「红色窗花贴窗」实拍在 Commons 的 CC 授权图里极少（多为博物馆展品/室内装饰），本组用春联、福字、红灯笼、木格窗剪纸来承载「窗花年味」。

---

## 5. 候选筛选记录（含被淘汰的含人图，供复核）

**已淘汰（画面中有人，均逐张放大确认）**：

| 候选 | 来源 / 授权 | 淘汰原因 |
|---|---|---|
| `Pingyao 2009 646.jpg`（曹家大院红灯笼老宅巷） | CC BY-SA 4.0 / G41rn8 | 左侧墙根坐着一个人（黄绿外套）——虽然很有氛围，但不符合「无人物」，弃用 |
| `Fu symbols in Forbidden City during Spring Festival.jpg` | CC BY-SA 4.0 | 故宫福字前有大量游客/人群 |
| `Old Town of Lijiang canal 3.JPG` | CC BY 3.0 | 水巷与桥上有多名游客 |
| `古城红旗及红灯笼 - panoramio.jpg` | CC BY 3.0 | 石板路上有多名行人（粉衣人等） |
| `古城小桥流水及红灯笼 - panoramio.jpg` | CC BY 3.0 | 远处桌边坐着数人 |
| `XinHui 新會 XH tour county side brick house entrance door red greeting Feb-2014.jpg` | CC BY-SA 3.0 | 门洞内站着一个人 |
| 南源古村 N13P 03 / 08 / 09（`#83/#86` 等） | CC0 | 门口/门内有人（白衬衫、两名女子等） |
| `February 2024 Lunar New Year decorations 3.jpg` | CC0 | 街市人群 |
| `Chinese New Year decorations on Leal Senado 20150207.jpg` | CC BY-SA 2.0 | 议事亭前地人群 |
| N13P 04（`#77` 白墙老屋+春联+花盆） | CC0 | 无人物，但构图偏杂乱（塑料椅、盆栽、摩托/杂物），未选；可作备用 |

**未采用但可作备选（无人物）**：

| 候选 | 来源 / 授权 | 说明 |
|---|---|---|
| bg6 备选：**大红灯笼亮起来 - panoramio**（夜景：两盏红灯笼 + 玻璃门「福」+ 春联） | CC BY-SA 3.0 / 山海风，2272×1704 | **零人像、零印刷人物**，红调夜景，白字对比好；但为手机夜景、画质偏软，且门为现代玻璃门，不是「老宅」；可替换 bg2 或 bg5 |
| 南源古村 N13P 02（`#80` 四世一品门头特写，春联占满画面） | CC0 / LANENWM Meso Amermbalin，4080×3060 | 无人物；4:3 竖构图，16:9 裁切会切掉匾额或春联下半，故未做背景；可作介绍页配图 |
| 南源古村 N13P 04（白墙老屋 + 春联 + 红灯笼 + 盆栽） | CC0 | 无人物，可作替换 |
| 北京人家门上的春联与福字（`Chinese New Year couplets on a door in Beijing (20220131125222/125237).jpg`） | CC BY-SA 4.0 / N509FZ | 无人物；现代公寓门/室内门，不是老宅，未选 |
| 慈城福字门头（`Cicheng Fuzi Mentou 2013.07.27 14-03-56.jpg`） | CC BY-SA 3.0 | 老墙+福字门头，但无红色春联/灯笼，画面没有年味，未选 |
| 香港大学美术馆木格窗（另一角度） | CC BY-SA 4.0 | 同 bg5 系列 |

---

## 6. 文件与复现

- 交付文件：`bg_01.webp`、`bg_02.webp`、`bg_03.webp`、`bg_04.webp`、`bg_05.webp`、`manifest.json`、`README-v2-backgrounds.md`。
- 处理流程：Commons 1920px 缩略图（`iiurlwidth=1280` 的候选筛选 → 1920px 复检/加工）→ 按各图裁切框裁 16:9 → 缩放 1600×900 → WebP `quality=80`（bg4=76、bg3=52，按 ≤300KB 自适应）`method=6`。
- 校验：5 张均为 1600×900、WebP、≤300KB；5 个 `sourceUrl` 均 HTTP 200；逐张 1920px 人工查看确认无真实人物；`manifest.json` JSON 合法、字段完整。
- 审查图：`信息课作业/.tmp_assets_v2/contact_v2.jpg`（5 张拼图，带 key/标题/授权/caption；**不在交付目录内**，仅保留此一张供 lead 审查，其余临时文件已清理，可随时删除）。
