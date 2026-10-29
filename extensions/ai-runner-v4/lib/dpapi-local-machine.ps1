param(
  [ValidateSet('protect','unprotect')][Parameter(Mandatory=$true)][string]$Mode,
  [Parameter(Mandatory=$true)][string]$InFile,
  [Parameter(Mandatory=$true)][string]$OutFile
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security
$raw = [IO.File]::ReadAllBytes($InFile)
if ($Mode -eq 'protect') {
  $out = [Security.Cryptography.ProtectedData]::Protect($raw, $null, [Security.Cryptography.DataProtectionScope]::LocalMachine)
} else {
  $out = [Security.Cryptography.ProtectedData]::Unprotect($raw, $null, [Security.Cryptography.DataProtectionScope]::LocalMachine)
}
[IO.File]::WriteAllBytes($OutFile, $out)
