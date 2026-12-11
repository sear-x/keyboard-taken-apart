@echo off
rem Double-click to see the site as a visitor would get it.
rem Builds the real site, serves it on this computer only, and opens it in your default browser.
rem To stop: close this window. The server runs inside it and stops with it.
setlocal
title The keyboard, taken apart - preview (close this window to stop)
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed or not on the PATH. Install it from https://nodejs.org and try again.
  pause
  exit /b 1
)

if not exist "node_modules\" (
  echo Installing what the site needs. This happens once and takes a minute or two.
  call npm install
  if errorlevel 1 (
    echo.
    echo Installing failed. Nothing was started.
    pause
    exit /b 1
  )
)

rem Check the port before building: a second copy of this window would otherwise rebuild the site
rem underneath the first one's server and only then fail (M2 review, finding 17).
node -e "const s=require('net').createServer();s.once('error',()=>process.exit(1));s.listen(4173,'127.0.0.1',()=>s.close(()=>process.exit(0)));"
if errorlevel 1 (
  echo.
  echo A preview is already running on port 4173. Use that window's address, or close it first:
  echo   http://localhost:4173/
  pause
  exit /b 1
)

echo Building the site...
call npm run build
if errorlevel 1 (
  echo.
  echo The build failed. Nothing was started.
  pause
  exit /b 1
)

echo.
echo Address: http://127.0.0.1:4173/  (http://localhost:4173/ works too in most browsers)
echo Opening it in your browser. Leave this window open while you look; close it to stop.
echo.
rem node is started directly, not through npm, so that it is the only program in this window:
rem when the window closes Windows ends it, and nothing is left holding the port.
rem --bypass-lock: Vite refuses to start a second preview of one project. Another preview (for
rem example a review session's) must not stop this one; the fixed port already prevents two of these.
rem --host 127.0.0.1: answer on both spellings of this computer's address (localhost and
rem 127.0.0.1), and on nothing that another computer can reach.
node node_modules\vite\bin\vite.js preview --host 127.0.0.1 --port 4173 --strictPort --open --bypass-lock

echo.
echo The preview has stopped. If it stopped at once, port 4173 is probably in use:
echo close any other preview window and try again.
pause
