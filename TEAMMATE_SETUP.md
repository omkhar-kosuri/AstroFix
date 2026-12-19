# AstroFix AI: setting it up on your laptop

These steps are for Windows 10 or 11. Mac notes are at the end.

## 1. Unzip it

1. Right-click `AstroFix-share.zip`, choose **Extract All...**, and extract it to a short path such as `C:\Projects`. You get `C:\Projects\AstroFix`.
2. Don't run anything from inside the zip window. Windows only shows a preview there, and the scripts will fail.
3. Avoid OneDrive and Desktop folders that sync. The install writes thousands of small files, and syncing slows it down or breaks it.

## 2. Install two programs (once)

| Program | Version | Why |
|---|---|---|
| **Python** | 3.13 (3.11 or newer works) | Runs the backend, the image processing and the AI model |
| **Node.js** | LTS, 20.19 or newer | Only needed to change or rebuild the website, or for the offline demo |

The easiest way is to open **PowerShell** and run these two commands:

```powershell
winget install -e --id Python.Python.3.13
```
```powershell
winget install -e --id OpenJS.NodeJS.LTS
```

If you'd rather use the websites: https://www.python.org/downloads/ (**tick "Add python.exe to PATH"** on the first installer screen) and https://nodejs.org (the LTS button).

**Close and reopen PowerShell afterwards** so it can find the new programs. To check them:

```powershell
python --version
```
```powershell
node --version
```

## 3. Run it (the easy way)

Double-click **`start.bat`** in the AstroFix folder.

- The first run creates a private Python environment in `.venv` and downloads all the libraries in `requirements.txt` (about 1 GB, mostly PyTorch). It takes 5 to 15 minutes depending on the internet. Later runs start in seconds.
- When it's ready, the browser opens at **http://localhost:8000**.
- Keep the black window open while you use the app. Close it to stop AstroFix.

That's all you need to use the app.

## 4. Run it by hand (same result, step by step)

Open PowerShell **in the AstroFix folder**: in File Explorer, open the folder, type `powershell` in the address bar and press Enter.

Create the Python environment and install the libraries:

```powershell
python -m venv .venv
```
```powershell
.venv\Scripts\python -m pip install --upgrade pip
```
```powershell
.venv\Scripts\python -m pip install -r requirements.txt
```

Install the website's libraries and build it:

```powershell
npm install --prefix frontend
```
```powershell
npm run build --prefix frontend
```

Start the app, then open http://localhost:8000:

```powershell
.venv\Scripts\python -m uvicorn backend.app.main:app --port 8000
```

Check that everything works (about 91 tests, all should pass):

```powershell
.venv\Scripts\python -m pytest -q
```

## 5. Other ways to run it

- **Working on the website** (it reloads after every save): keep the backend from step 4 running, then in a second PowerShell window run `npm run dev --prefix frontend` and open http://localhost:5173.
- **Presenting with no internet:** double-click `start-offline.bat`. It needs steps 3 or 4 done first, including `npm install`. It opens http://127.0.0.1:4173.
- **API pages:** http://localhost:8000/docs while the backend runs.

## 6. If something goes wrong

| What you see | What to do |
|---|---|
| `python` is not recognized | Python isn't on PATH. Reinstall it with "Add python.exe to PATH" ticked, then reopen PowerShell. |
| `npm` is not recognized | Install Node.js LTS, then reopen PowerShell. |
| "running scripts is disabled on this system" | Run this once: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` |
| The PyTorch install fails or stops halfway | Check the internet connection and run `start.bat` again. It carries on where it stopped. |
| "address already in use" or port 8000 is busy | Another copy is already running. Close its window, or add `--port 8001` and open http://localhost:8001. |
| `start.bat` says it's ready but the page is blank | Wait 10 seconds and refresh. The AI model loads on the first request. |
| Something is broken after an update | Delete the `.venv` folder and run `start.bat` again for a clean install. |

## 7. Mac or Linux

Use `python3` instead of `python`, and `.venv/bin/python` instead of `.venv\Scripts\python`. The `.bat` files are Windows-only, so follow step 4.

## 8. Let an AI assistant set it up for you

If you have Claude Code (or another coding assistant that can run commands), open it in the AstroFix folder and paste this:

```text
Set up the AstroFix AI project in this folder so it runs on my Windows laptop. Don't change any project code.

1. Check whether Python 3.11 or newer and Node.js 20.19 or newer are installed (python --version, node --version).
   If either is missing, tell me and ask before installing it. Use:
   winget install -e --id Python.Python.3.13
   winget install -e --id OpenJS.NodeJS.LTS
2. Create a virtual environment called .venv in this folder, upgrade pip, and install everything in
   requirements.txt into it (.venv\Scripts\python -m pip install -r requirements.txt).
   PyTorch is large (about 1 GB), so run that in the background and tell me when it's done.
3. Install the website's packages and build it: npm install --prefix frontend,
   then npm run build --prefix frontend.
4. Run the tests: .venv\Scripts\python -m pytest -q. All should pass. If any fail, show me the
   error and explain it before changing anything.
5. Start the backend: .venv\Scripts\python -m uvicorn backend.app.main:app --port 8000,
   check that http://localhost:8000/api/health answers, and tell me to open http://localhost:8000.
6. At the end, list what you installed, where it is installed, and any errors or warnings.

README.md and TEAMMATE_SETUP.md in this folder explain the project and the setup.
```
</content>
</invoke>
