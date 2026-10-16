@echo off
setlocal EnableExtensions
cd /d "%~dp0"
node "%~dp0mcp-aggregator\server.mjs"
exit /b %errorlevel%
