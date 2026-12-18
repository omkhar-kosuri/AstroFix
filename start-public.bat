@echo off
rem Starts the AstroFix backend and its public tunnel, and points https://astrofix-ai.vercel.app at it.
rem Runs in its own window, independent of Claude. Keep this window open; close it to stop.
title AstroFix public server
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start-public.ps1"
echo.
echo The server has stopped. Double-click start-public.bat to start it again.
pause
