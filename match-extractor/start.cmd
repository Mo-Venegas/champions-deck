@echo off
rem Double-click to run Champions Match Extract. Keep this window open while you use the app.
setlocal
cd /d "%~dp0"
where node >nul 2>nul || ( echo Node.js is required: https://nodejs.org & pause & exit /b 1 )
set "NEEDSETUP="
if not exist node_modules\tesseract.js set "NEEDSETUP=1"
if not exist app\data\lexicon.json set "NEEDSETUP=1"
if defined NEEDSETUP (
  call setup.cmd nopause
  if errorlevel 1 ( pause & exit /b 1 )
)
node server.js
pause
