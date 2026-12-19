# 纸上生花 4.0 · Windows 本地安装程序（构建源）

产物：`../download/PaperBloom-4.0-Setup.exe`（约 12.5MB）。

## 安装包内容

| 文件 | 说明 |
|---|---|
| `launcher.py` | 本地启动器（PyInstaller 打包为 `PaperBloom.exe`）：优先用 Edge / Chrome 的 `--app` 应用窗口打开本地页面，找不到时回退默认浏览器；`--main` 跳过开场直接进主界面；`--print-url` 调试用 |
| `setup.iss` | Inno Setup 6 安装脚本（中文向导、默认装到 `%LOCALAPPDATA%\Programs\PaperBloom`、创建桌面/开始菜单快捷方式与卸载入口） |
| `paperbloom.ico` | 应用/安装器图标（「剪」印章） |
| `ChineseSimplified.isl` | Inno Setup 简体中文语言文件（来自 jrsoftware/issrc 仓库） |
| `使用说明.txt` | 随安装包安装到用户目录的使用说明 |

安装包会安装：`PaperBloom.exe`、`html/`（`index.html`、`开局logo.html`、`纸上生花.html`、`剪纸工坊.html`）、`README.md`、`使用说明.txt`、卸载程序。

## 重新构建（Windows）

依赖：Python 3.11 + PyInstaller、[Inno Setup 6](https://jrsoftware.org/isinfo.php)（`ISCC.exe`）。

```powershell
# 1. 准备安装负载（目录与 setup.iss 的 Source 对应：app\html、app\README.md、dist\PaperBloom.exe）
mkdir app\html
copy ..\html\* app\html\
copy ..\README.md app\README.md
copy 使用说明.txt .

# 2. 打包启动器（约 7MB）
pyinstaller --noconfirm --clean --onefile --windowed --name PaperBloom --icon paperbloom.ico --distpath dist --workpath build_py --specpath . launcher.py

# 3. 编译安装程序（约 13MB）
& "C:\Users\<用户名>\AppData\Local\Programs\Inno Setup 6\ISCC.exe" setup.iss
# 产物：output\PaperBloom-4.0-Setup.exe
```

> 说明：`setup.iss` 的 `Source` 路径以脚本所在目录为基准，按上面目录布局即可；`ChineseSimplified.isl` 已随源保存，无需联网。构建中间目录（`app/`、`dist/`、`build_py/`、`output/`、`__pycache__/`）不随仓库保存，构建完可删除。安装程序未做代码签名，首次运行可能触发 SmartScreen 提示。
