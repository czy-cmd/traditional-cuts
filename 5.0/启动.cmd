@echo off
setlocal
cd /d "%~dp0"

if not exist "html\index.html" (
  echo [ERROR] "html\index.html" was not found.
  echo Please keep this file next to the "html" folder.
  pause
  exit /b 1
)

rem 1. html\index.html opens the opening Logo / paper-cutting game.
rem 2. After the opening game finishes, it continues to the main loop.
start "" "%~dp0html\index.html"
exit /b 0
