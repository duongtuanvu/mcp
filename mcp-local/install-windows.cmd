@echo off
setlocal EnableExtensions
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js 20+ is required.
  exit /b 1
)
where git >nul 2>nul
if errorlevel 1 echo [WARNING] Git not found on PATH; Git tools will not work.
if not exist ".env" (
  copy ".env.example" ".env" >nul
  echo [SETUP] Created .env with GIT_WRITE_ENABLED=false.
) else (
  echo [SAFE] Existing .env preserved. Extra variables in old .env are ignored by v2.4.0.
)
if not exist "databases.json" (
  copy "databases.example.json" "databases.json" >nul
  echo [SETUP] Created databases.json -- enter your PostgreSQL URLs.
) else (
  echo [SAFE] Existing databases.json preserved.
)
echo [INSTALL] npm install
call npm install
if errorlevel 1 exit /b 1
echo [CHECK] TypeScript
call npm run typecheck
if errorlevel 1 exit /b 1
echo [CHECK] Tests
call npm test
if errorlevel 1 exit /b 1
echo.
echo [OK] MCP 2.4 ready. Restart your existing tunnel/profile and refresh connector actions.
exit /b 0
