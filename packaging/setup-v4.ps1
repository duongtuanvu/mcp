param([string]$MonitorUrl,[string]$ProvisionUrl,[ValidateSet('stable','staging')][string]$UpdateChannel='stable',[switch]$SkipBaseSetup,[switch]$Mock,[switch]$Relocated)
$ErrorActionPreference='Stop'
$Root=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..')).TrimEnd('\')
if($Root -ieq 'D:\mcp'){throw 'Production D:\mcp is protected'}
# The package may be extracted to Downloads or %TEMP%. LocalService cannot traverse
# a private Windows profile, even if it is granted Modify on the install root.
# Resolve the final service-accessible install location before creating any device
# identity, Cloudflare tunnel, DNS record or Windows service.
if(-not $MonitorUrl){
  $MonitorUrl=(Get-Content -LiteralPath (Join-Path $Root 'cloud-monitor\client\monitor-config.json') -Raw | ConvertFrom-Json).url
}
if($MonitorUrl -notmatch '^https://[a-zA-Z0-9.-]+/?$'){throw 'A valid HTTPS Monitor URL is required'}
if(-not $SkipBaseSetup){
  if(-not $ProvisionUrl){
    $ProvisionUrl=(Get-Content -LiteralPath (Join-Path $Root 'extensions\provision\public-config.json') -Raw | ConvertFrom-Json).provisioningUrl
  }
  if($ProvisionUrl -notmatch '^https://[a-zA-Z0-9.-]+/?$'){throw 'A valid HTTPS Provisioner URL is required'}
  $profile=if($env:USERPROFILE){[IO.Path]::GetFullPath($env:USERPROFILE).TrimEnd('\')}else{''}
  $inPrivateProfile=$profile -and $Root.StartsWith(($profile+'\'),[StringComparison]::OrdinalIgnoreCase)
  if($inPrivateProfile){
    $data=[Environment]::GetFolderPath('CommonApplicationData')
    if(-not $data){throw 'PROGRAMDATA_UNAVAILABLE'}
    $destination=[IO.Path]::GetFullPath((Join-Path $data 'LinSuMi\App')).TrimEnd('\')
    if($destination -ieq $Root -or $destination -ieq 'D:\mcp'){throw 'UNSAFE_INSTALL_DESTINATION'}
    # Only the independent V4 service may be reused. A foreign service is never adopted.
    foreach($entry in @(@{name='LinSuMiCore';exe='LinSuMiCore.exe'},@{name='MCPAllInOneV4Core';exe='MCPV2Core.exe'})){
      $service=Get-Service -Name $entry.name -ErrorAction SilentlyContinue
      if($service){
        $image=(Get-ItemProperty -LiteralPath ('HKLM:\SYSTEM\CurrentControlSet\Services\'+$entry.name)).ImagePath
        $expected=Join-Path $destination ('runtime\hybrid\'+$entry.exe)
        if($image.Trim('"') -ine $expected){throw 'LINSUMI_SERVICE_OWNERSHIP_MISMATCH'}
      }
    }
    $principal=[Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent())
    if(-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)){
      if($Relocated){throw 'V4_RELOCATION_ELEVATION_FAILED'}
      Write-Host '[UAC] Moving LinSuMi out of the private user profile before provisioning.'
      $elevate=@('-NoProfile','-ExecutionPolicy','Bypass','-File',('"'+$PSCommandPath+'"'),
        '-MonitorUrl',('"'+$MonitorUrl+'"'),'-ProvisionUrl',('"'+$ProvisionUrl+'"'),
        '-UpdateChannel',$UpdateChannel,'-Relocated')
      if($Mock){$elevate+='-Mock'}
      $child=Start-Process powershell.exe -Verb RunAs -ArgumentList ($elevate -join ' ') -Wait -PassThru
      if($child.ExitCode -ne 0){throw ('V4_RELOCATION_FAILED_'+$child.ExitCode)}
      exit 0
    }
    $marker=Join-Path $destination 'runtime\install-origin-v4.json'
    if(Test-Path -LiteralPath $destination){
      if(-not(Test-Path -LiteralPath $marker)){throw 'V4_INSTALL_DESTINATION_OCCUPIED'}
      $saved=Get-Content -LiteralPath $marker -Raw|ConvertFrom-Json
      if($saved.sourceRoot -ine $Root){throw 'V4_INSTALL_DESTINATION_OWNED_BY_ANOTHER_SOURCE'}
      Write-Host '[INSTALL] Resuming the same relocated V4 installation.'
    }else{
      $parent=Split-Path -Parent $destination
      New-Item -ItemType Directory -Force -Path $parent|Out-Null
      $staged=Join-Path $parent ('.v4-install-'+[Guid]::NewGuid().ToString('N'))
      try{
        & robocopy.exe $Root $staged /E /COPY:DAT /DCOPY:DAT /XJ /R:1 /W:1 /NP /NFL /NDL /NJH /NJS | Out-Null
        if($LASTEXITCODE -ge 8){throw ('V4_RELOCATION_COPY_FAILED_'+$LASTEXITCODE)}
        New-Item -ItemType Directory -Force -Path (Join-Path $staged 'runtime')|Out-Null
        $origin=@{sourceRoot=$Root;version=1}|ConvertTo-Json -Compress
        [IO.File]::WriteAllText((Join-Path $staged 'runtime\install-origin-v4.json'),$origin,[Text.UTF8Encoding]::new($false))
        if(Test-Path -LiteralPath $destination){throw 'V4_INSTALL_DESTINATION_RACE'}
        Move-Item -LiteralPath $staged -Destination $destination -ErrorAction Stop
      }finally{
        if(Test-Path -LiteralPath $staged){Remove-Item -LiteralPath $staged -Recurse -Force -ErrorAction SilentlyContinue}
      }
      Write-Host ('[INSTALL] LinSuMi moved to '+$destination)
    }
    # Allow the installing Windows user to write runtime data; the Core installer
    # grants LocalService rights ONLY within this dedicated application root.
    $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    & icacls.exe $destination /grant ('*'+$sid+':(OI)(CI)M') /T /Q | Out-Null
    if($LASTEXITCODE -ne 0){throw 'V4_INSTALL_USER_ACL_FAILED'}
    $next=@('-NoProfile','-ExecutionPolicy','Bypass','-File',(Join-Path $destination 'packaging\setup-v4.ps1'),
      '-MonitorUrl',$MonitorUrl,'-ProvisionUrl',$ProvisionUrl,'-UpdateChannel',$UpdateChannel)
    if($Mock){$next+='-Mock'}
    & powershell.exe @next
    if($LASTEXITCODE -ne 0){throw ('V4_RELOCATED_SETUP_FAILED_'+$LASTEXITCODE)}
    exit 0
  }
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
    $env:MCP_V2_SERVICE_NAME='LinSuMiCore'
    $env:MCP_SETUP_SKIP_CLIENTS='1'
    $env:MCP_V2_STARTUP_NAME='LinSuMi.lnk'
    $env:MCP_V2_MONITOR_LINK_NAME='LinSuMi Monitor Control.lnk'
    & (Join-Path $Root 'extensions\setup\install-common.ps1')
    if($LASTEXITCODE -ne 0){throw 'Base setup failed'}
  }
  # Provision only during the initially elevated installer run.
  # No further UAC is necessary for the scoped LocalService updater.
  & (Join-Path $Root 'extensions\hybrid\install-update-permissions.ps1') -Root $Root
  if($LASTEXITCODE -ne 0){throw 'Auto-update permission setup failed'}
  $node=Join-Path $Root 'runtime\node\node.exe'
  if(-not(Test-Path -LiteralPath $node)){$node=(Get-Command node.exe -ErrorAction Stop).Source}
  $sdk=Join-Path $Root 'extensions\ai-runner-v4\node_modules\@openai\codex-sdk\package.json'
  $cli=Join-Path $Root 'extensions\ai-runner-v4\node_modules\@openai\codex-win32-x64\vendor\x86_64-pc-windows-msvc\bin\codex.exe'
  if(-not(Test-Path -LiteralPath $sdk) -or -not(Test-Path -LiteralPath $cli)){throw 'Bundled Codex SDK/CLI runtime missing'}
  if((Get-Content -LiteralPath $sdk -Raw|ConvertFrom-Json).version -ne '0.164.0'){throw 'Codex SDK version mismatch'}
  # Validate both SDKs and native Windows binaries without login or model calls.
  & $node (Join-Path $Root 'packaging\validate-ai-runtimes.mjs') $Root
  if($LASTEXITCODE -ne 0){throw 'Bundled AI runtime validation failed'}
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
    $unexpected=@($doctor.requiredUnknown|Where-Object {$_ -notin @('mcp.gateway','mcp.gateway_control')})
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
  if(-not $SkipBaseSetup){
    # An existing healthy Gateway is NOT proof that service-host loaded the
    # newly installed files. Restart after config is committed so its 15-minute
    # signed updater is active on both fresh installs and manual upgrades.
    # A running AI job owns this cross-process lock; fail safely rather than
    # interrupt its execution.
    $canonical=[IO.Path]::GetFullPath($Root).TrimEnd('\').ToLowerInvariant()
    $hasher=[Security.Cryptography.SHA256]::Create()
    try {
      $hash=[BitConverter]::ToString($hasher.ComputeHash([Text.Encoding]::UTF8.GetBytes($canonical))).Replace('-','').ToLowerInvariant()
    }finally{$hasher.Dispose()}
    $lockPath=Join-Path ([Environment]::GetFolderPath('CommonApplicationData')) ('LinSuMi\MaintenanceLocks\'+$hash.Substring(0,16)+'\maintenance.lock')
    if(Test-Path -LiteralPath $lockPath){throw 'LINSUMI_ACTIVE_JOB_BLOCKS_CORE_RESTART'}
    $core=Get-Service -Name 'LinSuMiCore' -ErrorAction Stop
    if($core.Status -eq 'Running'){
      Restart-Service -Name 'LinSuMiCore' -Force -ErrorAction Stop
    }else{
      Start-Service -Name 'LinSuMiCore' -ErrorAction Stop
    }
    (Get-Service -Name 'LinSuMiCore' -ErrorAction Stop).WaitForStatus('Running',[TimeSpan]::FromSeconds(60))
    Write-Host '[SERVICE] LinSuMiCore restarted with the installed code and OTA settings.'
    $agentCheckSince=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    Start-Process -FilePath $node -ArgumentList ('"'+(Join-Path $Root 'extensions\hybrid\v4-pc-agent.mjs')+'"') -WorkingDirectory $Root -WindowStyle Hidden
    & $node (Join-Path $Root 'packaging\verify-pc-agent.mjs') --root $Root --since-ms ([string]$agentCheckSince) --timeout-ms 45000
    $agentCheckExit=$LASTEXITCODE
    if($agentCheckExit -eq 0){
      Write-Host '[READY] PC Agent healthy and WebSocket connected.'
    }elseif($agentCheckExit -eq 2){
      Write-Warning '[WAITING_FOR_CONNECTION] PC Agent running; cloud WebSocket not yet connected. Agent will retry automatically.'
    }else{
      throw 'LINSUMI_AGENT_NOT_READY_AFTER_SETUP'
    }
  }
  Write-Host '[INSTALL] LinSuMi installed; Agent is also configured to start at user login.'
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
