@echo off
setlocal
cd /d "%~dp0"
rem Hybrid V2: Core/Tunnel start as Windows Service at boot.
rem This manual launcher only starts the interactive GUI Agent and Dashboard hidden.
if not exist "%~dp0extensions\hybrid\start-user-agent.vbs" (
  echo [ERROR] Hybrid V2 user launcher is missing.
  exit /b 2
)
"%SystemRoot%\System32\wscript.exe" //B "%~dp0extensions\hybrid\start-user-agent.vbs"
exit /b %errorlevel%
