# Mandatory install entrypoint; internal runtime paths remain stable.
$ErrorActionPreference = 'Stop'
$logRoot = Join-Path ([Environment]::GetFolderPath('CommonApplicationData')) 'LinSuMi\InstallerLogs'
$logPath = Join-Path $logRoot 'configure.log'
$transcriptStarted = $false
$failed = $false
try {
  New-Item -ItemType Directory -Path $logRoot -Force | Out-Null
  Start-Transcript -LiteralPath $logPath -Force -ErrorAction Stop | Out-Null
  $transcriptStarted = $true
  Write-Host '[LINSUMI] Configuring gateway, Windows service, Desktop and PC Agent.'
  & (Join-Path $PSScriptRoot 'setup-v4.ps1')
  if (-not $?) { throw 'LinSuMi setup command failed.' }
  if ($LASTEXITCODE -ne 0) { throw ('LinSuMi setup exit code ' + $LASTEXITCODE) }
  Write-Host '[LINSUMI] Configuration finished successfully.'
} catch {
  $failed = $true
  Write-Host ('[LINSUMI] CONFIGURATION FAILED: ' + $_.Exception.Message) -ForegroundColor Red
} finally {
  if ($transcriptStarted) { try { Stop-Transcript | Out-Null } catch {} }
}
if ($failed) {
  Write-Host ('[LINSUMI] Diagnostic log: ' + $logPath) -ForegroundColor Yellow
  exit 1
}
exit 0
