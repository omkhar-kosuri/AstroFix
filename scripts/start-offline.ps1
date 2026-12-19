<#
Runs AstroFix entirely on this PC, with no internet and no tunnel: the fastest and safest way to present it.
Builds the website, serves it at http://127.0.0.1:4173 and opens it in the default browser.

    powershell -ExecutionPolicy Bypass -File scripts\start-offline.ps1

Keep the window open while presenting; press Ctrl+C or close the window to stop.
If start-public.ps1 is already running, its backend is reused, so the live website and this offline copy
work at the same time. To have both, start start-public.ps1 first: it stops if another backend already
holds port 8000.
Photos added here belong to this address in this browser. Use "Try a sample" to start.
Options: -Port sets the website's port; -NoBrowser does not open the browser.
#>
param(
    [int]$Port = 4173,
    [switch]$NoBrowser
)
$ErrorActionPreference = "Stop"
$ApiPort = 8000  # the website's /api requests are passed to this port (frontend/vite.config.ts)
$root = Split-Path -Parent $PSScriptRoot
$python = Join-Path $root ".venv\Scripts\python.exe"
$frontend = Join-Path $root "frontend"
$vite = Join-Path $frontend "node_modules\.bin\vite.cmd"
$site = Join-Path $root "storage\offline-site"
$logs = Join-Path $root "storage\logs"
$address = "http://127.0.0.1:$Port"
if (-not (Test-Path $python)) { throw "No Python environment at $python. Follow the Backend setup section of README.md first." }
if (-not (Test-Path $vite)) { throw "The website's packages are missing. Run: cd frontend; npm install" }
New-Item -ItemType Directory -Force $logs | Out-Null

function Test-Answer([string]$url) {
    try { return (Invoke-WebRequest $url -UseBasicParsing -TimeoutSec 3).StatusCode -eq 200 } catch { return $false }
}

if (Test-Answer "$address/api/health") {
    Write-Host "The offline copy is already running in another window. Opening it." -ForegroundColor Yellow
    if (-not $NoBrowser) { Start-Process "$address/" }
    exit 0
}

$api = $null; $web = $null
try {
    # 1. The backend: reuse one that is already running (for example from start-public.ps1), otherwise start one.
    if (Test-Answer "http://127.0.0.1:$ApiPort/api/health") {
        Write-Host "Using the backend already running on port $ApiPort."
    } else {
        Write-Host "Starting the backend on port $ApiPort..."
        $api = Start-Process $python -ArgumentList "-m", "uvicorn", "backend.app.main:app", "--host", "127.0.0.1", "--port", $ApiPort, "--no-server-header" `
            -WorkingDirectory $root -NoNewWindow -PassThru `
            -RedirectStandardOutput (Join-Path $logs "offline-api.out.log") -RedirectStandardError (Join-Path $logs "offline-api.err.log")
        $ok = $false
        for ($i = 0; $i -lt 90 -and -not $ok; $i++) {
            Start-Sleep 1
            if ($api.HasExited) { throw "The backend stopped. See storage\logs\offline-api.err.log" }
            $ok = Test-Answer "http://127.0.0.1:$ApiPort/api/health"
        }
        if (-not $ok) { throw "The backend did not answer within 90 seconds. See storage\logs\offline-api.err.log" }
        Write-Host "Backend is up."
    }

    # 2. The website: a copy that asks this PC for everything (a few seconds to build), served on $Port.
    Write-Host "Building the offline website..."
    Remove-Item Env:VITE_API_URL -ErrorAction SilentlyContinue  # empty means "this address", never the tunnel
    Push-Location $frontend
    try { & $vite build --outDir $site --emptyOutDir --logLevel warn } finally { Pop-Location }
    if ($LASTEXITCODE -ne 0) { throw "The website build failed." }

    Write-Host "Starting the website..."
    $web = Start-Process $vite -ArgumentList "preview", "--outDir", "`"$site`"", "--host", "127.0.0.1", "--port", $Port, "--strictPort" `
        -WorkingDirectory $frontend -NoNewWindow -PassThru `
        -RedirectStandardOutput (Join-Path $logs "offline-web.out.log") -RedirectStandardError (Join-Path $logs "offline-web.err.log")
    $ok = $false
    for ($i = 0; $i -lt 30 -and -not $ok; $i++) {
        Start-Sleep 1
        if ($web.HasExited) { throw "The website stopped. Is port $Port in use? See storage\logs\offline-web.err.log" }
        $ok = Test-Answer "$address/api/health"
    }
    if (-not $ok) { throw "The website did not answer within 30 seconds. See storage\logs\offline-web.err.log" }

    Write-Host ""
    Write-Host "AstroFix is running on this PC at $address" -ForegroundColor Green
    Write-Host "No internet needed. Keep this window open; press Ctrl+C to stop."
    if (-not $NoBrowser) { Start-Process "$address/" }
    while ($true) {
        Start-Sleep 3
        if ($web.HasExited) { throw "The website stopped. See storage\logs\offline-web.err.log" }
        if ($api -and $api.HasExited) { throw "The backend stopped. See storage\logs\offline-api.err.log" }
    }
}
finally {
    # vite.cmd runs node under cmd.exe, so stop the whole process tree.
    foreach ($p in @($web, $api)) {
        if ($p -and -not $p.HasExited) { & taskkill.exe /PID $p.Id /T /F 2>&1 | Out-Null }
    }
    Write-Host "Stopped."
}
