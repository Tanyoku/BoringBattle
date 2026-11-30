@echo off
setlocal
chcp 65001 >nul
title BORING FIGHT
cd /d "%~dp0"

set "NODE="
where node >nul 2>nul
if %errorlevel%==0 set "NODE=node"
if not defined NODE if exist "%ProgramFiles%\nodejs\node.exe" set "NODE=%ProgramFiles%\nodejs\node.exe"
if not defined NODE if exist "%LOCALAPPDATA%\Programs\nodejs\node.exe" set "NODE=%LOCALAPPDATA%\Programs\nodejs\node.exe"
if not defined NODE if exist "C:\Users\hp\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe" set "NODE=C:\Users\hp\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe"

if not defined NODE (
  echo.
  echo  Node.js was not found.
  echo  You can still open index.html for offline single-player/local play.
  echo  Online rooms require Node.js or the Python server launcher.
  echo.
  echo  Opening offline mode...
  start "" "%~dp0index.html"
  timeout /t 3 >nul
  exit /b
)

echo.
echo  Starting BORING FIGHT and the room service...
start "" /b powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 2; Start-Process 'http://127.0.0.1:8765/'"
"%NODE%" server.js
echo.
echo  Server stopped. Press any key to close.
pause >nul
