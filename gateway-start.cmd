@echo off
setlocal
cd /d "%~dp0"
if exist "%~dp0runtime\node\node.exe" (
 "%~dp0runtime\node\node.exe" "%~dp0mcp-gateway\cli.mjs" start
) else (
 node "%~dp0mcp-gateway\cli.mjs" start
)
exit /b %errorlevel%
