<#
Runs the AstroFix backend on this PC and makes it public through a free Cloudflare quick tunnel,
then redeploys the Vercel website so it talks to the new tunnel address.

    powershell -ExecutionPolicy Bypass -File scripts\start-public.ps1

Keep the window open while people use the site; press Ctrl+C or close the window to stop everything.
If the backend or the tunnel stops, or the public address stops answering for 3 minutes (for example
after Wi-Fi drops or the PC wakes from sleep), everything restarts on its own with a new address.
Options: -Site sets the website address allowed to call the backend; -SkipDeploy keeps the current
Vercel build (only useful when the tunnel address has not changed); -NoRestart stops after one run.
#>
param(
    [string]$Site = "https://astrofix-ai.vercel.app",
    [int]$Port = 8000,
    [switch]$SkipDeploy,
    [switch]$NoRestart
)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$python = Join-Path $root ".venv\Scripts\python.exe"
$cloudflared = (Get-Command cloudflared -ErrorAction SilentlyContinue).Source
if (-not $cloudflared) { $cloudflared = "${env:ProgramFiles(x86)}\cloudflared\cloudflared.exe" }
if (-not (Test-Path $python)) { throw "No Python environment at $python. Follow the Backend setup section of README.md first." }
if (-not (Test-Path $cloudflared)) { throw "cloudflared is not installed. Run: winget install Cloudflare.cloudflared" }

try { $running = (Invoke-RestMethod "http://127.0.0.1:$Port/api/health" -TimeoutSec 3).status -eq "ok" } catch { $running = $false }
if ($running) {
    Write-Host "AstroFix is already running in another window on port $Port. Nothing to do; this window can be closed." -ForegroundColor Yellow
    exit 0
}

$logs = Join-Path $root "storage\logs"
New-Item -ItemType Directory -Force $logs | Out-Null
$tunnelLog = Join-Path $logs "tunnel.log"

$env:ASTROFIX_ALLOWED_ORIGINS = "$Site,http://localhost:5173,http://127.0.0.1:5173"
# Every request arrives from the tunnel, so count visitors by the address Cloudflare reports.
# Safe because the backend only listens on this PC (127.0.0.1), where only the tunnel reaches it.
$env:ASTROFIX_TRUSTED_PROXY_HEADER = "cf-connecting-ip"
$env:ASTROFIX_API_DOCS = "false"  # no interactive API pages on the public address
function Start-Once {
$api = $null; $tunnel = $null
Remove-Item $tunnelLog -ErrorAction SilentlyContinue
try {
    Write-Host "Starting the backend on port $Port..."
    $api = Start-Process $python -ArgumentList "-m", "uvicorn", "backend.app.main:app", "--host", "127.0.0.1", "--port", $Port, "--no-server-header" `
        -WorkingDirectory $root -NoNewWindow -PassThru `
        -RedirectStandardOutput (Join-Path $logs "api.out.log") -RedirectStandardError (Join-Path $logs "api.err.log")
    $ok = $false
    for ($i = 0; $i -lt 90 -and -not $ok; $i++) {
        Start-Sleep 1
        if ($api.HasExited) { throw "The backend stopped. See storage\logs\api.err.log" }
        try { $ok = (Invoke-RestMethod "http://127.0.0.1:$Port/api/health" -TimeoutSec 2).status -eq "ok" } catch {}
    }
    if (-not $ok) { throw "The backend did not answer within 90 seconds. See storage\logs\api.err.log" }
    Write-Host "Backend is up."

    Write-Host "Opening the Cloudflare tunnel..."
    $tunnel = Start-Process $cloudflared -ArgumentList "tunnel", "--no-autoupdate", "--url", "http://127.0.0.1:$Port", "--logfile", $tunnelLog `
        -NoNewWindow -PassThru -RedirectStandardOutput (Join-Path $logs "tunnel.out.log") -RedirectStandardError (Join-Path $logs "tunnel.err.log")
    $url = $null
    for ($i = 0; $i -lt 60 -and -not $url; $i++) {
        Start-Sleep 1
        if ($tunnel.HasExited) { throw "cloudflared stopped. See storage\logs\tunnel.err.log" }
        $m = Select-String -Path $tunnelLog -Pattern "https://[a-z0-9-]+\.trycloudflare\.com" -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($m) { $url = $m.Matches[0].Value }
    }
    if (-not $url) { throw "No tunnel address after 60 seconds. See storage\logs\tunnel.err.log" }
    $ok = $false
    for ($i = 0; $i -lt 30 -and -not $ok; $i++) {
        try { $ok = (Invoke-RestMethod "$url/api/health" -TimeoutSec 5).status -eq "ok" } catch { Start-Sleep 2 }
    }
    if (-not $ok) { Write-Warning "The tunnel address is not answering yet; it can take a minute to spread." }
    Write-Host "Public backend: $url"

    if (-not $SkipDeploy) {
        Write-Host "Redeploying $Site so it uses this backend (about a minute)..."
        Push-Location (Join-Path $root "frontend")
        # Input from NUL stops the Vercel CLI from pausing on interactive questions.
        try { cmd /c "npx --yes vercel deploy --prod --yes --build-env VITE_API_URL=$url < NUL" | Out-Host }
        finally { Pop-Location }
        if ($LASTEXITCODE -ne 0) { throw "Vercel deploy failed." }
    }

    Write-Host ""
    Write-Host "AstroFix is live at $Site (backend $url)."
    Write-Host "Keep this window open. Press Ctrl+C to stop."
    # Watch the processes, and check once a minute that the public address still answers.
    $failures = 0; $tick = 0
    while (-not $api.HasExited -and -not $tunnel.HasExited) {
        Start-Sleep 5
        if ((++$tick % 12) -ne 0) { continue }
        try { $ok = (Invoke-RestMethod "$url/api/health" -TimeoutSec 15).status -eq "ok" } catch { $ok = $false }
        if ($ok) { $failures = 0 } else { $failures++; Write-Warning "$(Get-Date -Format T) The public address did not answer ($failures of 3)." }
        if ($failures -ge 3) { break }
    }
    Write-Warning "$(Get-Date -Format T) The backend or the tunnel stopped working; see storage\logs."
}
finally {
    foreach ($p in @($tunnel, $api)) { if ($p -and -not $p.HasExited) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue } }
    Write-Host "Stopped."
}
}

while ($true) {
    try { Start-Once } catch { Write-Warning "$(Get-Date -Format T) $($_.Exception.Message)" }
    if ($NoRestart) { break }
    Write-Host "Restarting in 20 seconds (press Ctrl+C to stop)..."
    Start-Sleep 20
}
