$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Security
$request=[Console]::In.ReadToEnd() | ConvertFrom-Json
$entropy=[Text.Encoding]::UTF8.GetBytes('LinSuMi Monitor setup state v1')
if($request.operation -eq 'protect'){
 $bytes=[Text.Encoding]::UTF8.GetBytes([string]$request.text)
 $sealed=[Security.Cryptography.ProtectedData]::Protect($bytes,$entropy,[Security.Cryptography.DataProtectionScope]::CurrentUser)
 [Console]::Out.Write([Convert]::ToBase64String($sealed))
}elseif($request.operation -eq 'unprotect'){
 $sealed=[Convert]::FromBase64String([string]$request.text)
 $bytes=[Security.Cryptography.ProtectedData]::Unprotect($sealed,$entropy,[Security.Cryptography.DataProtectionScope]::CurrentUser)
 [Console]::Out.Write([Text.Encoding]::UTF8.GetString($bytes))
}else{throw 'Unsupported state operation'}
