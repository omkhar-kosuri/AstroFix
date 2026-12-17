# Running the backend on Azure, around the clock

With this, https://astrofix-ai.vercel.app works even when your laptop is off. The backend runs on a small Azure server paid for by Azure for Students credit.

**What it costs:** a Standard_B2als_v2 server (2 CPUs, 4 GB memory) in Central India is about 18 US dollars a month, plus a few dollars for its disk and address. 100 dollars of credit lasts roughly 4 months. Delete it when you no longer need it (step 6).

**What runs on the server:** Docker builds AstroFix from this GitHub repository. Caddy serves it over HTTPS with a free Let's Encrypt certificate at `https://astrofix-xxxxxx.centralindia.cloudapp.azure.com`. Only the web ports are open: there is no SSH, and you manage it through the Azure CLI. Photos and history are kept on the server's disk through restarts and updates. Photos are limited to 12 megapixels so they fit in 4 GB of memory.

## 1. Activate Azure for Students

Go to <https://azure.microsoft.com/free/students> and sign in with your school email. Students aged 18 or over need no credit card.

## 2. Install the Azure CLI and sign in

```powershell
winget install --exact --id Microsoft.AzureCLI
```

Close PowerShell, open a new window, then:

```powershell
az login
```

A browser opens. Sign in with the same account and pick the **Azure for Students** subscription.

## 3. Make sure the latest code is on GitHub

The server downloads AstroFix from GitHub, so push your changes first:

```powershell
git -C C:\Projects\AstroFix push origin main
```

## 4. Create the server

```powershell
powershell -ExecutionPolicy Bypass -File C:\Projects\AstroFix\scripts\deploy-azure.ps1
```

It takes about 15 minutes. The script:
1. creates the server;
2. waits while it installs Docker and builds AstroFix;
3. checks `https://…/api/health` answers;
4. redeploys the Vercel website to use the new address.

When it prints **Done**, open https://astrofix-ai.vercel.app. The header should say **Server online**. You can now close the laptop's own server (the `start-public.ps1` window).

The address is saved in `deploy/azure/azure-server.txt`.

**If Azure refuses the size or region** (student subscriptions sometimes limit them), try another:

```powershell
powershell -ExecutionPolicy Bypass -File C:\Projects\AstroFix\scripts\deploy-azure.ps1 -Location southindia
```

```powershell
powershell -ExecutionPolicy Bypass -File C:\Projects\AstroFix\scripts\deploy-azure.ps1 -Size Standard_B2s
```

## 5. Update it after changing the code

Push to GitHub, then:

```powershell
powershell -ExecutionPolicy Bypass -File C:\Projects\AstroFix\scripts\deploy-azure.ps1 -Update
```

## 6. Stop all charges

```powershell
powershell -ExecutionPolicy Bypass -File C:\Projects\AstroFix\scripts\deploy-azure.ps1 -Remove
```

This deletes the server, its disk and everything on it, including uploaded photos. To serve the site from your PC again, run `scripts\start-public.ps1`.

## Checking on the server

See what the server did while setting up:

```powershell
az vm run-command invoke -g astrofix-rg -n astrofix --command-id RunShellScript --scripts "tail -n 40 /var/log/cloud-init-output.log" --query "value[0].message" -o tsv
```

See the backend's recent log:

```powershell
az vm run-command invoke -g astrofix-rg -n astrofix --command-id RunShellScript --scripts "cd /opt/astrofix/deploy/azure && docker compose logs --tail 40" --query "value[0].message" -o tsv
```

Track spending at <https://www.microsoftazuresponsorships.com/Balance>.
