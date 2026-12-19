; 纸上生花 4.0 本地安装程序（Inno Setup 6）
#define MyAppName "纸上生花"
#define MyAppVersion "4.0.0"
#define MyAppPublisher "初一（16）班 蔡卓翼、初一（36）班 单泊宁"
#define MyAppURL "https://czy-cmd.github.io/traditional-cuts/4.0/"
#define MyAppExeName "PaperBloom.exe"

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
OutputBaseFilename=PaperBloom-4.0-Setup
SetupIconFile=paperbloom.ico
UninstallDisplayIcon={app}\PaperBloom.exe
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
ShowLanguageDialog=no
VersionInfoVersion=4.0.0.0
VersionInfoProductName={#MyAppName}
VersionInfoCompany={#MyAppPublisher}
VersionInfoDescription=纸上生花 · 剪纸数字工坊 4.0 本地安装程序
VersionInfoProductTextVersion=4.0.0

[Languages]
Name: "chinesesimplified"; MessagesFile: "ChineseSimplified.isl"
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: checkedonce

[Files]
Source: "dist\PaperBloom.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "app\html\*"; DestDir: "{app}\html"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "app\README.md"; DestDir: "{app}"; Flags: ignoreversion
Source: "使用说明.txt"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{group}\纸上生花"; Filename: "{app}\PaperBloom.exe"; WorkingDir: "{app}"; Comment: "打开纸上生花 4.0（本地离线）"
Name: "{group}\纸上生花（直接进入主界面）"; Filename: "{app}\PaperBloom.exe"; Parameters: "--main"; WorkingDir: "{app}"; Comment: "跳过开场与欢迎窗，直接进入功能选择主界面"
Name: "{group}\使用说明"; Filename: "{app}\使用说明.txt"
Name: "{group}\在线预览（GitHub Pages）"; Filename: "https://czy-cmd.github.io/traditional-cuts/4.0/html/index.html"
Name: "{group}\卸载 纸上生花"; Filename: "{uninstallexe}"
Name: "{autodesktop}\纸上生花"; Filename: "{app}\PaperBloom.exe"; WorkingDir: "{app}"; Tasks: desktopicon

[Run]
Filename: "{app}\PaperBloom.exe"; Description: "{cm:LaunchProgram,纸上生花}"; Flags: nowait postinstall skipifsilent
