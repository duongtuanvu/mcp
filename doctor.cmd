@echo off
setlocal EnableExtensions
cd /d "%~dp0"
if exist "%~dp0runtime\node\node.exe" (
 "%~dp0runtime\node\node.exe" "%~dp0installer\launcher.mjs" doctor %*
) else (
 node "%~dp0installer\launcher.mjs" doctor %*
)
exit /b %errorlevel%
