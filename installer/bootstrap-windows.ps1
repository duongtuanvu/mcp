$ErrorActionPreference = 'Stop'
$Root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$Version = 'v24.11.1' # Portable LTS fallback when Node.js 20+ is not already installed
$archName = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') {'arm64'} else {'x64'}
$localNode = Join-Path $Root 'runtime\node\node.exe'

function UsableNode($exe) {
  try {
    $v = & $exe --version 2>$null
    return ($LASTEXITCODE -eq 0 -and $v -match '^v(\d+)\.' -and [int]$matches[1] -ge 20)
  } catch { return $false }
}

$node = $null
$systemNode = Get-Command node -ErrorAction SilentlyContinue
if ($systemNode -and (UsableNode $systemNode.Source)) {
  $node = $systemNode.Source
  Write-Host '[NODE] Using installed Node.js.'
} elseif (Test-Path $localNode) {
  if (UsableNode $localNode) { $node = $localNode; Write-Host '[NODE] Using portable Node.js.' }
}

if (-not $node) {
  Write-Host '[NODE] Node.js 20+ not found. Installing portable Node.js into mcp\runtime\node ...'
  $stem = "node-$Version-win-$archName"
  $url = "https://nodejs.org/dist/$Version/$stem.zip"
  $tmp = Join-Path $env:TEMP ("mcp-node-" + [Guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Force -Path $tmp | Out-Null
  try {
    $archive = Join-Path $tmp 'node.zip'
    Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $archive
    $checks = (Invoke-WebRequest -UseBasicParsing -Uri "https://nodejs.org/dist/$Version/SHASUMS256.txt").Content
    $expected = ($checks -split "`n" | Where-Object { $_ -match ('^([0-9a-fA-F]{64})\s+' + [regex]::Escape("$stem.zip") + '$') } | Select-Object -First 1)
    if (-not $expected) { throw 'Node.js checksum missing from the official manifest.' }
    $digest = ([regex]::Match($expected, '^[0-9a-fA-F]{64}')).Value.ToLowerInvariant()
    $actual = (Get-FileHash -Path $archive -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($digest -ne $actual) { throw 'Node.js archive SHA256 mismatch.' }
    Expand-Archive -Path $archive -DestinationPath $tmp -Force
    $dest = Join-Path $Root 'runtime\node'
    if (Test-Path $dest) { Remove-Item $dest -Recurse -Force }
    Move-Item -Path (Join-Path $tmp $stem) -Destination $dest
    $node = $localNode
    Write-Host '[NODE] Portable Node.js installed and SHA256 verified.'
  } finally { Remove-Item -Path $tmp -Recurse -Force -ErrorAction SilentlyContinue }
}

if (-not (UsableNode $node)) { throw 'Node.js 20+ is required.' }
if ($node -eq $localNode) { $env:PATH = (Split-Path $localNode -Parent) + ';' + $env:PATH }
& $node (Join-Path $Root 'installer\setup.mjs') @args
exit $LASTEXITCODE
