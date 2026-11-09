param([string]$Package=(Join-Path $PSScriptRoot 'dist\LinSuMi-Standalone-Windows-x64.zip'),[switch]$UseTempDirectory)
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
  $required=@(
    'extensions/ai-runner-v4/client/pc-agent.mjs','extensions/ai-runner-v4/client/pc-agent-core.mjs',
    'extensions/ai-runner-v4/runtime/library-manifest.json','extensions/ai-runner-v4/runtime/capability-doctor.mjs',
    'extensions/ai-runner-v4/runtime/skill-installer.mjs','extensions/ai-runner-v4/runtime/python/requirements.txt',
    'extensions/ai-runner-v4/runtime/python/bootstrap-venv.mjs','extensions/ai-runner-v4/runtime/library-smoke.mjs',
    'runtime/bundled/python-win64/wheels.lock.json','runtime/bundled/python-win64/embed/python.exe',
    'extensions/setup/install-common.ps1',
    'packaging/ai-runtime-manifest.json','packaging/validate-ai-runtimes.mjs',
    'extensions/ai-runner-v4/lib/claude-provider.mjs',
    'extensions/ai-runner-v4/node_modules/@anthropic-ai/claude-agent-sdk/sdk.mjs',
    'extensions/ai-runner-v4/node_modules/@anthropic-ai/claude-agent-sdk-win32-x64/claude.exe',
    'extensions/ai-runner-v4/node_modules/@openai/codex-sdk/dist/index.js',
    'extensions/ai-runner-v4/node_modules/@openai/codex-win32-x64/vendor/x86_64-pc-windows-msvc/bin/codex.exe',
    'extensions/hybrid/v4-pc-agent.mjs','extensions/hybrid/gui-agent.mjs',
    'desktop-mcp/provider.py','desktop-mcp/dev_snapshot_identity.py','packaging/configure.ps1',
    'mcp-gateway/server.mjs','mcp-aggregator/server.mjs','packaging/setup-v4.ps1','packaging/uninstall-v4.ps1',
    'mcp-local/node_modules/tsx/package.json','mcp-aggregator/node_modules/playwright-core/package.json'
  )
  foreach($skill in @('excel','word','pdf','powerpoint','image','data-analysis','coding','database','desktop','browser')){
    $required+=("extensions/ai-runner-v4/skill-packs/$skill/SKILL.md")
  }
  $required+='extensions/ai-runner-v4/skill-packs/manifest.json'
  foreach($name in $required){if($names -notcontains $name){throw "Missing package component: $name"}}
  foreach($entry in $zip.Entries){
    $name=$entry.FullName.Replace('\','/')
    if($name -match '(^/|(^|/)\.\.(/|$)|:|(^|/)[^/]*[. ](/|$))'){throw 'Unsafe ZIP path'}
    if($name -match '\.(pem|key|pfx|p12)$'){
      if($name -ne 'runtime/bundled/python-win64/embed/Lib/site-packages/pip/_vendor/certifi/cacert.pem'){throw 'Package contains signing/private key material'}
      $reader=[IO.StreamReader]::new($entry.Open())
      try{if($reader.ReadToEnd() -match '-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----'){throw 'Private key in certificate bundle'}}finally{$reader.Dispose()}
    }
    if(($entry.ExternalAttributes -shr 16 -band 61440) -eq 40960){throw 'Package contains symlink'}
  }
  if(@($names|ForEach-Object {$_.ToLowerInvariant()}|Select-Object -Unique).Count -ne $names.Count){throw 'Duplicate ZIP paths'}
  $private=$names|Where-Object {
    $_ -match '(^|/)(secrets|logs|profiles|browser-profile|\.env)(/|$)' -or $_ -match '(^|/)(device\.json|gateway-token|\.env)$' -or (
      $_ -match '(^|/)runtime(/|$)' -and $_ -notmatch '^extensions/ai-runner-v4/runtime/' -and $_ -notmatch '^runtime/bundled/'
    )
  }
  if(@($private).Count){throw ('Package contains a private path: '+($private|Select-Object -First 3)-join ', ')}
}finally{$zip.Dispose()}
$parent=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'v4-acceptance'))
if($UseTempDirectory){$parent=[IO.Path]::GetFullPath((Join-Path ([IO.Path]::GetTempPath()) 'LinSuMi-V4-Phase7-Acceptance'))}
$target=[IO.Path]::GetFullPath((Join-Path $parent ([Guid]::NewGuid().ToString('N'))))
if(-not $target.StartsWith(($parent+[IO.Path]::DirectorySeparatorChar),[StringComparison]::OrdinalIgnoreCase)){throw 'Unsafe extraction path'}
New-Item -ItemType Directory -Force -Path $target|Out-Null
Expand-Archive -LiteralPath $Package -DestinationPath $target
$env:LINSUMI_V4_STATE_DIR=Join-Path $target 'runtime\v4-agent\state'
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $target 'packaging\setup-v4.ps1') -MonitorUrl https://staging.example.invalid -UpdateChannel staging -SkipBaseSetup -Mock
if($LASTEXITCODE -ne 0){throw 'Extracted V4 setup failed'}
$nodeT=Join-Path $target 'runtime\node\node.exe'
if(-not(Test-Path -LiteralPath $nodeT)){$nodeT=(Get-Command node.exe -ErrorAction Stop).Source}
$env:LINSUMI_MCP_ROOT=$target
$env:LINSUMI_CODEX_HOME=Join-Path $target 'runtime\codex-home'
$env:LINSUMI_CODEX_WORKSPACE=Join-Path $target 'runtime\codex-workspace'
$env:LINSUMI_V4_LIBRARY_DIR=Join-Path $target 'runtime\library-runtime'
$doctorJson=& $nodeT (Join-Path $target 'extensions\ai-runner-v4\runtime\capability-doctor.mjs') --check --json | ConvertFrom-Json
if($doctorJson.requiredMissing.Count -or $doctorJson.requiredDegraded.Count -or $doctorJson.skillsInvalid.Count){throw ('Doctor local checks failed after setup: '+($doctorJson.requiredMissing -join ', '))}
if(@($doctorJson.requiredUnknown|Where-Object {$_ -notin @('mcp.gateway','mcp.gateway_control')}).Count){throw 'Unexpected unchecked required capability'}
if($doctorJson.healthStatus -ne 'unknown' -or $doctorJson.ok){throw 'Offline acceptance must not claim live installation is healthy'}
if($doctorJson.requiredMissing.Count -gt 0){throw 'Doctor reported requiredMissing'}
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
