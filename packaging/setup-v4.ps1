param([string]$MonitorUrl,[string]$ProvisionUrl,[ValidateSet('stable','staging')][string]$UpdateChannel='stable',[switch]$SkipBaseSetup,[switch]$Mock)
$ErrorActionPreference='Stop'
$Root=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..')).TrimEnd('\')
if($Root -ieq 'D:\mcp'){throw 'Production D:\mcp is protected'}
if(-not $MonitorUrl){$MonitorUrl=Read-Host 'Monitor HTTPS URL for this independent V4 installation'}
if($MonitorUrl -notmatch '^https://[^/]+/?$'){throw 'A dedicated HTTPS Monitor URL is required'}
if(-not $SkipBaseSetup){
  if(-not $ProvisionUrl){$ProvisionUrl=Read-Host 'Dedicated staging provisioner HTTPS URL'}
  if($ProvisionUrl -notmatch '^https://[^/]+/?$' -or $ProvisionUrl -eq 'https://mcp-device-provisioner.duongvu291088.workers.dev'){throw 'A dedicated staging provisioner URL is required; production provisioning is forbidden'}
}
$configPath=Join-Path $Root 'cloud-monitor\client\monitor-config.json'
$oldMonitor=Get-Content -LiteralPath $configPath -Raw
$provisionPath=Join-Path $Root 'extensions\provision\public-config.json'
$oldProvision=Get-Content -LiteralPath $provisionPath -Raw
$agentDir=Join-Path $Root 'runtime\v4-agent'
$configFile=Join-Path $agentDir 'config.json'
$previous=$null
if(Test-Path -LiteralPath $configFile){$previous=Get-Content -LiteralPath $configFile -Raw}
try {
  [IO.File]::WriteAllText($configPath,(@{url=$MonitorUrl}|ConvertTo-Json -Compress),[Text.UTF8Encoding]::new($false))
  if(-not $SkipBaseSetup){
    [IO.File]::WriteAllText($provisionPath,(@{provisioningUrl=$ProvisionUrl}|ConvertTo-Json -Compress),[Text.UTF8Encoding]::new($false))
    $env:MCP_V2_SERVICE_NAME='MCPAllInOneV4Core'
    $env:MCP_SETUP_SKIP_CLIENTS='1'
    $env:MCP_V2_STARTUP_NAME='LinSuMi V4.lnk'
    $env:MCP_V2_MONITOR_LINK_NAME='LinSuMi V4 Monitor Control.lnk'
    & (Join-Path $Root 'extensions\setup-v2.ps1')
    if($LASTEXITCODE -ne 0){throw 'Base setup failed'}
  }
  $node=Join-Path $Root 'runtime\node\node.exe'
  if(-not(Test-Path -LiteralPath $node)){$node=(Get-Command node.exe -ErrorAction Stop).Source}
  $sdk=Join-Path $Root 'extensions\ai-runner-v4\node_modules\@openai\codex-sdk\package.json'
  $cli=Join-Path $Root 'extensions\ai-runner-v4\node_modules\@openai\codex-win32-x64\vendor\x86_64-pc-windows-msvc\bin\codex.exe'
  if(-not(Test-Path -LiteralPath $sdk) -or -not(Test-Path -LiteralPath $cli)){throw 'Bundled Codex SDK/CLI runtime missing'}
  if((Get-Content -LiteralPath $sdk -Raw|ConvertFrom-Json).version -ne '0.164.0'){throw 'Codex SDK version mismatch'}
  $skillManifest=Join-Path $Root 'extensions\ai-runner-v4\skill-packs\manifest.json'
  if(-not(Test-Path -LiteralPath $skillManifest)){throw 'Master skill manifest missing from install tree'}
  & $node (Join-Path $Root 'extensions\ai-runner-v4\runtime\skill-manifest.mjs') validate
  if($LASTEXITCODE -ne 0){throw 'Master skill manifest validation failed'}
  & $cli --version
  if($LASTEXITCODE -ne 0){throw 'Codex CLI binary failed health check'}
  $env:LINSUMI_MCP_ROOT=$Root
  $env:LINSUMI_ALLOW_RUNTIME_INSTALL='1'
  $env:LINSUMI_CODEX_HOME=Join-Path $Root 'runtime\codex-home'
  $env:LINSUMI_CODEX_WORKSPACE=Join-Path $Root 'runtime\codex-workspace'
  $env:LINSUMI_V4_LIBRARY_DIR=Join-Path $Root 'runtime\library-runtime'
  $versionFile=Join-Path $Root 'runtime\linsumi-version.json'
  if(-not(Test-Path -LiteralPath $versionFile)){
    [IO.File]::WriteAllText($versionFile,(@{version='4.0.0';releaseId=$null;channel=$UpdateChannel}|ConvertTo-Json -Compress),[Text.UTF8Encoding]::new($false))
  }
  $provisionArgs=@((Join-Path $Root 'extensions\ai-runner-v4\runtime\provision-all.mjs'),$Root)
  if($SkipBaseSetup -and $Mock){$provisionArgs+='--offline'}
  & $node @provisionArgs
  if($LASTEXITCODE -ne 0){throw 'Skill/library provisioning failed'}
  $doctor=& $node (Join-Path $Root 'extensions\ai-runner-v4\runtime\capability-doctor.mjs') --check --json | ConvertFrom-Json
  if($SkipBaseSetup -and $Mock){
    $unexpected=@($doctor.requiredUnknown|Where-Object {$_ -notin @('mcp.gateway','mcp.file_terminal')})
    if($doctor.requiredMissing.Count -or $doctor.requiredDegraded.Count -or $doctor.skillsInvalid.Count -or $unexpected.Count){throw 'Offline package capability checks failed'}
    Write-Host '[OFFLINE] Local libraries and skills verified; live MCP health is NOT_TESTED.'
  }elseif($LASTEXITCODE -ne 0 -or -not $doctor.ok){throw 'Capability doctor failed required checks after provisioning'}
  if(-not $SkipBaseSetup){
    if(-not(Test-Path -LiteralPath (Join-Path $Root 'extensions\secrets\device.json'))){throw 'PC device enrollment missing'}
    & (Join-Path $Root 'extensions\hybrid\install-user-startup.ps1') -Root $Root
  }
  New-Item -ItemType Directory -Force -Path $agentDir|Out-Null
  if($previous){[IO.File]::WriteAllText((Join-Path $agentDir 'config.previous.json'),$previous,[Text.UTF8Encoding]::new($false))}
  $next=@{version=1;enabled=$true;monitorUrl=$MonitorUrl;updateChannel=$UpdateChannel;mock=[bool]$Mock}|ConvertTo-Json -Compress
  $tmp=Join-Path $agentDir ('config.'+[Guid]::NewGuid().ToString('N')+'.tmp')
  [IO.File]::WriteAllText($tmp,$next,[Text.UTF8Encoding]::new($false))
  Move-Item -LiteralPath $tmp -Destination $configFile -Force
  if(-not $SkipBaseSetup){Start-Process -FilePath $node -ArgumentList ('"'+(Join-Path $Root 'extensions\hybrid\v4-pc-agent.mjs')+'"') -WorkingDirectory $Root -WindowStyle Hidden}
  Write-Host '[READY] V4 installed in independent folder; starts at user login.'
} catch {
  [IO.File]::WriteAllText($configPath,$oldMonitor,[Text.UTF8Encoding]::new($false))
  [IO.File]::WriteAllText($provisionPath,$oldProvision,[Text.UTF8Encoding]::new($false))
  if($previous){[IO.File]::WriteAllText($configFile,$previous,[Text.UTF8Encoding]::new($false))}
  throw
}
finally{
  Remove-Item Env:\MCP_V2_SERVICE_NAME -ErrorAction SilentlyContinue
  Remove-Item Env:\MCP_SETUP_SKIP_CLIENTS -ErrorAction SilentlyContinue
  Remove-Item Env:\MCP_V2_STARTUP_NAME -ErrorAction SilentlyContinue
  Remove-Item Env:\MCP_V2_MONITOR_LINK_NAME -ErrorAction SilentlyContinue
}
