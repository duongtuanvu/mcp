@echo off
setlocal EnableExtensions
cd /d "%~dp0"
if exist "%~dp0runtime\node\node.exe" (
 "%~dp0runtime\node\node.exe" "%~dp0installer\service.mjs" status
) else (
 node "%~dp0installer\service.mjs" status
)
exit /b %errorlevel%
