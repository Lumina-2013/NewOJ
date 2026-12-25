@echo off
setlocal
cd /d "%~dp0"
set "PAGES_ORIGIN=https://lumina-2013.github.io"
where node >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 22.13 or newer.
  pause
  exit /b 1
)
if not exist "node_modules\cheerio\package.json" (
  call npm.cmd ci --ignore-scripts --no-audit --no-fund
  if errorlevel 1 exit /b 1
)
echo Allowing %PAGES_ORIGIN% to connect to the local LBOJ service.
echo Keep this window open while using the school features. Ctrl+C to stop.
node server.mjs --pages --open
if errorlevel 1 (
  echo If the port is busy, stop the existing NewOJ service before restarting.
  pause
)
