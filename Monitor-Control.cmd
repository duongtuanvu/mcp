@echo off
setlocal
rem User-visible on-PC consent dialog, NOT a background service.
powershell.exe -NoProfile -STA -ExecutionPolicy Bypass -File "%~dp0extensions\monitor-control.ps1"
if errorlevel 1 (
  echo LinSuMi Monitor control could not start.
  pause
)
