; Windows installer and uninstaller for Setwright (Inno Setup 6).
; Build: installer\build.ps1 (reads the version from setwright\__init__.py, output in build\release).
; Installs per user without admin rights to %LOCALAPPDATA%\Programs\Setwright.
; Plans and logs live in Documents\Setwright or in the folder chosen in the settings (HKCU\Software\Setwright, DataFolder), the window profile in %LOCALAPPDATA%\Setwright.

#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif
#define AppExe "Setwright.exe"

[Setup]
AppId={{6E0B4C1E-7E4B-4C0C-9E1B-5B1A8F3D27A4}
AppName=Setwright
AppVersion={#AppVersion}
AppVerName=Setwright {#AppVersion}
AppPublisher=nicoflbr
AppPublisherURL=https://github.com/nicoflbr/Setwright
AppSupportURL=https://github.com/nicoflbr/Setwright/issues
AppUpdatesURL=https://github.com/nicoflbr/Setwright/releases
VersionInfoVersion={#AppVersion}
DefaultDirName={autopf}\Setwright
DisableDirPage=yes
DisableProgramGroupPage=yes
DisableReadyPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
OutputDir=..\build\release
OutputBaseFilename=setwright-{#AppVersion}-setup
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
UninstallDisplayIcon={app}\{#AppExe}
UninstallDisplayName=Setwright
SetupIconFile=..\assets\setwright.ico
WizardSmallImageFile=..\assets\wizard-small.bmp,..\assets\wizard-small-2x.bmp
LicenseFile=..\LICENSE
CloseApplications=no

[Languages]
Name: "en"; MessagesFile: "compiler:Default.isl"

[CustomMessages]
en.LaunchNow=Start Setwright now
en.AskData=Also delete your plans and your training log?%n%nFolder: %1%n%nChoose No to keep them, for example for a later reinstall. Deleted files cannot be restored. Story images and plan files in other folders stay in any case.

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"

[InstallDelete]
; Leftovers of an older version must not mix with the new files.
Type: filesandordirs; Name: "{app}\_internal"

[Files]
Source: "..\build\dist\Setwright\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs

[Icons]
Name: "{autoprograms}\Setwright"; Filename: "{app}\{#AppExe}"
Name: "{autodesktop}\Setwright"; Filename: "{app}\{#AppExe}"; Tasks: desktopicon

[Run]
Filename: "{app}\{#AppExe}"; Description: "{cm:LaunchNow}"; Flags: postinstall nowait skipifsilent

[UninstallDelete]
Type: filesandordirs; Name: "{localappdata}\Setwright"

[Code]
{ Asks a running copy to close. A workout in progress is kept and continues at the next start. }
procedure QuitRunning();
var
  Code: Integer;
begin
  if FileExists(ExpandConstant('{autopf}\Setwright\{#AppExe}')) then
    Exec(ExpandConstant('{autopf}\Setwright\{#AppExe}'), '--quit', '', SW_HIDE, ewWaitUntilTerminated, Code);
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  Result := '';
  QuitRunning();
end;

{ Only files that Setwright made are deleted. Anything else in the folder stays, and then the folder does, too. }
procedure RemoveData(Folder: String);
begin
  DeleteFile(Folder + '\Moved to another folder.txt');
  DeleteFile(Folder + '\Plans.xlsx');
  DeleteFile(Folder + '\settings.json');
  DeleteFile(Folder + '\phone.json');
  DeleteFile(Folder + '\progressions.json');
  DeleteFile(Folder + '\glossary.json');
  DelTree(Folder + '\workouts*.csv', False, True, False);
  DelTree(Folder + '\sets*.csv', False, True, False);
  DelTree(Folder + '\journal*.csv', False, True, False);
  DelTree(Folder + '\plan-changes*.csv', False, True, False);
  DelTree(Folder + '\Backups', True, True, True);
  RemoveDir(Folder);
end;

procedure RemoveAll(Folder, Chosen: String);
begin
  RemoveData(Folder);
  if Chosen <> '' then
    RemoveData(Chosen);
  RegDeleteValue(HKCU, 'Software\Setwright', 'DataFolder');
  RegDeleteKeyIfEmpty(HKCU, 'Software\Setwright');
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  Folder, Chosen, Shown: String;
begin
  if CurUninstallStep <> usUninstall then
    Exit;
  QuitRunning();
  Folder := ExpandConstant('{userdocs}\Setwright');
  Chosen := '';
  RegQueryStringValue(HKCU, 'Software\Setwright', 'DataFolder', Chosen);
  Shown := Folder;
  if Chosen <> '' then
    Shown := Chosen;
  if not DirExists(Folder) and not DirExists(Shown) then
    Exit;
  if UninstallSilent() then begin
    if ExpandConstant('{param:REMOVEDATA|0}') = '1' then
      RemoveAll(Folder, Chosen);
  end else if MsgBox(FmtMessage(CustomMessage('AskData'), [Shown]), mbConfirmation, MB_YESNO or MB_DEFBUTTON2) = IDYES then
    RemoveAll(Folder, Chosen);
end;
