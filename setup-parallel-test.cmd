@echo off
setlocal EnableExtensions
cd /d "%~dp0"
rem Dedicated PC1 ZIP test: isolated V2 Core/Tunnel, no automatic AI-client registrations.
if /I "%CD%"=="D:\mcp" (
  echo [ERROR] Refusing to install over original MCP.
  exit /b 2
)
if /I "%CD%"=="D:\mcp-all-in-one-v2" (
  echo [ERROR] Extract the clean ZIP to a NEW test folder first.
  exit /b 2
)
set "MCP_V2_PARALLEL_TEST=1"
call "%~dp0setup.cmd"
exit /b %errorlevel%
