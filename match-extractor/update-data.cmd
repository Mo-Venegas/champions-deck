@echo off
rem Rebuilds the Pokemon/move/item lists from the newest team builder in ..\champions-deck or Downloads (or the
rem builderHtml in config.json), and fetches icons/sprites for anything new. Run after a new
rem regulation or a team builder update. Optional: a builder HTML path as the first argument.
setlocal
cd /d "%~dp0"
set "ARG=%~1"
set "PAUSE=1"
if /i "%ARG%"=="nopause" ( set "ARG=" & set "PAUSE=" )
node tools\build-lexicon.js %ARG%
if errorlevel 1 goto :fail
node tools\fetch-champions-icons.js
node tools\fetch-sprites.js
if defined PAUSE pause
exit /b 0
:fail
echo Could not build the Pokemon data. Is there a champions_deck_v*.html in ..\champions-deck or Downloads?
if defined PAUSE pause
exit /b 1
