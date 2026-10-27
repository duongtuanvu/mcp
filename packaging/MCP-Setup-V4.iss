#define MyAppName "LinSuMi V4"
#define MyAppVersion "4.0.0"
[Setup]
AppId={{3B7BB87A-9715-48AB-8861-6C4CE3544DF7}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
DefaultDirName={autopf}\LinSuMi-V4
DefaultGroupName=LinSuMi V4
OutputDir=dist
OutputBaseFilename=LinSuMi-V4-Setup
Compression=lzma2
SolidCompression=yes
PrivilegesRequired=admin
WizardStyle=modern
[Files]
Source: "stage-v4\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
[Run]
Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\packaging\setup-v4.ps1"""; Description: "Configure LinSuMi V4"; Flags: postinstall skipifsilent
[UninstallRun]
Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\packaging\uninstall-v4.ps1"" -Full"; RunOnceId: "DisableV4"
