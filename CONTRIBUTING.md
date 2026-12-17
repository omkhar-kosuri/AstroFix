# Contributing

Thank you for helping improve AstroFix AI.

## Set up

You need Python 3.11 or newer and Node.js 20 or newer.

```powershell
python -m venv .venv
.venv\Scripts\python -m pip install torch --index-url https://download.pytorch.org/whl/cpu
.venv\Scripts\python -m pip install -r requirements.txt
npm ci --prefix frontend
```

Run the backend and the website in two terminals:

```powershell
.venv\Scripts\python -m uvicorn backend.app.main:app --reload
```
```powershell
npm run dev --prefix frontend
```

The website opens at http://localhost:5173 and sends `/api` calls to the backend on port 8000.

## Before you open a pull request

```powershell
.venv\Scripts\python -m pytest
```
```powershell
npm run build --prefix frontend
```

Both must pass. GitHub runs them again, plus a Docker build, on every pull request.

- Keep each pull request to one change, and explain why in the description.
- Add a test for every bug fix and new behaviour. Test pictures must be simulated, never someone's real photo.
- Corrections must never invent detail. If a change can add or remove a star, the star check in `image_processing/` has to catch it.
- Write interface text in plain, specific words, without exclamation marks.
- Never commit secrets, `.env` files, the `storage/` folder or personal photos.

## Reporting problems

Use the issue templates for bugs and ideas. Report security problems privately, as [SECURITY.md](SECURITY.md) explains.
