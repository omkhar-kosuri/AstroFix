# Testing

```powershell
.venv\Scripts\python -m pytest
```

**Latest result: 111 passed, 0 failed** (18 December 2026, Windows 11). All test pictures are simulated; the organisers' real data is checked separately (see dataset/README.md). GitHub runs the same tests, the website build and a Docker build on every push.

| File | Covers |
|---|---|
| `test_io.py` | Every format, bit depth, damaged and oversized files, a generated RAW file, colour-camera FITS mosaics in all four Bayer layouts |
| `test_processing.py` | Noise, glow, trails, hot pixels, star check, invented and lost stars |
| `test_calibration.py` | Formulas, frames that do not match, missing frames, alignment, stacking |
| `test_api.py` | Upload to download, errors, deletion, reports, simultaneous requests |
| `test_model.py` | Network shapes, missing weights, safeguards, data splits without leakage |
| `test_security.py` | Visitors only see and delete their own photos, rate limits, proxy addresses, security headers, CORS |
| `test_benchmark.py` | Benchmark cases are identical on every build, scoring finds trails and improves the picture |

## Benchmark

`python -m dataset.benchmark run` scores the whole pipeline on 15 simulated cases with known answers. The latest table is in [dataset/README.md](dataset/README.md#test-datasets).

## Checked by hand in the browser

On 12 December 2026, with the real backend, at 1440, 1280 and 375 pixels wide:

- A wrong file type and a damaged file are refused with a reason.
- Upload, analysis, Auto Enhance, results, comparison, history and delete for a JPEG.
- The DSLR sample with 15 calibration frames, using the individual controls.
- All four download formats and both report formats arrive with the right type.
- No page scrolls sideways on a phone.

This found and fixed four faults that the automated tests had missed: an error when two requests analysed the same photo at once, a crash in new Chrome versions, times shown in the wrong time zone, and a menu covering the logo on phones.

## Speed and memory

A simulated 12-megapixel JPEG on a laptop processor, without calibration frames:

| Step | Time |
|---|---|
| Analysis | 4.5 s |
| Auto settings with the starlet method | 15.6 s |
| Auto settings with the network | 26.5 s |

Peak memory was 2.0 GB.

## Not tested

- Photos from the organisers' dataset.
- RAW files from a real camera.
- Safari, Firefox and physical phones.
- Render, Vercel and Docker.
- Many people using it at once.
