@echo off
rem Installs what is missing, then starts AstroFix AI at http://localhost:8000
cd /d "%~dp0"
if not exist .venv\ready (
  echo First start: installing. This takes several minutes.
  if not exist .venv\Scripts\python.exe (
    py -3.13 -m venv .venv 2>nul || py -3.12 -m venv .venv 2>nul || python -m venv .venv
  )
  if not exist .venv\Scripts\python.exe (echo Python 3.11 or newer is needed: https://python.org & pause & exit /b 1)
  .venv\Scripts\python -m pip install -r requirements.txt || (echo Installation failed. Check your internet connection and run this again. & pause & exit /b 1)
  echo ok> .venv\ready
)
if not exist frontend\dist\index.html (
  where npm >nul 2>nul || (echo Node.js 20 or newer is needed: https://nodejs.org & pause & exit /b 1)
  echo Building the website.
  pushd frontend
  call npm install || (echo Installation failed. Check your internet connection and run this again. & pause & exit /b 1)
  call npm run build || (pause & exit /b 1)
  popd
)
echo Opening http://localhost:8000 (close this window to stop)
start "" cmd /c "timeout /t 6 >nul & start http://localhost:8000"
.venv\Scripts\python -m uvicorn backend.app.main:app --port 8000
pause
