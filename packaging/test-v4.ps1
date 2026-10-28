param([string]$Package=(Join-Path $PSScriptRoot 'dist\LinSuMi-V4-Standalone-Windows-x64.zip'))
$ErrorActionPreference='Stop'
$Root=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..')).TrimEnd('\')
if($Root -ieq 'D:\mcp'){throw 'Production D:\mcp is protected'}
$Package=[IO.Path]::GetFullPath($Package)
if(-not(Test-Path -LiteralPath $Package)){throw 'V4 package missing'}
$hash=(Get-FileHash -LiteralPath $Package -Algorithm SHA256).Hash.ToLowerInvariant()
$sidecar=(Get-Content -LiteralPath ($Package+'.sha256') -Raw).Split(' ')[0]
if($hash -ne $sidecar){throw 'ZIP checksum mismatch'}
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip=[IO.Compression.ZipFile]::OpenRead($Package)
try{
  $names=@($zip.Entries|ForEach-Object {$_.FullName.Replace('\','/')})
  foreach($name in @('extensions/ai-runner-v4/client/pc-agent.mjs','extensions/ai-runner-v4/skill-packs/excel/SKILL.md','extensions/ai-runner-v4/runtime/library-manifest.json','extensions/ai-runner-v4/node_modules/@openai/codex-sdk/dist/index.js','extensions/ai-runner-v4/node_modules/@openai/codex-win32-x64/vendor/x86_64-pc-windows-msvc/bin/codex.exe','extensions/hybrid/v4-pc-agent.mjs','extensions/hybrid/gui-agent.mjs','mcp-gateway/server.mjs','mcp-aggregator/server.mjs','packaging/setup-v4.ps1','packaging/uninstall-v4.ps1')){
    if($names -notcontains $name){throw "Missing package component: $name"}
  }
  if(@($names|Where-Object {$_ -match '(^|/)(secrets|runtime|logs|profiles|browser-profile|\.env)(/|$)' -or $_ -match '(^|/)(device\.json|gateway-token|\.env)$'}).Count){throw 'Package contains a private path'}
}finally{$zip.Dispose()}
$parent=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'v4-acceptance'))
$target=[IO.Path]::GetFullPath((Join-Path $parent ([Guid]::NewGuid().ToString('N'))))
if(-not $target.StartsWith(($parent+[IO.Path]::DirectorySeparatorChar),[StringComparison]::OrdinalIgnoreCase)){throw 'Unsafe extraction path'}
New-Item -ItemType Directory -Force -Path $target|Out-Null
Expand-Archive -LiteralPath $Package -DestinationPath $target
$env:LINSUMI_V4_STATE_DIR=Join-Path $target 'runtime\v4-agent\state'
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $target 'packaging\setup-v4.ps1') -MonitorUrl https://staging.example.invalid -SkipBaseSetup -Mock
if($LASTEXITCODE -ne 0){throw 'Extracted V4 setup failed'}
$cli=Join-Path $target 'extensions\ai-runner-v4\node_modules\@openai\codex-win32-x64\vendor\x86_64-pc-windows-msvc\bin\codex.exe'
$version=& $cli --version
if($LASTEXITCODE -ne 0 -or $version -ne 'codex-cli 0.164.0'){throw 'Bundled Codex CLI failed'}
$supervisor=Join-Path $target 'extensions\hybrid\v4-pc-agent.mjs'
$node=(Get-Command node.exe -ErrorAction Stop).Source
$first=Start-Process -FilePath $node -ArgumentList ('"'+$supervisor+'"') -WorkingDirectory $target -WindowStyle Hidden -PassThru
try{
  Start-Sleep -Seconds 1
  $second=Start-Process -FilePath $node -ArgumentList ('"'+$supervisor+'"') -WorkingDirectory $target -WindowStyle Hidden -PassThru -Wait
  $lock=Get-Content -LiteralPath (Join-Path $env:LINSUMI_V4_STATE_DIR 'supervisor.lock') -Raw|ConvertFrom-Json
  if($second.ExitCode -ne 0 -or $lock.pid -ne $first.Id){throw 'Duplicate V4 supervisor detected'}
  $healthPath=Join-Path $env:LINSUMI_V4_STATE_DIR 'health.json'
  $initial=(Get-Content -LiteralPath $healthPath -Raw|ConvertFrom-Json).agentPid
  Start-Sleep -Seconds 5
  $restarted=(Get-Content -LiteralPath $healthPath -Raw|ConvertFrom-Json).agentPid
  if($initial -eq $restarted){throw 'Supervisor did not recover failed agent'}
}finally{
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $target 'packaging\uninstall-v4.ps1')
  if($LASTEXITCODE -ne 0){throw 'V4 uninstall failed'}
}
Write-Output "V4_WINDOWS_PACKAGE_PASS zip_sha256=$hash extracted=$target"
