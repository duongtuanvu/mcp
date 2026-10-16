@echo off
setlocal EnableExtensions
cd /d "%~dp0"
if exist "%~dp0runtime\node\node.exe" (
 "%~dp0runtime\node\node.exe" "%~dp0installer\service.mjs" stop
) else (
 node "%~dp0installer\service.mjs" stop
)
exit /b %errorlevel%
