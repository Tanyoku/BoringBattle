@echo off
setlocal
chcp 65001 >nul
title BORING FIGHT - Python Server
cd /d "%~dp0"

set "PY="
where python >nul 2>nul
if %errorlevel%==0 set "PY=python"
if not defined PY where py >nul 2>nul
if not defined PY if %errorlevel%==0 set "PY=py -3"
if not defined PY if exist "C:\Users\hp\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe" set "PY=C:\Users\hp\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe"

if not defined PY (
  echo.
  echo  Python 3 was not found.
  echo  This launcher needs Python 3.8 or newer. No third-party packages are required.
  echo  Download: https://www.python.org/downloads/windows/
  echo  Enable "Add Python to PATH" during installation.
  echo.
  echo  You can also install Node.js and use start-game.bat.
  echo.
  pause
  exit /b 1
)

echo.
echo  Starting BORING FIGHT and the room service with Python...
echo  Browser URL: http://127.0.0.1:8765/
echo.
start "" /b powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 2; Start-Process 'http://127.0.0.1:8765/'"
%PY% server.py
echo.
echo  Server stopped. Press any key to close.
pause >nul
