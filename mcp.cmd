@echo off
setlocal EnableExtensions
cd /d "%~dp0"
if exist "%~dp0runtime\node\node.exe" (
  "%~dp0runtime\node\node.exe" "%~dp0installer\cli.mjs" %*
) else (
  node "%~dp0installer\cli.mjs" %*
)
exit /b %errorlevel%
