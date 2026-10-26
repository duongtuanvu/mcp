#define MyAppName "LinSuMi MCP V2"
#define MyAppVersion "2.0.0"
#define MyAppPublisher "LinSuMi"
[Setup]
AppId={{A37AD8A5-7D32-4415-A82A-C6918426DB82}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName={autopf}\LinSuMi-V2
DefaultGroupName=LinSuMi V2
OutputDir=dist
OutputBaseFilename=LinSuMi-V2-Setup
Compression=lzma2
SolidCompression=yes
PrivilegesRequired=admin
WizardStyle=modern
[Files]
Source: "stage\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
[Run]
Filename: "{app}\setup.cmd"; Description: "Configure LinSuMi V2"; Flags: postinstall skipifsilent nowait
