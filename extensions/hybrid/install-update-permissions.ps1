param([Parameter(Mandatory=$true)][string]$Root)
$ErrorActionPreference='Stop'
$Root=[IO.Path]::GetFullPath($Root).TrimEnd('\')
if($Root -ieq 'D:\mcp'){throw 'PROTECTED_PRODUCTION_ROOT'}
$programFiles=@($env:ProgramFiles,${env:ProgramFiles(x86)},$env:ProgramW6432,'C:\Program Files','C:\Program Files (x86)') | Where-Object {$_}
$protected=$false
foreach($base in $programFiles){
  $base=[IO.Path]::GetFullPath($base).TrimEnd('\')
  if($Root.StartsWith(($base+'\'),[StringComparison]::OrdinalIgnoreCase)){$protected=$true;break}
}
if(-not $protected){Write-Host '[UPDATER] Non-protected install; retaining current per-user update path';exit 0}
$principal=[Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent())
if(-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)){throw 'UPDATER_INSTALL_ADMIN_REQUIRED'}
if(-not (Test-Path -LiteralPath (Join-Path $Root 'extensions\hybrid\service-host.mjs'))){throw 'UPDATER_INSTALL_ROOT_INVALID'}
$service=Get-CimInstance Win32_Service -Filter "Name='LinSuMiCore'"
if(-not $service -or $service.StartName -ine 'NT AUTHORITY\LocalService'){throw 'UPDATER_CORE_SERVICE_REQUIRED'}
$serviceExe=Join-Path $Root 'runtime\hybrid\LinSuMiCore.exe'
if($service.PathName.Trim('"') -ine $serviceExe){throw 'UPDATER_SERVICE_OWNERSHIP_MISMATCH'}
$identity=[Security.Principal.WindowsIdentity]::GetCurrent()
$sid=$identity.User.Value
$normalized=$Root.ToLowerInvariant()
$hash=[Security.Cryptography.SHA256]::Create()
try{$id=([BitConverter]::ToString($hash.ComputeHash([Text.Encoding]::UTF8.GetBytes($normalized))).Replace('-','').ToLowerInvariant()).Substring(0,16)}
finally{$hash.Dispose()}
$programData=[Environment]::GetFolderPath('CommonApplicationData')
foreach($name in @('MaintenanceLocks','Updater')){
  $dir=Join-Path $programData ('LinSuMi\'+$name+'\'+$id)
  New-Item -ItemType Directory -Path $dir -Force | Out-Null
  # Reclaim ownership of existing items (repairs state files left with an empty DACL by older installers).
  $items=@(Get-Item -LiteralPath $dir -Force)+@(Get-ChildItem -LiteralPath $dir -Recurse -Force)
  foreach($item in $items){
    & takeown.exe /F $item.FullName /A | Out-Null
    if($LASTEXITCODE -ne 0){throw ('UPDATER_STATE_TAKEOWN_FAILED_'+$name)}
  }
  $grants=@('*S-1-5-18:(OI)(CI)F','*S-1-5-32-544:(OI)(CI)F','*S-1-5-19:(OI)(CI)M',('*'+$sid+':(OI)(CI)M'))
  # Apply explicit container inheritance on the directory only (never combine /inheritance:r + (OI)(CI) + /T).
  & icacls.exe $dir /inheritance:r /grant:r @grants /Q | Out-Null
  if($LASTEXITCODE -ne 0){throw ('UPDATER_STATE_ACL_FAILED_'+$name)}
  if(@(Get-ChildItem -LiteralPath $dir -Force).Count){
    & icacls.exe (Join-Path $dir '*') /reset /T /Q | Out-Null
    if($LASTEXITCODE -ne 0){throw ('UPDATER_STATE_ACL_RESET_FAILED_'+$name)}
  }
}
# The preinstalled low-privilege LocalService Core can replace ONLY this
# installation's signed files. The interactive user cannot write program code.
& icacls.exe $Root /grant '*S-1-5-19:(OI)(CI)M' /T /Q | Out-Null
if($LASTEXITCODE -ne 0){throw 'UPDATER_CORE_ACL_FAILED'}
# Existing GUI/skills workspaces are user-owned runtime data, not program code.
foreach($relative in @('runtime\gui-agent','runtime\codex-home','runtime\codex-workspace','runtime\library-runtime')){
  $dir=Join-Path $Root $relative
  New-Item -ItemType Directory -Path $dir -Force | Out-Null
  & icacls.exe $dir /grant ('*'+$sid+':(OI)(CI)M') /T /Q | Out-Null
  if($LASTEXITCODE -ne 0){throw ('UPDATER_USER_RUNTIME_ACL_FAILED_'+$relative)}
}
Write-Host '[UPDATER] LocalService signed updates enabled; no user elevation needed for future releases.'
