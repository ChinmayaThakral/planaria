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
; Windows would end every program that looks at one of these files just then, be it a virus scanner. So only the app itself
; is closed, see below.
CloseApplications=no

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

[Code]
const
  StillOpen = 'Planaria is still open, or another program uses its files. Close it, then start this again.';

// Nobody can write to a program that runs, or that somebody reads.
function InUse(const Name: String): Boolean;
var
  F: TFileStream;
begin
  Result := FileExists(Name);
  if Result then
    try
      F := TFileStream.Create(Name, fmOpenReadWrite or fmShareExclusive);
      F.Free;
      Result := False;
    except
    end;
end;

function Closed(const Ask: Boolean): Boolean;
var
  Name: String;
  Code, I: Integer;
begin
  Name := ExpandConstant('{app}\Planaria.exe');
  Result := not InUse(Name);
  if Result then exit;
  if Ask then
    if MsgBox('Planaria is open, and it has to close for this. What is at work in it stops, and what is written so far is kept. Close it now?', mbConfirmation, MB_YESNO) <> IDYES then exit;
  Exec(Name, '--quit', '', SW_SHOWNORMAL, ewWaitUntilTerminated, Code);
  for I := 1 to 300 do
  begin
    Result := not InUse(Name);
    if Result then exit;
    Sleep(100);
  end;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  if not Closed(not WizardSilent) then Result := StillOpen;
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if CurUninstallStep <> usUninstall then exit;
  if Closed(False) then exit; // the question whether to remove it was answered already
  SuppressibleMsgBox(StillOpen, mbError, MB_OK, IDOK);
  Abort;
end;
