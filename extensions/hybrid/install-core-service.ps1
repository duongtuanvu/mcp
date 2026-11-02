param([string]$Root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path)
$ErrorActionPreference='Stop'
if ([IO.Path]::GetFullPath($Root).TrimEnd('\') -ieq 'D:\mcp') { throw 'Production MCP is protected' }
if ([IO.Path]::GetFullPath($Root).TrimEnd('\') -ieq 'D:\mcp-all-in-one-v2') {
  Write-Host '[SAFE] PC1 development clone: skip service installation. Test Hybrid on a spare V2 port.'
  exit 0
}
if (-not (Test-Path (Join-Path $Root 'mcp-gateway\gateway-port.json'))) {
  throw 'Select the V2 Gateway port before installing the service'
}
$isLinSuMi=$env:MCP_V2_SERVICE_NAME -in @('LinSuMiCore','MCPAllInOneV4Core')
$serviceName=if($isLinSuMi){'LinSuMiCore'}else{'MCPAllInOneV2Core'}
$binaryName=if($isLinSuMi){'LinSuMiCore'}else{'MCPV2Core'}
# Defense in depth: V4 must never create a service whose entry point is below
# an interactive user's private profile. Setup relocates such installs first.
if($isLinSuMi -and $env:USERPROFILE){
  $profileRoot=[IO.Path]::GetFullPath($env:USERPROFILE).TrimEnd('\')
  $serviceRoot=[IO.Path]::GetFullPath($Root).TrimEnd('\')
  if($serviceRoot.StartsWith(($profileRoot+'\'),[StringComparison]::OrdinalIgnoreCase)){
    throw 'V4_PRIVATE_SERVICE_PATH: Run packaging\setup-v4.ps1 to relocate before provisioning.'
  }
}
$serviceDir=Join-Path $Root 'runtime\hybrid'
$exe=Join-Path $serviceDir ($binaryName+'.exe')
$xml=Join-Path $serviceDir ($binaryName+'.xml')
$node=Join-Path $Root 'runtime\node\node.exe'
if (-not (Test-Path $node)) {
  $node=(Get-Command node.exe -ErrorAction Stop).Source
}
$hostScript=Join-Path $Root 'extensions\hybrid\service-host.mjs'
if (-not (Test-Path $hostScript)) {throw 'V2 Core service host missing'}
# A healthy service owned by this exact installation needs no privileged mutation.
# This read-only repair path must never adopt another folder or service identity.
$current=Get-Service -Name $serviceName -ErrorAction SilentlyContinue
if($current){
  $image=(Get-ItemProperty -LiteralPath ('HKLM:\SYSTEM\CurrentControlSet\Services\'+$serviceName)).ImagePath
  if($image -ine ('"'+$exe+'"') -and $image -ine $exe){throw 'Service name collision with a different installation; refusing to modify'}
  $account=(Get-CimInstance Win32_Service -Filter ("Name='"+$serviceName+"'")).StartName
  if($account -ine 'NT AUTHORITY\LocalService'){throw 'Service account mismatch; expected LocalService'}
  if($current.Status -eq 'Running'){
    try{
      $port=(Get-Content -LiteralPath (Join-Path $Root 'mcp-gateway\gateway-port.json') -Raw|ConvertFrom-Json).port
      if($port -is [int] -and $port -ge 1024 -and $port -le 65535){
        $health=Invoke-RestMethod -Uri ('http://127.0.0.1:'+$port+'/health') -TimeoutSec 3
        if($health.ready -eq $true){Write-Host '[SERVICE] Healthy V2 Core already belongs to this installation; no administrator action needed';exit 0}
      }
    }catch{}
  }
}
$identity=[Security.Principal.WindowsIdentity]::GetCurrent()
$principal=[Security.Principal.WindowsPrincipal]::new($identity)
$admin=$principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) {
  Write-Host '[UAC] Windows Administrator approval required for a new V2 service'
  $arguments='-NoProfile -ExecutionPolicy Bypass -File "'+$PSCommandPath+'" -Root "'+$Root+'"'
  $elevated=Start-Process powershell.exe -Verb RunAs -ArgumentList $arguments -Wait -PassThru
  if ($elevated.ExitCode -ne 0) {throw 'V2 service installation failed or elevation declined'}
  exit 0
}
# Legacy upgrades may have an old service. Retire it only if it belongs
# to this exact installation; never touch another service installation.
if($isLinSuMi){
  $legacy=Get-Service -Name 'MCPAllInOneV4Core' -ErrorAction SilentlyContinue
  if($legacy){
    $oldExe=Join-Path $serviceDir 'MCPV2Core.exe'
    $oldImage=(Get-ItemProperty -LiteralPath 'HKLM:\SYSTEM\CurrentControlSet\Services\MCPAllInOneV4Core').ImagePath
    if($oldImage -ine ('"'+$oldExe+'"') -and $oldImage -ine $oldExe){throw 'LEGACY_SERVICE_OWNERSHIP_MISMATCH'}
    if($legacy.Status -ne 'Stopped'){Stop-Service -Name 'MCPAllInOneV4Core' -ErrorAction Stop}
    & sc.exe delete 'MCPAllInOneV4Core' | Out-Null
    if($LASTEXITCODE -ne 0){throw 'LEGACY_SERVICE_MIGRATION_FAILED'}
    Write-Host '[MIGRATE] Owned legacy service removed.'
  }
}
New-Item -ItemType Directory -Force -Path $serviceDir | Out-Null
# Service runs as low-privilege LocalService, NOT LocalSystem/Administrator.
# Grant only this service identity access to this V2 installation's runtime and secrets.
$ls='*S-1-5-19'
& icacls.exe $Root /grant ($ls+':(OI)(CI)M') | Out-Null
if($LASTEXITCODE -ne 0){throw 'Unable to grant LocalService access to V2 directory'}
foreach($relative in @('mcp-gateway\secrets','https-tunnel\secrets','extensions\secrets')){
  $dir=Join-Path $Root $relative
  if(Test-Path -LiteralPath $dir){
    & icacls.exe $dir /grant ($ls+':(OI)(CI)M') | Out-Null
    if($LASTEXITCODE -ne 0){throw ('Unable to grant LocalService access to '+$relative)}
    foreach($file in @(Get-ChildItem -LiteralPath $dir -File -ErrorAction SilentlyContinue)){
      & icacls.exe $file.FullName /grant ($ls+':M') | Out-Null
      if($LASTEXITCODE -ne 0){throw ('Unable to grant LocalService access to '+$file.Name)}
    }
  }
}
$existing=Get-Service -Name $serviceName -ErrorAction SilentlyContinue
if ($existing) {
  $pathFromService=(Get-ItemProperty -Path ('HKLM:\SYSTEM\CurrentControlSet\Services\'+$serviceName)).ImagePath
  if (-not ($pathFromService -like ('*'+$exe+'*'))) {
    throw 'Service name collision with a different installation; refusing to modify'
  }
  Write-Host '[SERVICE] Existing V2 service belongs to this folder; preserving configuration'
} else {
  # Official stable WinSW v2.12.0, pinned to a verified SHA256 from the release asset.
  # The upstream release metadata does not publish a digest; DO NOT use latest/unpinned.
  $url='https://github.com/winsw/winsw/releases/download/v2.12.0/WinSW.NET461.exe'
  $expected='b5066b7bbdfba1293e5d15cda3caaea88fbeab35bd5b38c41c913d492aadfc4f'
  $tmp=$exe+'.download'
  try {
    Invoke-WebRequest -Uri $url -OutFile $tmp -Headers @{'User-Agent'='MCP-All-in-One-V2'} -UseBasicParsing -TimeoutSec 60
    $actual=(Get-FileHash -Algorithm SHA256 -LiteralPath $tmp).Hash.ToLowerInvariant()
    if ($actual -ne $expected) {throw 'Pinned WinSW v2.12.0 SHA256 mismatch'}
    Move-Item -LiteralPath $tmp -Destination $exe
  } finally {Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue}
  $escNode=[Security.SecurityElement]::Escape($node)
  $escHost=[Security.SecurityElement]::Escape($hostScript)
  $escRoot=[Security.SecurityElement]::Escape($Root)
  $escLog=[Security.SecurityElement]::Escape((Join-Path $Root 'logs'))
  $config=@"
<service>
  <id>$serviceName</id>
  <name>$(if($isLinSuMi){'LinSuMi Core'}else{$serviceName})</name>
  <serviceaccount><domain>NT AUTHORITY</domain><user>LocalService</user></serviceaccount>
  <description>$(if($isLinSuMi){'LinSuMi Gateway and Cloudflare connection'}else{'V2 Core tools and Cloudflare tunnel at Windows boot; no interactive desktop access'})</description>
  <executable>$escNode</executable>
  <arguments>"$escHost"</arguments>
  <workingdirectory>$escRoot</workingdirectory>
  <env name="MCP_V2_HYBRID_CORE" value="1"/>
  <startmode>Automatic</startmode>
  <onfailure action="restart" delay="10 sec"/>
  <logpath>$escLog</logpath>
  <log mode="roll"/>
</service>
"@
  [IO.File]::WriteAllText($xml,$config,[Text.UTF8Encoding]::new($false))
  & $exe install
  if($LASTEXITCODE -ne 0){throw 'Unable to register V2 Core Windows Service'}
}
$service=Get-Service -Name $serviceName -ErrorAction Stop
$actualAccount=(Get-CimInstance Win32_Service -Filter ("Name='"+$serviceName+"'")).StartName
if($actualAccount -ine 'NT AUTHORITY\LocalService'){
  throw ('Service account mismatch: '+$actualAccount+'. Refusing elevated V2 execution; expected NT AUTHORITY\LocalService.')
}
if ($service.Status -ne 'Running') {
  Start-Service -Name $serviceName -ErrorAction Stop
}
Write-Host ('[SERVICE] '+$serviceName+' installed and running (automatic boot)')
Write-Host '[NOTE] Desktop Agent starts separately after interactive user logon'

