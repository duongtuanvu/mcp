@echo off
setlocal EnableExtensions
cd /d "%~dp0"
rem V2 ONE-CLICK setup. No activation code, Cloudflare admin key or manual CLI needed.
call "%~dp0setup-v2.cmd"
set "RC=%errorlevel%"
echo.
if not "%RC%"=="0" echo [ERROR] MCP V2 setup failed with exit code %RC%.
if not "%RC%"=="0" pause
exit /b %RC%
