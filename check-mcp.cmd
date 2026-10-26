@echo off
setlocal EnableExtensions
cd /d "%~dp0"
if exist "%~dp0runtime\node\node.exe" (
 "%~dp0runtime\node\node.exe" "%~dp0mcp-aggregator\smoke.mjs"
) else (
 node "%~dp0mcp-aggregator\smoke.mjs"
)
exit /b %errorlevel%
