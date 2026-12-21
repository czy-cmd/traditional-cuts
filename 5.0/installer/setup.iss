; 纸上生花 5.0 本地网页安装程序（Inno Setup 6）
; 安装内容 = 完整 5.0 本地网页（index.html 5.0 首页 / 过程.html / html 下的开场与主页面 / screenshots）+ ico + 说明；
; 桌面/开始菜单快捷方式直接打开本地网页（默认浏览器），图标用当前「剪」ico，不安装启动器 exe。
#define MyAppName "纸上生花"
#define MyAppVersion "5.0.0"
#define MyAppPublisher "初一（16）班 蔡卓翼、初一（36）班 单泊宁"
#define MyAppURL "https://czy-cmd.github.io/traditional-cuts/5.0/"
#define MyAppIcon "paperbloom.ico"

[Setup]
AppId={{6E1A5C2D-4B0F-4C71-9E3A-7F5D2B8C4A10}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppName} {#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppPublisherURL={#MyAppURL}
AppSupportURL={#MyAppURL}
AppUpdatesURL={#MyAppURL}
DefaultDirName={localappdata}\Programs\PaperBloom
DefaultGroupName={#MyAppName}
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
OutputDir=output
OutputBaseFilename=PaperBloom-5.0-Setup
SetupIconFile={#MyAppIcon}
UninstallDisplayIcon={app}\{#MyAppIcon}
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
ShowLanguageDialog=no
VersionInfoVersion=5.0.0.0
VersionInfoProductName={#MyAppName}
VersionInfoCompany={#MyAppPublisher}
VersionInfoDescription=纸上生花 · 剪纸数字工坊 5.0 本地网页安装程序
VersionInfoProductTextVersion=5.0.0

[Languages]
Name: "chinesesimplified"; MessagesFile: "ChineseSimplified.isl"
Name: "english"; MessagesFile: "compiler:Default.isl"

[InstallDelete]
; 4.0 的网页平铺在安装目录根下；5.0 改为 html\ 子目录，升级时清掉旧的平铺页面
Type: files; Name: "{app}\开局logo.html"
Type: files; Name: "{app}\纸上生花.html"
Type: files; Name: "{app}\剪纸工坊.html"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: checkedonce

[Files]
; 完整 5.0 本地网页（index.html = 5.0 首页；html\ 下是开场与主页面）
Source: "app\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "{#MyAppIcon}"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{group}\纸上生花"; Filename: "{app}\index.html"; IconFilename: "{app}\{#MyAppIcon}"; WorkingDir: "{app}"; Comment: "打开纸上生花 5.0（本地网页，离线运行）"
Name: "{group}\纸上生花（直接进入主界面）"; Filename: "{app}\html\纸上生花.html"; IconFilename: "{app}\{#MyAppIcon}"; WorkingDir: "{app}\html"; Comment: "跳过开场与欢迎告示，直接进入功能选择主界面"
Name: "{group}\制作过程"; Filename: "{app}\过程.html"; IconFilename: "{app}\{#MyAppIcon}"; WorkingDir: "{app}"; Comment: "查看 5.0 制作过程页"
Name: "{group}\使用说明"; Filename: "{app}\使用说明.txt"
Name: "{group}\在线预览（GitHub Pages）"; Filename: "https://czy-cmd.github.io/traditional-cuts/5.0/html/index.html"
Name: "{group}\卸载 纸上生花"; Filename: "{uninstallexe}"
Name: "{autodesktop}\纸上生花"; Filename: "{app}\index.html"; IconFilename: "{app}\{#MyAppIcon}"; WorkingDir: "{app}"; Tasks: desktopicon

[Run]
Filename: "{app}\index.html"; Description: "{cm:LaunchProgram,纸上生花}"; Flags: shellexec nowait postinstall skipifsilent
