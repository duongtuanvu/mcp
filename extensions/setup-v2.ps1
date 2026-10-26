$ErrorActionPreference = 'Stop'
$Root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
if ($Root -ieq 'D:\mcp') { throw 'Refusing to run V2 setup on live D:\mcp' }
$ParallelTest = $env:MCP_V2_PARALLEL_TEST -eq '1'
if ($ParallelTest) {
  if ($Root -ieq 'D:\mcp-all-in-one-v2') { throw 'Parallel ZIP installation must use a new folder, not development source' }
  $production = Get-NetTCPConnection -State Listen -LocalPort 31876 -ErrorAction SilentlyContinue
  if (-not $production) { throw 'Production MCP port 31876 is not listening; refusing parallel test setup' }
  Write-Host '[PARALLEL] Isolated ZIP test: original MCP and AI clients untouched'
}
$env:MCP_SETUP_OPENAI = 'false'
Write-Host '[STEP 1] Existing All-in-One setup on isolated clone (no OpenAI Tunnel)'
& (Join-Path $Root 'installer\bootstrap-windows.ps1') --non-interactive
if ($LASTEXITCODE -ne 0) { throw 'Base setup failed' }
$localNode=Join-Path $Root 'runtime\node\node.exe'
if (Test-Path $localNode) { $Node=$localNode } else { $Node=(Get-Command node -ErrorAction Stop).Source }
Write-Host '[STEP 2] Select and save a free Gateway port (default: 8386)'
& $Node (Join-Path $Root 'mcp-gateway\port-config.mjs') select
if ($LASTEXITCODE -ne 0) { throw 'Gateway port selection failed' }
Write-Host '[STEP 3] Register PC automatically via signed one-time challenge; reuse existing Tunnel'
& $Node (Join-Path $Root 'extensions\provision\activate.mjs')
if ($LASTEXITCODE -ne 0) { throw 'Provisioning failed' }
Write-Host '[STEP 4] Install automatic Core Windows Service (no GUI in Session 0)'
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $Root 'extensions\hybrid\install-core-service.ps1') -Root $Root
if ($LASTEXITCODE -ne 0) { throw 'V2 Core service install failed' }
if ($ParallelTest) {
  $env:MCP_DASHBOARD_PORT = '18888'
  & $Node (Join-Path $Root 'extensions\dashboard\cli.mjs') start
  if ($LASTEXITCODE -ne 0) { throw 'Isolated V2 test dashboard failed' }
  # The Core Windows Service stays in Session 0; Desktop/Browser need the signed-in user's GUI Agent.
  # Parallel test launches only the isolated V2 agent. Do not change any AI-client or V1 startup config.
  $guiScript = Join-Path $Root 'extensions\hybrid\gui-agent.mjs'
  $guiState = Join-Path $Root 'runtime\gui-agent\gui-agent.json'
  if (-not (Test-Path -LiteralPath $guiScript)) { throw 'V2 GUI Agent source is missing' }
  function Test-V2GuiReady {
    if (-not (Test-Path -LiteralPath $guiState)) { return $false }
    try {
      $state = Get-Content -LiteralPath $guiState -Raw | ConvertFrom-Json
      if (-not $state.port -or -not $state.secret) { return $false }
      $response = Invoke-RestMethod -Uri ('http://127.0.0.1:'+$state.port+'/tools') -Method Post -Headers @{Authorization=('Bearer '+$state.secret)} -ContentType 'application/json' -Body '{}' -TimeoutSec 3
      return @($response.tools | Where-Object { $_.name -match '^(desktop__|browser__|remote__)' }).Count -gt 0
    } catch { return $false }
  }
  if (-not (Test-V2GuiReady)) {
    if ([Diagnostics.Process]::GetCurrentProcess().SessionId -eq 0) { throw 'GUI Agent requires interactive user session, not Windows Service Session 0' }
    $logDir = Join-Path $Root 'logs'
    New-Item -ItemType Directory -Force -Path $logDir | Out-Null
    Write-Host '[PARALLEL] Starting GUI Agent for the signed-in user'
    Start-Process -FilePath $Node -ArgumentList ('"'+$guiScript+'"') -WorkingDirectory $Root -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logDir 'v2-gui-agent-test.out.log') -RedirectStandardError (Join-Path $logDir 'v2-gui-agent-test.err.log') | Out-Null
    for ($attempt=0; $attempt -lt 90 -and -not (Test-V2GuiReady); $attempt++) {
      Start-Sleep -Milliseconds 500
    }
    if (-not (Test-V2GuiReady)) { throw ('V2 GUI Agent did not become ready; check '+(Join-Path $logDir 'v2-gui-agent-test.err.log')) }
  }
  Write-Host '[PARALLEL] GUI Agent ready: Desktop/Browser discovery enabled'
  Write-Host '[PARALLEL] V2 Core Service: MCPAllInOneV2Core (isolated V2 folder)'
  Write-Host '[PARALLEL] V2 dashboard: http://localhost:18888'
  Write-Host '[PARALLEL] Existing MCP and Claude/Codex/Cursor clients unchanged'
  Start-Process 'http://localhost:18888'
  exit 0
}
Write-Host '[STEP 5] Configure user-session Desktop/Browser Agent and private dashboard'
Write-Host '[STEP 6] Install silent GUI Agent startup shortcut'
$startup=[Environment]::GetFolderPath('Startup')
$link=Join-Path $startup 'MCP All-in-One V2.lnk'
$wsh=New-Object -ComObject WScript.Shell
$sc=$wsh.CreateShortcut($link)
$wscript=Join-Path $env:WINDIR 'System32\wscript.exe'
$script=Join-Path $Root 'extensions\hybrid\start-user-agent.vbs'
if (-not (Test-Path $script)) { throw 'GUI Agent launcher missing' }
$sc.TargetPath=$wscript
$sc.Arguments='//B "'+$script+'"'
$sc.WorkingDirectory=$Root
$sc.WindowStyle=7
$sc.Description='Start Desktop/Browser Agent in the interactive user session'
$sc.Save()
Start-Process -FilePath $wscript -ArgumentList ('//B "'+$script+'"') -WindowStyle Hidden
Start-Process 'http://localhost:8888'
Write-Host '[SUCCESS] Core starts at Windows boot; GUI Agent starts hidden at user logon'

