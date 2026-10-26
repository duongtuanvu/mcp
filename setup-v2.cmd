@echo off
setlocal
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0extensions\setup-v2.ps1"
exit /b %errorlevel%
