param([switch]$BuildExe)
$ErrorActionPreference='Stop'
$Root=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
if ($Root -ieq 'D:\mcp') { throw 'Refusing to build package from live MCP' }
$node=(Get-Command node.exe -ErrorAction Stop).Source
& $node (Join-Path $PSScriptRoot 'stage-builder.mjs')
if($LASTEXITCODE -ne 0){throw 'Stage builder failed'}
$dist=Join-Path $PSScriptRoot 'dist'
New-Item -ItemType Directory -Path $dist -Force | Out-Null
$zip=Join-Path $dist 'MCP-All-in-One-V2-Portable.zip'
if(Test-Path $zip){Remove-Item -LiteralPath $zip -Force}
Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::CreateFromDirectory(
  (Join-Path $PSScriptRoot 'stage'),$zip,
  [System.IO.Compression.CompressionLevel]::Optimal,$false)
$digest=(Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant()
[IO.File]::WriteAllText(($zip+'.sha256'),($digest+'  '+[IO.Path]::GetFileName($zip)+[Environment]::NewLine),[Text.UTF8Encoding]::new($false))
Write-Host ('[READY] Portable clean V2 package: '+$zip)
if($BuildExe){
  $iscc=Get-Command ISCC.exe -ErrorAction SilentlyContinue
  if(-not $iscc){
    foreach($candidate in @('C:\Program Files (x86)\Inno Setup 6\ISCC.exe','C:\Program Files\Inno Setup 6\ISCC.exe')){
      if(Test-Path $candidate){$iscc=@{Source=$candidate};break}
    }
  }
  if(-not $iscc){throw 'Inno Setup 6 compiler (ISCC.exe) missing. Portable ZIP created; install Inno Setup separately to generate MCP-Setup.exe.'}
  & $iscc.Source (Join-Path $PSScriptRoot 'MCP-Setup.iss')
  if($LASTEXITCODE -ne 0){throw 'Inno Setup compiler failed'}
  Write-Host ('[READY] Installer: '+(Join-Path $dist 'MCP-Setup.exe'))
}
