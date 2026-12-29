@echo off
title Werewolf
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   This game needs Node.js, and it is not on this PC yet.
  echo   The download page opens now. Install the LTS version,
  echo   then double-click "Start Werewolf" again.
  echo.
  start "" https://nodejs.org/en/download
  pause
  exit /b 1
)

if not exist "package.json" (
  echo.
  echo   Unzip the whole folder first: right-click the ZIP, then "Extract All".
  echo.
  pause
  exit /b 1
)

if not exist "node_modules\three\package.json" (
  echo.
  echo   First start: getting the game parts. This takes about a minute...
  echo.
  call npm install --omit=dev --no-audit --no-fund
  if errorlevel 1 (
    echo.
    echo   That did not work. Check your internet connection and try again.
    echo.
    pause
    exit /b 1
  )
)

node play.js
echo.
echo   The game has stopped.
pause
