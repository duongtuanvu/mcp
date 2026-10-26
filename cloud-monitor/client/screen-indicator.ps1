param([Parameter(Mandatory=$true)][string]$Root)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Windows.Forms -TypeDefinition @'
using System.Windows.Forms;
public class PassiveMonitorForm:Form {
 protected override bool ShowWithoutActivation {get{return true;}}
 protected override CreateParams CreateParams {get{var p=base.CreateParams;p.ExStyle|=0x08000000;return p;}}
}
'@
$consentFile=Join-Path $Root 'runtime\monitor\activity-consent.json'
$statusFile=Join-Path $Root 'runtime\monitor\screen-status.json'
$form=New-Object PassiveMonitorForm
$form.Text='LinSuMi Monitor'
$form.Size=New-Object Drawing.Size(360,83)
$form.FormBorderStyle='FixedToolWindow';$form.ShowInTaskbar=$false;$form.TopMost=$true;$form.StartPosition='Manual'
$area=[Windows.Forms.Screen]::PrimaryScreen.WorkingArea
$form.Location=New-Object Drawing.Point(($area.Right-$form.Width-12),($area.Bottom-$form.Height-12))
$label=New-Object Windows.Forms.Label;$label.Location=New-Object Drawing.Point(10,8);$label.Size=New-Object Drawing.Size(230,34);$label.Text='LinSuMi Monitor: san sang';$form.Controls.Add($label)
$toggle=New-Object Windows.Forms.Button;$toggle.Location=New-Object Drawing.Point(246,8);$toggle.Size=New-Object Drawing.Size(95,30);$toggle.Text='Tam dung';$form.Controls.Add($toggle)
$toggle.Add_Click({try{$c=Get-Content -LiteralPath $consentFile -Raw | ConvertFrom-Json;$c.enabled=-not $c.enabled;$temp=$consentFile+'.indicator.tmp';[IO.File]::WriteAllText($temp,($c|ConvertTo-Json -Compress),[Text.UTF8Encoding]::new($false));Move-Item -LiteralPath $temp -Destination $consentFile -Force}catch{}})
$timer=New-Object Windows.Forms.Timer;$timer.Interval=700
$timer.Add_Tick({try{$c=Get-Content -LiteralPath $consentFile -Raw|ConvertFrom-Json;$s=Get-Content -LiteralPath $statusFile -Raw|ConvertFrom-Json;$toggle.Text=if($c.enabled){'Tam dung'}else{'Tiep tuc'};$label.Text=if(-not $c.enabled){'LinSuMi Monitor: da tam dung'}elseif($s.state -eq 'sharing'){'LinSuMi Monitor: dang chia se man hinh'}elseif($s.state -eq 'locked'){'LinSuMi Monitor: man hinh dang khoa'}else{'LinSuMi Monitor: san sang - chi xem'}}catch{}})
$form.Add_FormClosing({param($sender,$eventArgs)if($eventArgs.CloseReason -eq [Windows.Forms.CloseReason]::UserClosing){$eventArgs.Cancel=$true}})
$form.Add_Shown({[Console]::WriteLine('MONITOR_INDICATOR_READY')})
$timer.Start()
try{[Windows.Forms.Application]::Run($form)}finally{$timer.Stop();$timer.Dispose();$form.Dispose()}
