@echo off
rem Builds the site and opens it in your normal browser. Close this window to stop it.
cd /d "%~dp0"

if exist node_modules goto build
echo Installing (first run only)...
call npm install
if errorlevel 1 goto fail

:build
echo Building...
call npm run build
if errorlevel 1 goto fail

echo Opening the site. Leave this window open while you look; close it when done.
call npm run preview
goto :eof

:fail
echo.
echo Something went wrong above. Nothing was opened.
pause
