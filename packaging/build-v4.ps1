param([switch]$BuildExe)
$ErrorActionPreference='Stop'
$Root=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..')).TrimEnd('\')
if($Root -ieq 'D:\mcp'){throw 'Production D:\mcp is protected'}
$node=(Get-Command node.exe -ErrorAction Stop).Source
# Install at build time only; the EXE carries the complete Windows SDK closure.
$npm=(Get-Command npm.cmd -ErrorAction Stop).Source
& $npm ci --prefix (Join-Path $Root 'extensions\ai-runner-v4') --include=optional --omit=dev --ignore-scripts --no-audit --no-fund
if($LASTEXITCODE -ne 0){throw 'AI runtime dependency resolution failed'}
& $node (Join-Path $PSScriptRoot 'validate-ai-runtimes.mjs') $Root
if($LASTEXITCODE -ne 0){throw 'AI runtime binary/dependency validation failed'}
& $node (Join-Path $PSScriptRoot 'build-python-bundle.mjs')
if($LASTEXITCODE -ne 0){throw 'Python runtime bundle build failed'}
& $node (Join-Path $Root 'extensions\ai-runner-v4\runtime\skill-manifest.mjs') validate
if($LASTEXITCODE -ne 0){throw 'Master skill manifest validation failed'}
& $node (Join-Path $PSScriptRoot 'stage-v4.mjs')
if($LASTEXITCODE -ne 0){throw 'V4 stage failed'}
if($env:LINSUMI_RELEASE_VERSION){
  if($env:LINSUMI_RELEASE_VERSION -notmatch '^\\d+\\.\\d+\\.\\d+Join-Path $PSScriptRoot 'dist'
New-Item -ItemType Directory -Force -Path $dist|Out-Null
$zip=Join-Path $dist 'LinSuMi-Standalone-Windows-x64.zip'
if(Test-Path -LiteralPath $zip){Remove-Item -LiteralPath $zip -Force}
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::CreateFromDirectory((Join-Path $PSScriptRoot 'stage-v4'),$zip,[IO.Compression.CompressionLevel]::Optimal,$false)
$hash=(Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant()
[IO.File]::WriteAllText(($zip+'.sha256'),($hash+'  '+[IO.Path]::GetFileName($zip)+[Environment]::NewLine),[Text.UTF8Encoding]::new($false))
Write-Host ('[READY] '+$zip)
Write-Host ('SHA256 '+$hash)
if($BuildExe){
  $iscc=Get-Command ISCC.exe -ErrorAction SilentlyContinue
  if(-not $iscc){foreach($candidate in @('C:\Program Files (x86)\Inno Setup 6\ISCC.exe','C:\Program Files\Inno Setup 6\ISCC.exe')){if(Test-Path $candidate){$iscc=@{Source=$candidate};break}}}
  if(-not $iscc){throw 'Inno Setup compiler not installed; portable installer ZIP was built'}
  & $iscc.Source (Join-Path $PSScriptRoot 'MCP-Setup-V4.iss')
  if($LASTEXITCODE -ne 0){throw 'Inno Setup V4 build failed'}
}
){throw 'INVALID_RELEASE_VERSION'}
  $master=Get-Content -LiteralPath (Join-Path $PSScriptRoot 'stage-v4\\extensions\\ai-runner-v4\\skill-packs\\manifest.json') -Raw | ConvertFrom-Json
  $versionFile=Join-Path $PSScriptRoot 'stage-v4\\runtime\\linsumi-version.json'
  New-Item -ItemType Directory -Path (Split-Path -Parent $versionFile) -Force | Out-Null
  $version=@{version=$env:LINSUMI_RELEASE_VERSION;packVersion=$master.packVersion;releaseId=$null;channel='stable'} | ConvertTo-Json -Compress
  [IO.File]::WriteAllText($versionFile,$version,[Text.UTF8Encoding]::new($false))
}
$dist=Join-Path $PSScriptRoot 'dist'
New-Item -ItemType Directory -Force -Path $dist|Out-Null
$zip=Join-Path $dist 'LinSuMi-Standalone-Windows-x64.zip'
if(Test-Path -LiteralPath $zip){Remove-Item -LiteralPath $zip -Force}
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::CreateFromDirectory((Join-Path $PSScriptRoot 'stage-v4'),$zip,[IO.Compression.CompressionLevel]::Optimal,$false)
$hash=(Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant()
[IO.File]::WriteAllText(($zip+'.sha256'),($hash+'  '+[IO.Path]::GetFileName($zip)+[Environment]::NewLine),[Text.UTF8Encoding]::new($false))
Write-Host ('[READY] '+$zip)
Write-Host ('SHA256 '+$hash)
if($BuildExe){
  $iscc=Get-Command ISCC.exe -ErrorAction SilentlyContinue
  if(-not $iscc){foreach($candidate in @('C:\Program Files (x86)\Inno Setup 6\ISCC.exe','C:\Program Files\Inno Setup 6\ISCC.exe')){if(Test-Path $candidate){$iscc=@{Source=$candidate};break}}}
  if(-not $iscc){throw 'Inno Setup compiler not installed; portable installer ZIP was built'}
  & $iscc.Source (Join-Path $PSScriptRoot 'MCP-Setup-V4.iss')
  if($LASTEXITCODE -ne 0){throw 'Inno Setup V4 build failed'}
}
