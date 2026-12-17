# API

Base address: `http://localhost:8000/api`. Try every call at `http://localhost:8000/docs`.

Errors always look like `{"detail": "A sentence a person can read."}`. Common codes: 403 not yours, 404 not found, 409 not ready, 413 too large, 422 not valid, 429 too many requests (see `Retry-After`).

**Visitor key.** Send `X-AstroFix-Client: <32 lowercase hex characters>` with every call. The website makes one up per browser. Lists (`/images`, `/history`, `/stats`) only include photos uploaded with your key and are empty without one, and only that key can delete them. Anything else works with just the id. See [SECURITY.md](SECURITY.md).

## System

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Is the service running? |
| GET | `/formats` | Accepted files, limits and samples |
| GET | `/models` | Noise reduction methods and whether each is ready |
| GET | `/stats` | Totals for the dashboard |

## Photos

| Method | Path | Purpose |
|---|---|---|
| POST | `/images` | Upload a photo. Form fields: `file`, `camera_type` (`mobile`, `dslr`, `telescope`) |
| GET | `/images` | List photos |
| POST | `/images/samples/{name}` | Load a sample: `hubble`, `camera`, `phone` |
| GET, DELETE | `/images/{id}` | Details, or delete with all frames and results |
| GET | `/images/{id}/preview` | JPEG for the screen. `stretch` (`auto`, `on`, `off`), `size` |
| GET | `/images/{id}/original` | The untouched file |
| POST | `/images/{id}/frames` | Add frames. Form fields: `kind` (`light`, `dark`, `flat`, `bias`), `files` |
| DELETE | `/images/{id}/frames/{frame_id}` | Remove a frame |
| POST | `/images/{id}/analysis` | Measure the photo. `refresh=true` measures again |
| POST | `/images/{id}/satellites/detect` | Find trails without changing anything |

## Processing

Each call returns a job straight away (code 202). Ask `GET /jobs/{id}` until `status` is `done` or `failed`.

| Method | Path | Body |
|---|---|---|
| POST | `/images/{id}/process` | Any mix of corrections, or `{"auto": true}` |
| POST | `/images/{id}/noise-reduction` | `strength`, `method` (`starlet`, `nlm`, `bilateral`, `dncnn`) |
| POST | `/images/{id}/background-correction` | `strength`, `darken`, `neutralise` |
| POST | `/images/{id}/satellites/remove` | `trail_ids`, `method` (`subtract`, `inpaint`) |
| POST | `/images/{id}/calibration` | `dark`, `flat`, `bias` |

Strengths run from 0 to 1. Fields for `/process`: `noise`, `noise_strength`, `noise_method`, `background`, `background_strength`, `background_darken`, `background_neutralise`, `satellites`, `satellite_ids`, `satellite_method`, `hot_pixels`, `hot_pixel_strength`, `dark`, `flat`, `bias`, `stack`.

## Results

| Method | Path | Purpose |
|---|---|---|
| GET | `/jobs/{id}` | Progress, log and result |
| GET | `/jobs/{id}/preview` | `view` is `result`, `original`, `difference` or `changes` |
| GET | `/jobs/{id}/comparison` | Numbers comparing original and result |
| GET | `/jobs/{id}/validation` | The star check |
| POST | `/jobs/{id}/reference` | Score against a trusted clean picture (form field `file`) |
| GET | `/jobs/{id}/download` | `format` (`png`, `jpeg`, `tiff`, `fits`), `stretched` |
| GET | `/jobs/{id}/report` | `format` (`html`, `json`) |
| GET, DELETE | `/history` | List, or delete all finished results |
| DELETE | `/history/{id}` | Delete one result. The photo is kept |

## Example

```bash
curl -F "file=@sky.jpg" -F "camera_type=mobile" http://localhost:8000/api/images
curl -X POST -H "Content-Type: application/json" -d '{"auto": true}' http://localhost:8000/api/images/IMAGE_ID/process
curl http://localhost:8000/api/jobs/JOB_ID
curl -OJ "http://localhost:8000/api/jobs/JOB_ID/download?format=png"
```
