# Interactive, local PC1 consent dialog. This script does not run in Session 0.
$ErrorActionPreference = 'Stop'
$Root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
if ([Diagnostics.Process]::GetCurrentProcess().SessionId -eq 0) {
  throw 'Run the Monitor control from an interactive Windows desktop session.'
}
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$consentDir = Join-Path $Root 'runtime\monitor'
$consentFile = Join-Path $consentDir 'activity-consent.json'
$initialUrl = (Get-Content -LiteralPath (Join-Path $Root 'cloud-monitor\client\monitor-config.json') -Raw | ConvertFrom-Json).url
$initialEnabled = $false
if (Test-Path -LiteralPath $consentFile) {
  try {
    $existing = Get-Content -LiteralPath $consentFile -Raw | ConvertFrom-Json
    if ($existing.url -is [string]) { $initialUrl = $existing.url }
    $initialEnabled = ($existing.version -in @(1,2,3)) -and $existing.enabled -eq $true
  } catch { $initialEnabled = $false }
}
$form = New-Object Windows.Forms.Form
$form.Text = 'LinSuMi | Activity Monitor'
$form.Size = New-Object Drawing.Size(540,420)
$form.StartPosition = 'CenterScreen'
$form.MaximizeBox = $false
$form.FormBorderStyle = [Windows.Forms.FormBorderStyle]::FixedDialog
$form.Font = New-Object Drawing.Font('Segoe UI',10)

$title = New-Object Windows.Forms.Label
$title.Text = 'Theo doi hoat dong AI tren PC (chi xem)'
$title.Location = New-Object Drawing.Point(20,18)
$title.Size = New-Object Drawing.Size(490,30)
$title.Font = New-Object Drawing.Font('Segoe UI',12,[Drawing.FontStyle]::Bold)
$form.Controls.Add($title)

$desc = New-Object Windows.Forms.Label
$desc.Location = New-Object Drawing.Point(20,58)
$desc.Size = New-Object Drawing.Size(490,97)
$nl = [Environment]::NewLine
$desc.Text = 'BAT: chia se man hinh khi co nguoi xem va gui nhat ky cac buoc AI.'+$nl+
  'Man hinh co the chua thong tin rieng tu. Dung nut TAM DUNG bat cu luc nao.'+$nl+
  'Anh chi giu trong RAM, khong luu lich su. Nhat ky luu toi da 7 ngay.'
$form.Controls.Add($desc)

$urlLabel = New-Object Windows.Forms.Label
$urlLabel.Location = New-Object Drawing.Point(20,164)
$urlLabel.Size = New-Object Drawing.Size(480,23)
$urlLabel.Text = 'Monitor endpoint (HTTPS):'
$form.Controls.Add($urlLabel)
$urlInput = New-Object Windows.Forms.TextBox
$urlInput.Location = New-Object Drawing.Point(20,189)
$urlInput.Size = New-Object Drawing.Size(485,27)
$urlInput.Text = $initialUrl
$urlInput.ReadOnly = $true
$form.Controls.Add($urlInput)

$status = New-Object Windows.Forms.Label
$status.Location = New-Object Drawing.Point(20,231)
$status.Size = New-Object Drawing.Size(485,27)
$status.Font = New-Object Drawing.Font('Segoe UI',10,[Drawing.FontStyle]::Bold)
$form.Controls.Add($status)
function Set-State([bool]$enabled) {
  if ($enabled) {
    $status.Text = 'STATUS: ON (screen and activity)'
    $status.ForeColor = [Drawing.Color]::DarkGreen
  } else {
    $status.Text = 'STATUS: OFF'
    $status.ForeColor = [Drawing.Color]::DarkRed
  }
}
Set-State $initialEnabled

$on = New-Object Windows.Forms.Button
$on.Text = 'BAT'
$on.Location = New-Object Drawing.Point(20,277)
$on.Size = New-Object Drawing.Size(150,42)
$form.Controls.Add($on)

$off = New-Object Windows.Forms.Button
$off.Text = 'TAT'
$off.Location = New-Object Drawing.Point(187,277)
$off.Size = New-Object Drawing.Size(150,42)
$form.Controls.Add($off)

$open = New-Object Windows.Forms.Button
$open.Text = 'Mo Monitor'
$open.Location = New-Object Drawing.Point(353,277)
$open.Size = New-Object Drawing.Size(152,42)
$form.Controls.Add($open)

$foot = New-Object Windows.Forms.Label
$foot.Location = New-Object Drawing.Point(20,338)
$foot.Size = New-Object Drawing.Size(485,45)
$foot.Text = 'Thiet lap chi ap dung PC nay, hieu luc o thao tac AI tiep theo; khong can restart Gateway.'
$form.Controls.Add($foot)

function Get-MonitorEndpoint {
  $u = $null
  if (-not [Uri]::TryCreate($urlInput.Text.Trim(),[UriKind]::Absolute,[ref]$u)) { return $null }
  if ($u.Scheme -ne 'https' -and -not ($u.Scheme -eq 'http' -and
       $u.Host -in @('localhost','127.0.0.1'))) { return $null }
  if ($u.UserInfo -or $u.Query -or $u.Fragment -or $u.AbsolutePath -ne '/') { return $null }
  return $u.GetLeftPart([UriPartial]::Authority)
}
$on.Add_Click({
  $endpoint = Get-MonitorEndpoint
  if (-not $endpoint) {
    [Windows.Forms.MessageBox]::Show('Use HTTPS or loopback HTTP for local tests.','LinSuMi')
    return
  }
  New-Item -ItemType Directory -Path $consentDir -Force | Out-Null
  $payload = @{version=3;enabled=$true;screen=$true;descriptive=$true;url=$endpoint;updatedAt=[DateTimeOffset]::UtcNow.ToUnixTimeSeconds()}
  $temp = Join-Path $consentDir ('activity-'+[guid]::NewGuid().ToString('N')+'.tmp')
  try {
    [IO.File]::WriteAllText($temp,($payload|ConvertTo-Json -Compress),[Text.UTF8Encoding]::new($false))
    Move-Item -LiteralPath $temp -Destination $consentFile -Force
  } finally {
    if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp -Force }
  }
  Set-State $true
})
$off.Add_Click({
  New-Item -ItemType Directory -Path $consentDir -Force | Out-Null
  $payload=@{version=3;enabled=$false;screen=$true;descriptive=$true;url=$initialUrl;updatedAt=[DateTimeOffset]::UtcNow.ToUnixTimeSeconds()}
  $temp=Join-Path $consentDir ('activity-'+[guid]::NewGuid().ToString('N')+'.tmp')
  [IO.File]::WriteAllText($temp,($payload|ConvertTo-Json -Compress),[Text.UTF8Encoding]::new($false))
  Move-Item -LiteralPath $temp -Destination $consentFile -Force
  Set-State $false
})
$open.Add_Click({
  $endpoint = Get-MonitorEndpoint
  if ($endpoint) { Start-Process $endpoint }
})
[void]$form.ShowDialog()
