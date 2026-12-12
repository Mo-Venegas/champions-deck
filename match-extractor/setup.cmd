@echo off
rem One-time setup: installs the OCR engine, builds the Pokemon data from your team builder,
rem and downloads reference sprites. Safe to run again.
setlocal
cd /d "%~dp0"
set "PAUSE=1"
if /i "%~1"=="nopause" set "PAUSE="
where node >nul 2>nul
if errorlevel 1 ( echo Node.js is required: https://nodejs.org & goto :fail )
echo Installing the OCR engine...
call npm install --no-audit --no-fund
if errorlevel 1 ( echo npm install failed. & goto :fail )
call update-data.cmd nopause
if errorlevel 1 goto :fail
echo.
echo Setup complete. Start the app with start.cmd
if defined PAUSE pause
exit /b 0
:fail
if defined PAUSE pause
exit /b 1
