param([switch]$Rollback,[switch]$Full)
$ErrorActionPreference='Stop'
$Root=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..')).TrimEnd('\')
if($Root -ieq 'D:\mcp'){throw 'Production D:\mcp is protected'}
$dir=Join-Path $Root 'runtime\v4-agent'
$config=Join-Path $dir 'config.json'
if(-not(Test-Path -LiteralPath $config) -and -not $Full){Write-Host '[OK] V4 is already disabled';exit 0}
if($Rollback){
  $previous=Join-Path $dir 'config.previous.json'
  if(-not(Test-Path -LiteralPath $previous)){throw 'No previous V4 configuration to restore'}
  Copy-Item -LiteralPath $previous -Destination $config -Force
}elseif(Test-Path -LiteralPath $config){
  $settings=Get-Content -LiteralPath $config -Raw|ConvertFrom-Json
  $settings.enabled=$false
  [IO.File]::WriteAllText($config,($settings|ConvertTo-Json -Compress),[Text.UTF8Encoding]::new($false))
}
$sha=[Security.Cryptography.SHA256]::Create()
try{$installId=([BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($Root.ToLowerInvariant()))).Replace('-','').ToLowerInvariant()).Substring(0,12)}finally{$sha.Dispose()}
$stableState=Join-Path $env:LOCALAPPDATA ('LinSuMi\Agent\'+$installId)
$legacyState=Join-Path $env:LOCALAPPDATA ('LinSuMi-V4\'+$installId)
$stateDir=if($env:LINSUMI_AGENT_STATE_DIR){$env:LINSUMI_AGENT_STATE_DIR}elseif($env:LINSUMI_V4_STATE_DIR){$env:LINSUMI_V4_STATE_DIR}elseif(Test-Path -LiteralPath $stableState){$stableState}elseif(Test-Path -LiteralPath $legacyState){$legacyState}else{$stableState}
$health=Join-Path $stateDir 'health.json'
for($i=0;$i -lt 20 -and (Test-Path -LiteralPath $health);$i++){Start-Sleep -Seconds 1}
if(Test-Path -LiteralPath $health){throw 'V4 supervisor has not stopped; inspect health before removing files'}
if($Full){
  foreach($entry in @(@{name='LinSuMiCore';exe='LinSuMiCore.exe'},@{name='MCPAllInOneV4Core';exe='MCPV2Core.exe'})){
    $service=Get-Service -Name $entry.name -ErrorAction SilentlyContinue
    if($service){
      $expected=Join-Path $Root ('runtime\hybrid\'+$entry.exe)
      $image=(Get-ItemProperty -LiteralPath ('HKLM:\SYSTEM\CurrentControlSet\Services\'+$entry.name)).ImagePath
      if($image -ine ('"'+$expected+'"') -and $image -ine $expected){throw 'LinSuMi service ownership mismatch'}
      if($service.Status -ne 'Stopped'){Stop-Service -Name $entry.name -ErrorAction Stop}
      & sc.exe delete $entry.name | Out-Null
      if($LASTEXITCODE -ne 0){throw 'Unable to remove owned LinSuMi service'}
    }
  }
  $wsh=New-Object -ComObject WScript.Shell
  foreach($name in @('LinSuMi.lnk','LinSuMi V4.lnk')){
    $startup=Join-Path ([Environment]::GetFolderPath('Startup')) $name
    if(Test-Path -LiteralPath $startup){
      $link=$wsh.CreateShortcut($startup)
      if($link.Arguments.Contains((Join-Path $Root 'extensions\hybrid\start-user-agent.vbs'))){Remove-Item -LiteralPath $startup -Force}
    }
  }
  foreach($name in @('LinSuMi Monitor Control.lnk','LinSuMi V4 Monitor Control.lnk')){
    $control=Join-Path ([Environment]::GetFolderPath('Programs')) $name
    if(Test-Path -LiteralPath $control){
      $link=$wsh.CreateShortcut($control)
      if($link.TargetPath -ieq (Join-Path $Root 'Monitor-Control.cmd')){Remove-Item -LiteralPath $control -Force}
    }
  }
}
Write-Host '[OK] LinSuMi disabled. Original V2 and user data preserved.'
