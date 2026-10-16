@echo off
setlocal EnableExtensions
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0installer\bootstrap-windows.ps1" %*
set "RC=%errorlevel%"
echo.
if not "%RC%"=="0" echo [ERROR] Setup failed: %RC%
pause
exit /b %RC%
