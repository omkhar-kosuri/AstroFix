<div align="center">

# AstroFix AI

**Clean the noise. Preserve the universe.**

Cleans and calibrates night-sky photos, then checks star by star that nothing was invented.

[![CI](https://github.com/omkhar-kosuri/AstroFix/actions/workflows/ci.yml/badge.svg)](https://github.com/omkhar-kosuri/AstroFix/actions/workflows/ci.yml)
![Python 3.11+](https://img.shields.io/badge/python-3.11%2B-3776ab)
![React 19](https://img.shields.io/badge/react-19-61dafb)
![FastAPI](https://img.shields.io/badge/api-FastAPI-009688)
![PyTorch](https://img.shields.io/badge/ai-PyTorch-ee4c2c)

[Live demo](https://astrofix-ai.vercel.app) · [API](API_DOCUMENTATION.md) · [Architecture](ARCHITECTURE.md) · [Model](MODEL_DOCUMENTATION.md) · [Security](SECURITY.md) · [Contributing](CONTRIBUTING.md)

Team data docs, Cosmothon 2026, problem statement 3.

</div>

AstroFix AI cleans and calibrates night-sky photos from phones, DSLRs and small telescopes. After every run it compares the result with the original, source by source, and reports anything that appeared or went missing.

| Before | After |
|---|---|
| ![Before](documentation/demo/hubble_before.jpg) | ![After](documentation/demo/hubble_after.jpg) |

*A real NASA/ESA Hubble photo. We added the noise, glow, trail and hot pixels, so the correct answer is known.*

## 1. The problem

Night-sky photos hide faint objects behind grain, city glow, satellite trails and sensor faults. Expert software takes time to learn, and generic AI enhancers can draw in stars that were never there. The goal is a beginner-friendly tool that improves the photo without inventing anything.

## 2. Features

- Upload one JPEG, PNG, TIFF, FITS or camera RAW photo. The original file is never changed.
- Analysis: noise, background glow, satellite trails, hot pixels, uneven lighting, dark corners, histogram.
- Auto Enhance, or individual controls with strength sliders.
- Trail detection that shows each line and its confidence before removal. Uncertain lines are left for you to decide.
- Dark, flat and bias calibration, with a compatibility check on every frame, and stacking of extra light frames.
- Comparison by slider, side by side with synchronised zoom, difference and change map.
- Star check on every result, with the places to inspect marked on the photo.
- Download as PNG, JPEG, 16-bit TIFF or FITS, with an HTML or JSON report.
- History with view, download and delete.

## 3. Technology

| Part | Tools |
|---|---|
| Website | React, TypeScript, Vite, Tailwind CSS, Framer Motion, Lucide, Recharts |
| API | FastAPI, Pydantic, SQLAlchemy, SQLite |
| Imaging | NumPy, OpenCV, SciPy, scikit-image, Astropy, RawPy, tifffile |
| AI | PyTorch (DnCNN, optional U-Net) |

## 4. Architecture

```
Website (frontend/) -> API (backend/) -> Processing engine (image_processing/, calibration/)
                          |                        |
                    SQLite + files           AI model (ai_models/)
```

Details are in [ARCHITECTURE.md](ARCHITECTURE.md).

```
frontend/          website
backend/           API, database, job queue
image_processing/  reading files, analysis, corrections, star check
calibration/       dark, flat, bias and stacking
ai_models/         networks, inference, trained weights
training/          training and evaluation
dataset/           simulator, samples, loader, place for your own data
tests/             automated tests
scripts/           rebuild the demo images and the presentation
documentation/     demo images, demo script
```

## 5. Installation

You need Python 3.11 or newer and Node.js 20 or newer. The shared ZIP already contains the built website, so it needs only Python.

**Quickest way on Windows:** double-click `start.bat`. The first run installs everything (several minutes, about 1 GB), builds the website and opens it at http://localhost:8000.

## 6. Website setup

```powershell
cd frontend
```
```powershell
npm install
```
```powershell
npm run dev
```

Open http://localhost:5173. The development server forwards API calls to port 8000, so start the backend too.

## 7. Backend setup

```powershell
python -m venv .venv
```
```powershell
.venv\Scripts\python -m pip install -r requirements.txt
```
```powershell
.venv\Scripts\python -m uvicorn backend.app.main:app --port 8000
```

On macOS or Linux use `.venv/bin/python`. Interactive API documentation is at http://localhost:8000/docs. After `npm run build --prefix frontend`, the backend also serves the website itself at http://localhost:8000.

All settings have defaults. To change one, copy `.env.example` to `.env`.

## 8. AI model

The trained network is included (`ai_models/weights/denoiser.pt`, about 60 thousand parameters), so nothing needs downloading. If the file is missing, the app shows the model as not trained and uses classical methods instead. See [MODEL_DOCUMENTATION.md](MODEL_DOCUMENTATION.md).

## 9. Dataset

The included model was trained only on simulated skies. [dataset/README.md](dataset/README.md) explains where to put the organisers' photos, with or without clean versions.

For testing there is a simulated benchmark of 15 cases with known correct answers (`python -m dataset.benchmark run`) and a set of real public FITS and camera RAW files (`python -m dataset.real download` then `check`). Both are described in [dataset/README.md](dataset/README.md#test-datasets).

## 10. Training

```powershell
.venv\Scripts\python -m training.train --mode simulated --epochs 25
```

Use `--mode paired` for noisy and clean pairs, or `--mode noisy-only` for noisy photos alone. Training replaces the weights and scores the new model on an untouched test set. Restart the backend afterwards.

## 11. API

See [API_DOCUMENTATION.md](API_DOCUMENTATION.md), or `/docs` while the backend runs.

## 12. Testing

```powershell
.venv\Scripts\python -m pytest
```
```powershell
npm run build --prefix frontend
```

What is covered, and the results, are in [TESTING.md](TESTING.md).

## 13. Deployment

**Backend (Render):** `render.yaml` and `Dockerfile` are ready. Create a Blueprint from the repository, then set `ASTROFIX_ALLOWED_ORIGINS` to the website's address. A 12-megapixel photo used 2 GB of memory at its peak, so a free 512 MB instance is too small and a 2 GB one is the bare minimum.

**Website (Vercel):** import the repository, set the root directory to `frontend`, and set `VITE_API_URL` to the backend's address.

The Docker image also contains the website, so one container can serve both.

The Vercel website is live at https://astrofix-ai.vercel.app. The Render and Docker files have not been tried on those services yet.

**Before making it public:** the app has no accounts. Each browser only sees and deletes its own photos, but anyone with a photo's link can open it. Read [SECURITY.md](SECURITY.md) for what is protected and how.

**Hugging Face Spaces:** the `Dockerfile` works there too. A Space needs this block at the very top of its own `README.md`: `title: AstroFix AI`, `sdk: docker` and `app_port: 8000`, between two `---` lines.

**Free temporary address:** install Cloudflare's tool with `winget install --id Cloudflare.cloudflared`, then double-click `share.bat`. It shares the copy running on your laptop at a random `trycloudflare.com` address, optionally only with the email addresses you enter. The address changes each time and works only while the laptop is on.

**Vercel website + backend on Azure (always on):** with an Azure for Students subscription, `scripts\deploy-azure.ps1` creates a small server that runs the backend around the clock over HTTPS and points the website at it. Step by step: [deploy/azure/README.md](deploy/azure/README.md).

**Vercel website + backend on this PC (free):** double-click `start-public.bat` (or run `powershell -ExecutionPolicy Bypass -File scripts\start-public.ps1`). It starts the backend, opens a `trycloudflare.com` tunnel to it, and redeploys the Vercel website (`vercel` CLI, logged in and linked in `frontend/`) with `VITE_API_URL` set to the tunnel, so https://astrofix-ai.vercel.app works while the window stays open. Run it again after a restart: the tunnel address changes each time. Logs go to `storage/logs/`. Some networks, such as college networks, block `trycloudflare.com`; if the window keeps printing "cloudflared stopped", connect the PC to a phone hotspot.

**Presenting from this PC (no internet):** double-click `start-offline.bat` (or run `powershell -ExecutionPolicy Bypass -File scripts\start-offline.ps1`). It builds the website, serves it at http://127.0.0.1:4173 and opens it, so photos load instantly and a slow or blocked network does not matter. It reuses a backend that is already running, so the live website and this offline copy can run together: start `start-public.bat` first, because it stops when another backend already holds port 8000. Photos added here belong to this address in this browser; "Try a sample" fills it in seconds.

## 14. Security and privacy

- Each browser gets a random, anonymous visitor key, so visitors only see and delete their own photos.
- Rate limits per visitor protect the processing queue: 30 uploads or runs a minute by default.
- Strict security headers on the website and the API, including a Content Security Policy.
- No analytics, advertising or third-party scripts.

The details, the settings and the known limits are in [SECURITY.md](SECURITY.md).

## 15. Known limitations

- A 12-megapixel photo takes about 30 seconds on a laptop processor with the network, or 20 with the starlet method. Larger photos take longer and need more memory.
- The network was trained on simulated skies. On simulated tests it clearly beats the classical methods; on a real Hubble photo with added noise it only matches them.
- Tested on one exposure from each of the 24 targets in the organisers' dataset (real colour-camera FITS with master calibration frames); see [dataset/README.md](dataset/README.md#the-cosmothon-2026-dataset). The noise model has not been retrained on it yet. RAW reading has been checked with real Canon, Nikon and Sony files (daytime test photos), but not yet with real night-sky RAWs.
- The star check is a consistency check, not scientific proof. It cannot judge anything fainter than about five times the noise.
- Photos with trees, buildings or mountains are treated as if they were all sky.
- Background removal can dim a nebula that fills the whole frame.
- Lines that run exactly along the sensor's rows or columns are always marked uncertain, because sensor banding looks the same.
- HEIC photos must be exported as JPEG first.
- There is no separate tool for lens sharpness or star shape.

## 16. Credits

Hubble Extreme Deep Field image: NASA, ESA. The copy used here ships with scikit-image. Other samples are simulated by this project and labelled that way in the app.

The full list of data, papers, libraries, services, AI tools and design sources, with links, is in [REFERENCES.md](REFERENCES.md). The live demo script is in [documentation/DEMO.md](documentation/DEMO.md).
