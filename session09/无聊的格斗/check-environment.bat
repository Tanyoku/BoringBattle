@echo off
setlocal
chcp 65001 >nul
title Check Online Environment
cd /d "%~dp0"

echo.
echo ===== Node.js =====
where node
node --version
echo.
echo ===== Python =====
where python
python --version
echo.
echo ===== server.js syntax =====
node --check server.js
echo.
echo ===== Port 8765 =====
netstat -ano | findstr :8765
echo.
echo If Node.js is missing, install the LTS build: https://nodejs.org/en
echo If Node.js is installed but the server still fails, open PowerShell in this folder and run:
echo     node server.js
echo Then send the full error message.
echo.
echo Without Node.js, use start-python-server.bat instead.
echo.
pause >nul
