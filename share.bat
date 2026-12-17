@echo off
setlocal
rem Gives this laptop's copy of AstroFix AI a free public https address, until this window is closed.
cd /d "%~dp0"
where cloudflared >nul 2>nul || (
  echo The free Cloudflare tool is missing. Install it with:
  echo   winget install --id Cloudflare.cloudflared
  echo Then close this window and run share.bat again.
  pause & exit /b 1
)
echo Who may open the website? Type their email addresses, separated by commas, without spaces.
echo Leave it empty to let in ANYONE who has the link. They could see and delete every photo.
set "EMAILS="
set /p "EMAILS=Emails: "
curl -sf -m 3 http://localhost:8000/api/health >nul 2>nul || start "AstroFix AI" cmd /c .\start.bat
echo Waiting for the website to start. The first time this takes several minutes.
:wait
curl -sf -m 3 http://localhost:8000/api/health >nul 2>nul && goto ready
ping -n 3 127.0.0.1 >nul
goto wait
:ready
echo.
echo Share the address ending in trycloudflare.com that appears below.
echo Keep this window and the AstroFix AI window open. Closing this one ends the sharing.
echo.
if defined EMAILS (
  cloudflared tunnel --url http://localhost:8000 --allowed-mail "%EMAILS%"
) else (
  cloudflared tunnel --url http://localhost:8000
)
pause
