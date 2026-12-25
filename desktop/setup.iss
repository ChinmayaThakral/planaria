; The installer of the desktop app for Windows. desktop/build.mjs starts it with Inno Setup 6.
; It installs for one account, so nobody has to be an administrator. Your sessions stay when you remove the app.

[Setup]
AppId={{6E0F0B6B-3B1C-4C55-9C39-5B7D0A6C1F52}
AppName=Planaria
AppVersion={#Version}
AppPublisher=Planaria
AppPublisherURL=https://github.com/ChinmayaThakral/planaria
AppSupportURL=https://github.com/ChinmayaThakral/planaria/issues
AppUpdatesURL=https://github.com/ChinmayaThakral/planaria/releases/latest
VersionInfoVersion={#Version}
PrivilegesRequired=lowest
DefaultDirName={autopf}\Planaria
DisableProgramGroupPage=yes
ArchitecturesAllowed={#Arch}
ArchitecturesInstallIn64BitMode={#Arch}
MinVersion=10.0
WizardStyle=modern
SetupIconFile=icon.ico
UninstallDisplayIcon={app}\Planaria.exe
UninstallDisplayName=Planaria
Compression=lzma2/max
SolidCompression=yes
; First the app is asked to close, see session-end in main.js. What does not answer is closed after a while.
CloseApplications=force
RestartApplications=no

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; Flags: unchecked
Name: "foldermenu"; Description: "Add ""Open with Planaria"" to the menu of folders"; Flags: unchecked

[InstallDelete]
; Nothing of an older version may stay behind and mix with this one.
Type: filesandordirs; Name: "{app}\resources"

[Files]
Source: "{#Source}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\Planaria"; Filename: "{app}\Planaria.exe"; AppUserModelID: "{#Id}"
Name: "{autodesktop}\Planaria"; Filename: "{app}\Planaria.exe"; Tasks: desktopicon

[Registry]
Root: HKA; Subkey: "Software\Classes\Directory\shell\Planaria"; ValueType: string; ValueData: "Open with Planaria"; Flags: uninsdeletekey; Tasks: foldermenu
Root: HKA; Subkey: "Software\Classes\Directory\shell\Planaria"; ValueType: string; ValueName: "Icon"; ValueData: "{app}\Planaria.exe"; Tasks: foldermenu
Root: HKA; Subkey: "Software\Classes\Directory\shell\Planaria\command"; ValueType: string; ValueData: """{app}\Planaria.exe"" ""%V"""; Tasks: foldermenu
Root: HKA; Subkey: "Software\Classes\Directory\Background\shell\Planaria"; ValueType: string; ValueData: "Open with Planaria"; Flags: uninsdeletekey; Tasks: foldermenu
Root: HKA; Subkey: "Software\Classes\Directory\Background\shell\Planaria"; ValueType: string; ValueName: "Icon"; ValueData: "{app}\Planaria.exe"; Tasks: foldermenu
Root: HKA; Subkey: "Software\Classes\Directory\Background\shell\Planaria\command"; ValueType: string; ValueData: """{app}\Planaria.exe"" ""%V"""; Tasks: foldermenu

[Run]
Filename: "{app}\Planaria.exe"; Description: "{cm:LaunchProgram,Planaria}"; Flags: nowait postinstall skipifsilent
