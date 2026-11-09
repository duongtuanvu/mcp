param([Parameter(Mandatory=$true)][string]$Root,[int]$DashboardPort=8888,[switch]$StartNow)
$ErrorActionPreference='Stop'
$Root=[IO.Path]::GetFullPath($Root).TrimEnd('\')
if($Root -ieq 'D:\mcp'){throw 'Original MCP is protected'}
if($DashboardPort -lt 1024 -or $DashboardPort -gt 65535){throw 'Invalid startup dashboard port'}
$launcher=Join-Path $Root 'extensions\hybrid\start-user-agent.vbs'
if(-not(Test-Path -LiteralPath $launcher)){throw 'User startup launcher missing'}
$stateDir=Join-Path $Root 'runtime\hybrid'
New-Item -ItemType Directory -Path $stateDir -Force|Out-Null
[IO.File]::WriteAllText((Join-Path $stateDir 'user-startup.json'),(@{version=1;dashboardPort=$DashboardPort}|ConvertTo-Json -Compress),[Text.UTF8Encoding]::new($false))
$wsh=New-Object -ComObject WScript.Shell
$startupName=if($env:MCP_V2_STARTUP_NAME -in @('LinSuMi.lnk','LinSuMi V4.lnk')){'LinSuMi.lnk'}else{'MCP All-in-One V2.lnk'}
$shortcut=$wsh.CreateShortcut((Join-Path ([Environment]::GetFolderPath('Startup')) $startupName))
$wscript=Join-Path $env:WINDIR 'System32\wscript.exe'
$shortcut.TargetPath=$wscript
$shortcut.Arguments='//B "'+$launcher+'"'
$shortcut.WorkingDirectory=$Root
$shortcut.WindowStyle=7
$shortcut.Description=if($startupName -eq 'LinSuMi.lnk'){'Start LinSuMi Agent'}else{'Start V2 GUI and Monitor in the interactive user session'}
$shortcut.Save()
$control=Join-Path $Root 'Monitor-Control.cmd'
if(Test-Path -LiteralPath $control){
 $monitorName='LinSuMi Monitor Control.lnk'
 $link=$wsh.CreateShortcut((Join-Path ([Environment]::GetFolderPath('Programs')) $monitorName))
 $link.TargetPath=$control;$link.WorkingDirectory=$Root;$link.Description='Pause or resume Monitor sharing';$link.Save()
}
# Remove owned legacy shortcuts from earlier releases.
if($startupName -eq 'LinSuMi.lnk'){
  $oldStartup=Join-Path ([Environment]::GetFolderPath('Startup')) 'LinSuMi V4.lnk'
  if(Test-Path -LiteralPath $oldStartup){
    $old=$wsh.CreateShortcut($oldStartup)
    if($old.Arguments.Contains($launcher)){Remove-Item -LiteralPath $oldStartup -Force}
  }
  $oldControl=Join-Path ([Environment]::GetFolderPath('Programs')) 'LinSuMi V4 Monitor Control.lnk'
  if(Test-Path -LiteralPath $oldControl){
    $old=$wsh.CreateShortcut($oldControl)
    if($old.TargetPath -ieq (Join-Path $Root 'Monitor-Control.cmd')){Remove-Item -LiteralPath $oldControl -Force}
  }
}
if($StartNow){Start-Process -FilePath $wscript -ArgumentList ('//B "'+$launcher+'"') -WindowStyle Hidden}
