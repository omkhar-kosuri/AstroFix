<#
.SYNOPSIS
  Runs the AstroFix backend around the clock on an Azure server, then points the website at it.

.DESCRIPTION
  Needs the Azure CLI, signed in (az login), with an Azure for Students subscription.
  Creates one Linux server (2 CPUs, 4 GB memory) that installs Docker, downloads AstroFix from GitHub,
  and serves it over HTTPS with a free certificate. Only the web ports (80 and 443) are opened.

  This spends Azure credit while the server exists, about 25 US dollars a month with the defaults.
  Remove everything with:  .\scripts\deploy-azure.ps1 -Remove

.EXAMPLE
  .\scripts\deploy-azure.ps1
  .\scripts\deploy-azure.ps1 -Location southindia
  .\scripts\deploy-azure.ps1 -Update     # get the latest code from GitHub onto the server
  .\scripts\deploy-azure.ps1 -Remove     # delete the server and stop all charges
#>
param(
    [string]$Location = "centralindia",
    [string]$Size = "Standard_B2als_v2",
    [string]$ResourceGroup = "astrofix-rg",
    [string]$VmName = "astrofix",
    [string]$Site = "https://astrofix-ai.vercel.app",
    [switch]$Update,
    [switch]$Remove,
    [switch]$SkipWebsite
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$StateFile = Join-Path $Root "deploy\azure\azure-server.txt"

function Step($text) { Write-Host ""; Write-Host "== $text" -ForegroundColor Cyan }
function Fail($text) { Write-Host $text -ForegroundColor Red; exit 1 }

if (-not (Get-Command az -ErrorAction SilentlyContinue)) {
    Fail "The Azure CLI is not installed. Install it with:  winget install --exact --id Microsoft.AzureCLI  then open a new PowerShell window and run:  az login"
}
$account = az account show --query "{name:name, user:user.name}" -o json 2>$null | ConvertFrom-Json
if (-not $account) { Fail "Sign in to Azure first:  az login" }
Write-Host "Azure subscription: $($account.name)"

if ($Remove) {
    Step "Deleting resource group $ResourceGroup and everything in it"
    az group delete --name $ResourceGroup --yes --no-wait
    if (Test-Path $StateFile) { Remove-Item $StateFile }
    Write-Host "Deletion started. It finishes in a few minutes; charges stop then."
    Write-Host "The website still points at the old address. Run scripts\start-public.ps1 to serve it from this PC again."
    exit 0
}

if ($Update) {
    Step "Updating the server from GitHub (takes a few minutes)"
    az vm run-command invoke --resource-group $ResourceGroup --name $VmName --command-id RunShellScript `
        --scripts "sh /opt/astrofix/deploy/azure/update.sh" --query "value[0].message" -o tsv
    exit 0
}

# A random label keeps the address unique: <label>.<region>.cloudapp.azure.com
$label = "astrofix-" + -join ((48..57) + (97..102) | Get-Random -Count 6 | ForEach-Object { [char]$_ })
$domain = "$label.$Location.cloudapp.azure.com"

Step "Creating resource group $ResourceGroup in $Location"
az group create --name $ResourceGroup --location $Location -o none

$init = (Get-Content (Join-Path $Root "deploy\azure\cloud-init.yaml") -Raw).Replace("__DOMAIN__", $domain).Replace("__ORIGINS__", $Site)
$initFile = Join-Path ([System.IO.Path]::GetTempPath()) "astrofix-cloud-init.yaml"
[System.IO.File]::WriteAllText($initFile, ($init -replace "`r`n", "`n"))

Step "Creating the server ($Size, Ubuntu 24.04). About 2 minutes."
az vm create `
    --resource-group $ResourceGroup --name $VmName --location $Location `
    --image Ubuntu2404 --size $Size `
    --admin-username astrofix --generate-ssh-keys `
    --public-ip-sku Standard --public-ip-address-dns-name $label `
    --os-disk-size-gb 30 --storage-sku StandardSSD_LRS `
    --nsg-rule NONE `
    --custom-data $initFile -o none
if ($LASTEXITCODE -ne 0) {
    Fail "Azure could not create the server. If it says the size or region is not allowed for your subscription, try:  .\scripts\deploy-azure.ps1 -Location southindia   or   -Size Standard_B2s"
}
Remove-Item $initFile

Step "Opening only the web ports (80 and 443)"
az vm open-port --resource-group $ResourceGroup --name $VmName --port "80,443" --priority 900 -o none

Set-Content -Path $StateFile -Value "https://$domain"
Write-Host "Server address: https://$domain"

Step "Waiting for the server to install and build AstroFix (usually 10 to 15 minutes)"
$deadline = (Get-Date).AddMinutes(30)
$up = $false
while ((Get-Date) -lt $deadline) {
    try {
        $r = Invoke-RestMethod -Uri "https://$domain/api/health" -TimeoutSec 10
        if ($r.status -eq "ok") { $up = $true; break }
    } catch { }
    Write-Host -NoNewline "."
    Start-Sleep -Seconds 20
}
Write-Host ""
if (-not $up) {
    Write-Host "The server is not answering yet. See its progress with:" -ForegroundColor Yellow
    Write-Host "  az vm run-command invoke -g $ResourceGroup -n $VmName --command-id RunShellScript --scripts 'tail -n 30 /var/log/cloud-init-output.log' --query value[0].message -o tsv"
    Write-Host "When https://$domain/api/health answers, point the website at it with:"
    Write-Host "  cd frontend; npx vercel deploy --prod --build-env VITE_API_URL=https://$domain"
    exit 1
}
Write-Host "Backend is up at https://$domain" -ForegroundColor Green

if (-not $SkipWebsite) {
    Step "Pointing $Site at the Azure server"
    Push-Location (Join-Path $Root "frontend")
    try { cmd /c "npx --yes vercel deploy --prod --yes --build-env VITE_API_URL=https://$domain < NUL" | Out-Host }
    finally { Pop-Location }
}

Step "Done"
Write-Host "Website: $Site"
Write-Host "Backend: https://$domain  (runs around the clock; your PC can be off)"
Write-Host "Update it after pushing to GitHub:  .\scripts\deploy-azure.ps1 -Update"
Write-Host "Stop all charges:                   .\scripts\deploy-azure.ps1 -Remove"
