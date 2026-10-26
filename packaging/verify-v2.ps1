param(
  [string]$Package = (Join-Path $PSScriptRoot 'dist\MCP-All-in-One-V2-Portable.zip')
)
$ErrorActionPreference='Stop'
$manifestPath=Join-Path $PSScriptRoot 'stage-manifest.json'
$manifest=Get-Content -LiteralPath $manifestPath -Raw|ConvertFrom-Json
if(-not (Test-Path -LiteralPath $Package)){throw 'ZIP is missing'}
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive=[System.IO.Compression.ZipFile]::OpenRead($Package)
try {
  $entries=@($archive.Entries|Where-Object {!$_.FullName.EndsWith('/')})
  Write-Output "ZIP_FILE_COUNT=$($entries.Count) MANIFEST_FILE_COUNT=$($manifest.fileCount)"
  if($entries.Count -ne [int]$manifest.fileCount){throw 'ZIP file count mismatch'}
  $specs=@{}
  foreach($item in $manifest.files){$specs[$item.file]=$item}
  $required=@(
    'setup.cmd','setup-v2.cmd','README-V2.md','RELEASE-NOTES-LINSUMI-V2.md',
    'extensions/setup-v2.ps1','extensions/hybrid/gui-agent.mjs','extensions/hybrid/user-startup.mjs','extensions/hybrid/install-user-startup.ps1',
    'installer/bootstrap-windows.ps1','installer/setup.mjs',
    'mcp-gateway/server.mjs','mcp-aggregator/server.mjs','mcp-aggregator/browser.mjs',
    'mcp-aggregator/cdp-consent-flow.mjs','mcp-aggregator/cdp-consent-approval.mjs',
    'desktop-mcp/provider.py','desktop-mcp/dev_snapshot_identity.py',
    'desktop-mcp/cdp_native_consent.py','desktop-mcp/cdp_automation_infobar.py',
    'extensions/provision/activate.mjs','extensions/provision/public-config.json',
    'Monitor-Control.cmd','extensions/monitor-control.ps1',
    'cloud-monitor/client/activity-tracker.mjs','cloud-monitor/client/activity-reporter.mjs',
    'cloud-monitor/client/activity-consent.mjs','cloud-monitor/client/request-claim.mjs',
    'cloud-monitor/src/activity-protocol.mjs','cloud-monitor/src/claim-protocol.mjs',
    'cloud-monitor/client/setup-monitor.mjs','cloud-monitor/client/protected-state.mjs',
    'cloud-monitor/client/protected-state.ps1','cloud-monitor/client/monitor-config.json',
    'cloud-monitor/client/screen-agent.mjs','cloud-monitor/client/screen-capture.ps1',
    'cloud-monitor/client/screen-indicator.ps1','cloud-monitor/public/action-context.mjs'
  )
  $names=@{}
  $shaObj=[System.Security.Cryptography.SHA256]::Create()
  try {
    foreach($entry in $entries){
      $name=$entry.FullName.Replace([char]92,[char]47)
      $names[$name]=$true
      if($name -match '(^|/)(node_modules|runtime|logs|secrets|browser-profile|\.uv-tools|\.wrangler|\.git|__pycache__|test|tests|__tests__|coverage|\.pytest_cache)(/|$)' -or
         $name -match '(^|/)(test_|diag_)' -or
         $name -match '(\.test\.mjs|\.pyc|\.log|\.key|\.pem|\.pfx|\.token|\.exe|\.zip)$' -or
         $name -match '(^|/)(settings\.json|device\.json|databases\.json|gateway-token|gateway-port\.json)$'){
         throw "Sensitive/development file included: $name"
      }
      if(-not $specs.ContainsKey($name)){throw "Unexpected ZIP entry: $name"}
      $spec=$specs[$name]
      if([int64]$entry.Length -ne [int64]$spec.bytes){throw "ZIP size mismatch: $name"}
      $stream=$entry.Open()
      try{$digest=[BitConverter]::ToString($shaObj.ComputeHash($stream)).Replace('-','').ToLowerInvariant()}
      finally{$stream.Dispose()}
      if($digest -ne [string]$spec.sha256){throw "ZIP SHA-256 mismatch: $name"}
    }
  }finally{$shaObj.Dispose()}
  foreach($must in $required){if(-not $names.ContainsKey($must)){throw "Missing V2 component: $must"}}
  Write-Output "ZIP_REQUIRED_COMPONENTS=$($required.Count) PASS"
  Write-Output 'ZIP_FORBIDDEN_PATH_CHECK=PASS'
  Write-Output 'ZIP_EVERY_FILE_SHA256=PASS'
}finally{$archive.Dispose()}
$archiveFile=Get-Item -LiteralPath $Package
$zipDigest=(Get-FileHash -LiteralPath $Package -Algorithm SHA256).Hash.ToLowerInvariant()
$checksum=Get-Content -LiteralPath ($Package+'.sha256') -Raw
if(($checksum.Trim() -split '\s+')[0] -ne $zipDigest){throw 'ZIP sidecar checksum mismatch'}
Write-Output 'ZIP_SIDECAR_SHA256=PASS'
Write-Output ('ZIP_PATH='+$archiveFile.FullName)
Write-Output ('ZIP_SIZE_BYTES='+$archiveFile.Length)
Write-Output ('ZIP_SHA256='+$zipDigest)
Write-Output 'ZIP_VERIFICATION=PASS'
