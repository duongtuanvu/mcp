@echo off
setlocal EnableExtensions
cd /d "%~dp0"
set "LOCAL_NODE=%~dp0..\runtime\node\node.exe"
if exist "%LOCAL_NODE%" (
  "%LOCAL_NODE%" --import tsx src/index.ts
) else (
  node --import tsx src/index.ts
)
exit /b %errorlevel%
