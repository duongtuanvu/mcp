#define MyAppName "LinSuMi"
#ifndef MyAppVersion
#define MyAppVersion "4.0.0"
#endif
[Setup]
; Stable AppId preserves upgrade ownership.
AppId={{3B7BB87A-9715-48AB-8861-6C4CE3544DF7}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
DefaultDirName={autopf}\LinSuMi
UsePreviousAppDir=no
DefaultGroupName=LinSuMi
OutputDir=dist
OutputBaseFilename=LinSuMi-Setup
Compression=lzma2
SolidCompression=yes
PrivilegesRequired=admin
WizardStyle=modern
SetupIconFile=..\cloud-monitor\public\brand\lsm.ico
[Files]
Source: "stage-v4\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
[UninstallRun]
Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\packaging\uninstall-v4.ps1"" -Full"; RunOnceId: "DisableLinSuMi"
[Code]
var
  LinSuMiConfigExitCode: Integer;

// Mandatory configuration for interactive and silent installs.
// The post-extraction command must propagate its exit code to Setup.
procedure CurStepChanged(CurStep: TSetupStep);
var
  ResultCode: Integer;
  ScriptParams, ErrorText: String;
begin
  if CurStep <> ssPostInstall then
    Exit;

  ScriptParams := '-NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "' +
    ExpandConstant('{app}\packaging\configure.ps1') + '"';
  if not Exec(ExpandConstant('{sys}\WindowsPowerShell\v1.0\powershell.exe'),
      ScriptParams, ExpandConstant('{app}'), SW_SHOW, ewWaitUntilTerminated, ResultCode) then
  begin
    LinSuMiConfigExitCode := 1;
    ErrorText := 'Cannot start LinSuMi configuration: ' + SysErrorMessage(ResultCode);
  end
  else if ResultCode <> 0 then
  begin
    LinSuMiConfigExitCode := ResultCode;
    ErrorText := 'LinSuMi configuration failed (exit code ' + IntToStr(ResultCode) + ').';
  end;

  if ErrorText <> '' then
  begin
    ErrorText := ErrorText + #13#10 +
      'The installation is NOT complete. Configuration log:' + #13#10 +
      ExpandConstant('{commonappdata}\LinSuMi\InstallerLogs\configure.log');
    Log(ErrorText);
    MsgBox(ErrorText, mbError, MB_OK);
    RaiseException(ErrorText);
  end;
end;

function GetCustomSetupExitCode: Integer;
begin
  Result := LinSuMiConfigExitCode;
end;
