# Architecture

## Path of a photo

1. The website checks the file's type and size, then uploads it.
2. The API checks the content (not only the extension), fully decodes it, and stores the original under a random name. Broken files are deleted and refused with a reason.
3. Analysis measures the photo and recommends corrections. It is stored, so it runs once per photo.
4. A processing request becomes a job in the database. A worker thread runs it and writes its progress; the website asks for the status twice a second.
5. The result is saved at full precision, separately from the original, together with a validation report.

## Order of corrections

The order matters, and it is fixed in `image_processing/pipeline.py`.

| Step | Why here |
|---|---|
| 1. Dark, bias, flat | Sensor effects must be undone before anything else changes the values |
| 2. Stacking | Photos are aligned after calibration, then averaged with outlier rejection |
| 3. Hot pixels | Before any step that could smear them |
| 4. Satellite trails | Before the glow model, which a trail would bend |
| 5. Background glow | Smooth surface fitted to sky only, protecting extended structure |
| 6. Noise | Last, when the measured noise is the real remaining noise |
| 7. Star check | Compares the result with the original |

## Methods

- **Noise level:** robust deviation of a high-pass filtered image, so stars do not count as noise.
- **Glow:** sky tiles with stars masked, then a robust low-order polynomial. Tiles well above the surface are treated as possible nebulosity and left out.
- **Trails:** lines found in a star-suppressed image, then scored for length, continuity and evenness. Removal subtracts the trail's own brightness profile, so stars beneath it remain.
- **Hot pixels:** a star's light spreads over several pixels because of the optics; a faulty pixel stands alone.
- **Calibration:** `(L - D) / normalised(F - B)`, using the median of each set of frames.

## Safeguards against invented detail

1. The network predicts noise, which is then subtracted. It never produces the picture itself.
2. No pixel may change by more than three times the measured noise.
3. Sources are detected before and after. Where noise reduction created or faded one, the original pixels are put back.
4. The final check covers the whole pipeline and lists what still differs.

## Database

| Table | Holds |
|---|---|
| `uploaded_images` | Photo details and a relative file name |
| `calibration_frames` | Frames, whether they are usable, and why not |
| `analysis_results` | One report per photo |
| `processing_configurations` | Settings of each run |
| `processing_history` | Status, progress, log and timing |
| `processed_images` | Result file and validation |
| `model_information` | Methods and their real status |

Pictures are files in `storage/`. SQLite is the default. `ASTROFIX_DATABASE_URL` accepts other SQLAlchemy addresses, but only SQLite has been tested.

## Security

- File names from users are never used as paths. Stored names are random.
- Uploads are limited by size, pixel count and number of frames, and decoded before they are accepted.
- Errors shown to users contain no server paths or internal details. Full errors go to the server log.
- Only the website addresses in `ASTROFIX_ALLOWED_ORIGINS` may call the API from a browser.
- There are no accounts. Add them before any public use with private photos.

## Choices

- **SQLite and a thread instead of Postgres and Redis:** one command starts everything, which suits a demonstration. Jobs run one at a time to keep memory predictable. Use a single server process.
- **A small network:** it runs on a laptop processor in seconds.
- **Subtracting trails instead of painting over them:** painting would hide the stars beneath. Painting is still offered for saturated trails.
