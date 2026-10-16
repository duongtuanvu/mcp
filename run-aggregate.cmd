@echo off
setlocal EnableExtensions
cd /d "%~dp0"
if exist "%~dp0runtime\node\node.exe" (
 "%~dp0runtime\node\node.exe" "%~dp0mcp-gateway\bridge.mjs" --client=chatgpt
) else (
 node "%~dp0mcp-gateway\bridge.mjs" --client=chatgpt
)
exit /b %errorlevel%
