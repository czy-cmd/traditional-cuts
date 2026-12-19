# 纸上生花 4.0 · Windows 本地网页安装程序（构建源）

产物：`../download/PaperBloom-4.0-Setup.exe`（Inno Setup 6 打包）。

安装程序安装的是**本地网页**：`index.html`（完整开场入口）、`开局logo.html`、`纸上生花.html`、`剪纸工坊.html`，加上 `paperbloom.ico`、`README.md`、`使用说明.txt` 与卸载程序。**不安装启动器 exe**；桌面/开始菜单快捷方式直接指向本地的 `index.html` / `纸上生花.html`（默认浏览器打开，离线运行），快捷方式图标使用当前「剪」ico。

## 目录内容

| 文件 | 说明 |
|---|---|
| `setup.iss` | Inno Setup 6 安装脚本（中文向导；默认装到 `%LOCALAPPDATA%\Programs\PaperBloom`；网页平铺在安装目录；创建桌面/开始菜单快捷方式与卸载入口；`[Icons]` 的 `IconFilename` 指向 `paperbloom.ico`） |
| `paperbloom.ico` | 当前应用图标（「剪」印章；安装器/卸载器/快捷方式图标都用它） |
| `ChineseSimplified.isl` | Inno Setup 简体中文语言文件（来自 jrsoftware/issrc 仓库） |
| `使用说明.txt` | 随安装包安装到用户目录的使用说明 |

## 重新构建（Windows）

依赖：[Inno Setup 6](https://jrsoftware.org/isinfo.php)（`ISCC.exe`）；不需要 PyInstaller。

```powershell
# 1. 准备安装负载：把 html 下的网页平铺到 app\
mkdir app
copy ..\html\* app\
copy ..\README.md app\README.md

# 2. 编译安装程序
& "C:\Users\<用户名>\AppData\Local\Programs\Inno Setup 6\ISCC.exe" setup.iss
# 产物：output\PaperBloom-4.0-Setup.exe
```

> 说明：`setup.iss` 的 `Source` 以脚本所在目录为基准；`app\`、`output\` 是构建中间/产物目录，不随仓库保存。安装程序未做代码签名，首次运行可能触发 SmartScreen 提示（选择「更多信息 → 仍要运行」）。安装后桌面快捷方式打开 `{安装目录}\index.html`，默认浏览器加载本地网页；卸载只删除程序文件，不删除浏览器存档。

## 本次构建记录（2026-12-19）

- 负载：`app/` 平铺 `html/` 的 4 个页面 + `README.md`；`使用说明.txt`、`paperbloom.ico` 单独加入。
- 产物：`../download/PaperBloom-4.0-Setup.exe`；桌面快捷方式目标 `...\PaperBloom\index.html`，图标 `...\PaperBloom\paperbloom.ico`；开始菜单含「纸上生花」「纸上生花（直接进入主界面）」「使用说明」「在线预览（GitHub Pages）」「卸载 纸上生花」。
- 实测：静默安装 → 文件/快捷方式/图标/注册表；卸载 → 目录/快捷方式/注册表全部清除；安装后的 `index.html` 全链路（开场 → 熟悉项目 → 加载 → 主界面 → 告示）在 `file://` 下通过（不带特殊参数）。
