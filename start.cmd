@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 22.13 or newer to run NewOJ.
  pause
  exit /b 1
)
if not exist "node_modules\cheerio\package.json" (
  call npm ci --ignore-scripts --no-audit --no-fund
  if errorlevel 1 goto failed
)
if not exist "dist\index.html" (
  call npm run build
  if errorlevel 1 goto failed
)
node server.mjs --open
if not errorlevel 1 exit /b 0
:failed
echo Check the message above. If port 4317 is busy, an instance may already be running.
pause
exit /b 1
