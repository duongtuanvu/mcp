https://mcp-device-provisioner.duongvu291088.workers.dev# Issue a one-time device activation code without exposing the admin key in chat or source.
# Run on the administrator's PC after the Worker is deployed.
param(
  [ValidateSet('https://mcp-device-provisioner.duongvu291088.workers.dev')]
  [string]$WorkerUrl = 'https://mcp-device-provisioner.duongvu291088.workers.dev'
)
$ErrorActionPreference = 'Stop'
$secret = Read-Host 'Enter PROVISION_ADMIN_KEY (input hidden)' -AsSecureString
if ($null -eq $secret -or $secret.Length -lt 32) { throw 'PROVISION_ADMIN_KEY must have at least 32 characters' }
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
try {
  $key = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
  $headers = @{ Authorization = 'Bearer ' + $key }
  try {
    $result = Invoke-RestMethod -Method POST -Uri "$WorkerUrl/admin/activation" -Headers $headers -ContentType 'application/json' -Body '{}' -TimeoutSec 20
  } finally {
    $headers = $null
    $key = $null
  }
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
  $secret.Dispose()
}
if($null -eq $result -or $result.activationCode -notmatch '^[a-f0-9]{64}$') {
  throw 'Worker did not return a valid 64-character activation code. Verify D1 and PROVISION_ADMIN_KEY.'
}
Write-Host ''
Write-Host '[SUCCESS] One-time activation code for a NEW PC:' -ForegroundColor Green
Write-Host $result.activationCode
Write-Host ''
Write-Host 'Enter this code on PC2 only; DO NOT run setup-v2.cmd on the active PC1.'
Write-Host 'The code will be deleted locally by PC2 after successful installation.'
