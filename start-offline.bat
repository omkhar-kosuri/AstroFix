@echo off
rem Runs AstroFix entirely on this PC, with no internet: the website opens at http://127.0.0.1:4173.
rem Best for presenting. Runs in its own window, independent of Claude. Keep it open; close it to stop.
title AstroFix offline
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start-offline.ps1"
echo.
echo AstroFix has stopped. Double-click start-offline.bat to start it again.
pause
