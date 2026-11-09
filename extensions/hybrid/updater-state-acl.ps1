# Shared ProgramData state directory ACL for the protected LocalService updater.
#
# Do NOT combine `/inheritance:r /grant:r <(OI)(CI) ACEs> /T` in one icacls call:
# for each child FILE icacls strips the inherited ACEs but skips the container-
# inheritance grants, leaving an empty protected DACL (D:PAI). Nobody can then
# read or replace update-state.json, and when LocalService owns it the next
# elevated install also fails with Access denied (UPDATER_STATE_ACL_FAILED_*).
#
# Correct order: own every existing item as Administrators (repairs files
# locked by older installers), set the explicit ACL on the directory only,
# then reset all descendants so they inherit it.
function Set-LinSuMiStateDirectoryAcl {
  param(
    [Parameter(Mandatory=$true)][string]$Path,
    [Parameter(Mandatory=$true)][string[]]$Grants,
    [string]$Name='State',
    # Tests only: takeown /A requires an elevated Administrators token.
    [switch]$SkipTakeOwnership
  )
  New-Item -ItemType Directory -Path $Path -Force | Out-Null
  if(-not $SkipTakeOwnership){
    # Per item without /R: /R needs a localized /D answer on non-English Windows.
    $items=@(Get-Item -LiteralPath $Path -Force)+@(Get-ChildItem -LiteralPath $Path -Recurse -Force)
    foreach($item in $items){
      & takeown.exe /F $item.FullName /A | Out-Null
      if($LASTEXITCODE -ne 0){throw ('UPDATER_STATE_TAKEOWN_FAILED_'+$Name)}
    }
  }
  # Directory only: no /T here (see header).
  & icacls.exe $Path /inheritance:r /grant:r @Grants /Q | Out-Null
  if($LASTEXITCODE -ne 0){throw ('UPDATER_STATE_ACL_FAILED_'+$Name)}
  if(@(Get-ChildItem -LiteralPath $Path -Force).Count){
    & icacls.exe (Join-Path $Path '*') /reset /T /Q | Out-Null
    if($LASTEXITCODE -ne 0){throw ('UPDATER_STATE_ACL_RESET_FAILED_'+$Name)}
  }
}
