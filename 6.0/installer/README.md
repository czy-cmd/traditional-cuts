# 纸上生花 6.0 · Windows 本地网页安装程序（构建源）

产物：`../download/PaperBloom-6.0-Setup.exe`（Inno Setup 6 打包）。

安装程序安装的是**完整 6.0 本地网页**：`index.html`（6.0 首页 / 下载与在线预览入口）、`过程.html`、`过程.md`、`html/`（`index.html` 开场入口、`开局logo.html`、`纸上生花.html`、`剪纸工坊.html`）、`screenshots/`，加上 `paperbloom.ico`、`README.md`、`使用说明.txt` 与卸载程序。**不安装启动器 exe**；桌面快捷方式打开本地 `index.html`，开始菜单额外提供「直接进入主界面」（`html/纸上生花.html`）与「制作过程」（`过程.html`），默认浏览器打开，离线运行，图标使用当前「剪」ico。从 4.0 升级安装时（同一 AppId）会先清掉 4.0 平铺在安装目录根下的旧页面。

## 目录内容

| 文件 | 说明 |
|---|---|
| `setup.iss` | Inno Setup 6 安装脚本（中文向导；默认装到 `%LOCALAPPDATA%\Programs\PaperBloom`；创建桌面/开始菜单快捷方式与卸载入口；`[Icons]` 的 `IconFilename` 指向 `paperbloom.ico`） |
| `paperbloom.ico` | 当前应用图标（「剪」印章；安装器/卸载器/快捷方式图标都用它） |
| `ChineseSimplified.isl` | Inno Setup 简体中文语言文件（来自 jrsoftware/issrc 仓库） |
| `使用说明.txt` | 随安装包安装到用户目录的使用说明 |

## 重新构建（Windows）

依赖：[Inno Setup 6](https://jrsoftware.org/isinfo.php)（`ISCC.exe`，本机位于 `%LOCALAPPDATA%\Programs\Inno Setup 6\ISCC.exe`）；不需要 PyInstaller。

```bash
# 1. 准备安装负载（在项目根目录执行）：
#    app/index.html、过程.html、过程.md、README.md、使用说明.txt、paperbloom.ico
#    app/html/*（index.html / 开局logo.html / 纸上生花.html / 剪纸工坊.html）
#    app/screenshots/*.jpg
# 2. 编译安装程序
"/c/Users/54215/AppData/Local/Programs/Inno Setup 6/ISCC.exe" setup.iss
# 产物：output/PaperBloom-6.0-Setup.exe → 复制到 ../download/PaperBloom-6.0-Setup.exe
```

> 说明：`setup.iss` 的 `Source` 以脚本所在目录为基准；`app\`、`output\` 是构建中间/产物目录，不随仓库保存。安装程序未做代码签名，首次运行可能触发 SmartScreen 提示（选择「更多信息 → 仍要运行」）。卸载只删除程序文件，不删除浏览器存档。

## 本次构建记录（2026-12-22 · 6.0 / 6.19.2）

- 6.0 / 6.19.2：存档升 `paperBloom.state.v6`（旧档学习进度重置，窗花/房子/设置保留）；修复学习八关误标已完成；大版本 6.0、小版本 6.19.2；`PaperBloom-6.0-Setup.exe`（约 8.3MB）。
- 负载：`app/` = 6.0 首页 `index.html`、`过程.html`、`过程.md`、`html/` 四页、`screenshots/` 全部截图、`README.md`、`使用说明.txt`、`paperbloom.ico`；不包含 `download/`。
- 产物：`../download/PaperBloom-6.0-Setup.exe`；桌面快捷方式目标 `...\PaperBloom\index.html`；开始菜单含「纸上生花」「纸上生花（直接进入主界面）」「制作过程」「使用说明」「在线预览（GitHub Pages）」「卸载 纸上生花」。
- 安装后的本地 `index.html` 在 `file://` 下自动隐藏「下载安装程序」按钮；可进完整开场、主界面、自由裁剪（模式选择）、制作过程页（含截图与图片放大）。
