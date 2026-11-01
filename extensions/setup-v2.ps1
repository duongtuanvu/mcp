# Compatibility entrypoint for legacy V2 launchers. Shared setup owns the flow.
$ErrorActionPreference = 'Stop'
& (Join-Path $PSScriptRoot 'setup\install-common.ps1')
