@echo off
setlocal
cd /d "%~dp0" || exit /b 1
node -e "process.exit(Number(process.versions.node.split('.')[0])>=22?0:1)" 2>nul
if errorlevel 1 (
  echo Please install Node.js 22 or later, then run this file again.
  pause
  exit /b 1
)
node server.mjs --open
if errorlevel 1 pause
