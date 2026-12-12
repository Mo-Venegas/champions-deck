; Champions Match Extract installer (Inno Setup 6). Built by build.js, which stages the files
; in stage\ and passes the version; see README.md in this folder.
; What it must do is set by the Match Extract book page "The Extract button and what the
; installer must do": one folder per user, the champions-extract:// link, no admin rights.

#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif

[Setup]
AppId={{6F1C2B7E-4A5D-4E2B-9C7A-3D8E5F1A2B90}
AppName=Champions Match Extract
AppVersion={#AppVersion}
AppVerName=Champions Match Extract {#AppVersion}
AppPublisher=the owner
DefaultDirName={userpf}\Champions Match Extract
DisableDirPage=yes
DisableProgramGroupPage=yes
DisableReadyPage=yes
PrivilegesRequired=lowest
OutputDir=out
OutputBaseFilename=Champions-Match-Extract-Setup-{#AppVersion}
SetupIconFile=icon.ico
UninstallDisplayIcon={app}\icon.ico
UninstallDisplayName=Champions Match Extract
WizardStyle=modern
Compression=lzma2/ultra64
SolidCompression=yes
ArchitecturesAllowed=x64compatible
MinVersion=10.0
UsePreviousTasks=yes
CloseApplications=no

[Tasks]
Name: "desktopicon"; Description: "Put a shortcut on the desktop"

[Files]
Source: "stage\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "icon.ico"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{userprograms}\Champions Match Extract"; Filename: "{sys}\wscript.exe"; Parameters: """{app}\Champions Match Extract.vbs"""; WorkingDir: "{app}"; IconFilename: "{app}\icon.ico"
Name: "{userdesktop}\Champions Match Extract"; Filename: "{sys}\wscript.exe"; Parameters: """{app}\Champions Match Extract.vbs"""; WorkingDir: "{app}"; IconFilename: "{app}\icon.ico"; Tasks: desktopicon

[Registry]
; The link the Extract button in Champions Deck and Champions Meta opens to start the app.
Root: HKCU; Subkey: "Software\Classes\champions-extract"; ValueType: string; ValueName: ""; ValueData: "URL:Champions Match Extract"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\champions-extract"; ValueType: string; ValueName: "URL Protocol"; ValueData: ""
Root: HKCU; Subkey: "Software\Classes\champions-extract\DefaultIcon"; ValueType: string; ValueName: ""; ValueData: "{app}\icon.ico"
Root: HKCU; Subkey: "Software\Classes\champions-extract\shell\open\command"; ValueType: string; ValueName: ""; ValueData: """{sys}\wscript.exe"" ""{app}\Champions Match Extract.vbs"" ""%1"""

[Run]
Filename: "{sys}\wscript.exe"; Parameters: """{app}\Champions Match Extract.vbs"""; WorkingDir: "{app}"; Description: "Open Champions Match Extract"; Flags: postinstall nowait skipifsilent

[Code]
const
  DataFolder = 'Champions Match Extract';
  CRLF = #13#10;

{ A path inside a single-quoted PowerShell string. }
function PsQuote(S: String): String;
begin
  Result := S;
  StringChangeEx(Result, '''', '''''', True);
  Result := '''' + Result + '''';
end;

{ Runs a PowerShell script from a file in the setup's temporary folder (no quoting trouble). }
procedure RunPs(Name, Script: String);
var
  F: String;
  Code: Integer;
begin
  F := AddBackslash(ExpandConstant('{tmp}')) + Name;
  SaveStringToFile(F, Script, False);
  Exec('powershell.exe', '-NoProfile -ExecutionPolicy Bypass -File "' + F + '"', '', SW_HIDE, ewWaitUntilTerminated, Code);
end;

{ Stop a copy of this install that is running (its own node.exe), so its files can be
  replaced or removed: ask it to quit, then end what is left. Another copy of Match Extract
  (a folder copy run with the system's Node.js) is left alone. }
procedure StopRunning();
begin
  RunPs('stop.ps1',
    '$n = ' + PsQuote(AddBackslash(ExpandConstant('{app}')) + 'node\node.exe') + CRLF +
    '$mine = { Get-CimInstance Win32_Process | Where-Object { $_.Name -eq ''node.exe'' -and $_.ExecutablePath -eq $n } }' + CRLF +
    'if (& $mine) {' + CRLF +
    '  try { Invoke-WebRequest -UseBasicParsing -Method Post -TimeoutSec 3 -Uri http://127.0.0.1:5178/api/quit | Out-Null } catch {}' + CRLF +
    '  Start-Sleep -Seconds 2' + CRLF +
    '  & $mine | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }' + CRLF +
    '}' + CRLF);
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  StopRunning();
  Result := '';
end;

{ install.json tells the app where its settings and games live: outside this folder, so an
  update or uninstall never touches them. An existing one (an update) is kept. }
procedure CurStepChanged(CurStep: TSetupStep);
var
  F, Home: String;
begin
  if CurStep = ssPostInstall then begin
    F := AddBackslash(ExpandConstant('{app}')) + 'install.json';
    if not FileExists(F) then begin
      Home := AddBackslash(ExpandConstant('{userdocs}')) + DataFolder;
      StringChangeEx(Home, '\', '\\', True);
      SaveStringToFile(F, '{ "dataHome": "' + Home + '" }' + CRLF, False);
    end;
  end;
end;

{ Uninstalling: the app's files go to the Recycle Bin rather than being deleted (the owner never
  wants files destroyed). Settings and games were never in this folder. The uninstaller's own
  files are left for it to remove. }
procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if CurUninstallStep = usUninstall then begin
    StopRunning();
    RunPs('recycle.ps1',
      'Add-Type -AssemblyName Microsoft.VisualBasic' + CRLF +
      '$d = ' + PsQuote(ExpandConstant('{app}')) + CRLF +
      'Get-ChildItem -LiteralPath $d -Force | Where-Object { $_.Name -notlike ''unins*'' } | ForEach-Object {' + CRLF +
      '  if ($_.PSIsContainer) { [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory($_.FullName, ''OnlyErrorDialogs'', ''SendToRecycleBin'') }' + CRLF +
      '  else { [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($_.FullName, ''OnlyErrorDialogs'', ''SendToRecycleBin'') }' + CRLF +
      '}' + CRLF);
  end;
end;
