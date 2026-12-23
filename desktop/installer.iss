; Builds the installer: iscc /DVersion=1.0.0 desktop\installer.iss
; The folder build\dist\NEUROFORGE must exist, see neuroforge.spec.
#define Name "NEUROFORGE"

[Setup]
AppId={{6B1C2A53-7E0D-4C55-9B1A-0C7C5B0F4E21}
AppName={#Name}
AppVersion={#Version}
AppPublisher=NEUROFORGE
AppPublisherURL=https://github.com/rmznph/neuroforge-v1.0
; For one user, so administrator rights are not needed.
PrivilegesRequired=lowest
DefaultDirName={localappdata}\Programs\{#Name}
DisableProgramGroupPage=yes
DisableDirPage=auto
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
; Edge WebView2 and Python 3.13 need Windows 10.
MinVersion=10.0
OutputDir=..\build
OutputBaseFilename=NEUROFORGE-Setup
SetupIconFile=icon.ico
UninstallDisplayIcon={app}\{#Name}.exe
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes

[Languages]
Name: "ru"; MessagesFile: "compiler:Languages\Russian.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"

[InstallDelete]
; Files of the previous version could get in the way of the new ones.
Type: filesandordirs; Name: "{app}\_internal"

[Files]
Source: "..\build\dist\{#Name}\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion

[Icons]
Name: "{autoprograms}\{#Name}"; Filename: "{app}\{#Name}.exe"
Name: "{autodesktop}\{#Name}"; Filename: "{app}\{#Name}.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\{#Name}.exe"; Description: "{cm:LaunchProgram,{#Name}}"; Flags: nowait postinstall skipifsilent

; Projects are in %LOCALAPPDATA%\NEUROFORGE and stay there after uninstalling.
