<#
Runs the AstroFix backend on this PC and makes it public through a free Cloudflare quick tunnel,
then redeploys the Vercel website so it talks to the new tunnel address.

    powershell -ExecutionPolicy Bypass -File scripts\start-public.ps1

Keep the window open while people use the site; press Ctrl+C to stop everything.
Options: -Site sets the website address allowed to call the backend; -SkipDeploy keeps the current
Vercel build (only useful when the tunnel address has not changed).
#>
param(
    [string]$Site = "https://astrofix-ai.vercel.app",
    [int]$Port = 8000,
    [switch]$SkipDeploy
)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$python = Join-Path $root ".venv\Scripts\python.exe"
$cloudflared = (Get-Command cloudflared -ErrorAction SilentlyContinue).Source
if (-not $cloudflared) { $cloudflared = "${env:ProgramFiles(x86)}\cloudflared\cloudflared.exe" }
if (-not (Test-Path $python)) { throw "No Python environment at $python. Follow the Backend setup section of README.md first." }
if (-not (Test-Path $cloudflared)) { throw "cloudflared is not installed. Run: winget install Cloudflare.cloudflared" }

$logs = Join-Path $root "storage\logs"
New-Item -ItemType Directory -Force $logs | Out-Null
$tunnelLog = Join-Path $logs "tunnel.log"
Remove-Item $tunnelLog -ErrorAction SilentlyContinue

$env:ASTROFIX_ALLOWED_ORIGINS = "$Site,http://localhost:5173,http://127.0.0.1:5173"
# Every request arrives from the tunnel, so count visitors by the address Cloudflare reports.
# Safe because the backend only listens on this PC (127.0.0.1), where only the tunnel reaches it.
$env:ASTROFIX_TRUSTED_PROXY_HEADER = "cf-connecting-ip"
$env:ASTROFIX_API_DOCS = "false"  # no interactive API pages on the public address
$api = $null; $tunnel = $null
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
    while (-not $api.HasExited -and -not $tunnel.HasExited) { Start-Sleep 5 }
    Write-Warning "The backend or the tunnel stopped; see storage\logs."
}
finally {
    foreach ($p in @($tunnel, $api)) { if ($p -and -not $p.HasExited) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue } }
    Write-Host "Stopped."
}
