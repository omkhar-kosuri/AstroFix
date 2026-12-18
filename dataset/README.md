# Adding your own photos

Put files in `dataset/raw/`. This folder is ignored by Git, so large photos are not uploaded by accident.

## Noisy and clean versions of the same view

```
dataset/raw/paired/noisy/orion/001.fits
dataset/raw/paired/clean/orion/001.fits
```

Names and sub-folders must match; the extension may differ. Both must have the same size and alignment. Then train with `--mode paired`.

## Noisy photos only

```
dataset/raw/noisy/orion/001.fits
dataset/raw/noisy/milky_way/001.fits
```

Train with `--mode noisy-only`.

## Rules the loader follows

- **Put each target or night in its own sub-folder.** Photos in one folder stay together in training, validation or test, so the test is fair. Without folders, `orion_001` and `orion_002` count as one group.
- At least three groups are needed.
- Exact duplicates are skipped.
- Large photos are cropped, never resized, because resizing changes the noise.
- Use original files. Photos that were already cleaned teach the model the wrong thing.

Check the licence of any photo you add, and never present simulated skies as real ones.

## Built-in simulated data

`simulate.py` creates skies with a known correct answer. `samples.py` builds the three samples in the app. Nothing needs downloading.

## Test datasets

### Simulated benchmark (correct answer known)

```
python -m dataset.benchmark build                    # 15 cases, about 130 MB, in dataset/benchmark/
python -m dataset.benchmark run                      # process and score every case
python -m dataset.benchmark run --only trail_faint --method starlet
```

Each case is made from a fixed seed, so every machine gets identical files and nothing needs committing. A case folder holds the input in a realistic format (PNG, JPEG, 16-bit TIFF or FITS), any dark, flat, bias or extra light frames, the noise-free `truth.fits`, and `case.json` listing every fault that was added and where.

The cases cover a near-clean control, pure noise (any star in the result was invented), heavy noise, a phone photo under city glow, bright, faint and crossing satellite trails, 1,500 hot pixels, a crowded star field, a large nebula, a monochrome telescope frame, every fault at once, a full calibration session and five shifted exposures to stack.

**Everything is simulated except `hubble_real`, which adds simulated faults to a real NASA/ESA Hubble photo.** Never present these files as real observations.

The scorer reports PSNR and SSIM against the truth, trails found and invented, hot-pixel recall, and stars invented or lost. Results with the neural network (17 December 2026):

| Case | PSNR before → after (dB) | SSIM after | Trails found | False trails | Hot pixel recall | New stars | Lost stars | Verdict | Seconds |
|---|---|---|---|---|---|---|---|---|---|
| calibration_session | 35.58 → 48.74 | 0.9978 | 0/0 | 0 | 100% | 1 | 1 | review | 9.66 |
| control_clean | 46.47 → 53.53 | 0.9989 | 0/0 | 0 | – | 0 | 1 | review | 2.89 |
| dense_starfield | 36.22 → 46.19 | 0.9937 | 0/0 | 0 | – | 0 | 6 | review | 2.83 |
| empty_sky | 33.85 → 49.11 | 0.9879 | 0/0 | 0 | – | 0 | 0 | clear | 1.65 |
| everything | 25.49 → 41.98 | 0.9873 | 2/2 | 0 | 100% | 1 | 0 | review | 5.27 |
| hot_pixels_many | 33.01 → 45.88 | 0.9937 | 0/0 | 0 | 99% | 7 | 0 | review | 2.98 |
| hubble_real | 26.75 → 33.52 | 0.8519 | 1/1 | 0 | 89% | 1 | 17 | review | 8.72 |
| mono_telescope | 35.17 → 53.45 | 0.9963 | 1/1 | 0 | 100% | 0 | 0 | clear | 2.46 |
| nebula_large | 30.69 → 46.15 | 0.9937 | 0/0 | 0 | – | 0 | 0 | clear | 3.28 |
| noise_heavy | 27.95 → 39.4 | 0.9741 | 0/0 | 0 | – | 0 | 0 | clear | 2.79 |
| phone_city | 23.24 → 43.39 | 0.9809 | 0/0 | 0 | – | 0 | 0 | clear | 3.23 |
| stack_five | 33.59 → 47.55 | 0.9979 | 0/0 | 0 | – | 0 | 2 | review | 3.24 |
| trail_bright | 35.92 → 46.62 | 0.9941 | 1/1 | 0 | – | 0 | 0 | review | 4.07 |
| trail_faint | 40.56 → 47.85 | 0.9958 | 1/1 | 0 | – | 0 | 0 | clear | 3.9 |
| trails_crossing | 36.46 → 46.51 | 0.994 | 3/3 | 0 | – | 0 | 0 | review | 5.05 |

Weak spots it shows: a few faint stars are lost in crowded fields and on the real Hubble photo, and some stars next to hot pixels are counted as new.

### Real public files (no correct answer)

```
python -m dataset.real download    # about 97 MB into dataset/benchmark/real/
python -m dataset.real check       # open, analyse and process each one
```

Two telescope FITS images from the Astropy tutorial data, and four camera RAW photos (Canon EOS 6D and 600D CR2, Nikon D750 NEF, Sony A7 III ARW) from [raw.pixls.us](https://raw.pixls.us), which are released under CC0. Each download is checked against its size and SHA-256. There is no clean version of a real photo, so the check only shows that each file opens and processes without errors.

Results (17 December 2026), processed with automatic settings and the starlet method:

| File | Format | Size | Trails | Hot pixels | Stars kept | Verdict | Seconds |
|---|---|---|---|---|---|---|---|
| horsehead.fits | FITS | 891×893 | 0 | 0 | 97.69% | review | 1.1 |
| m13_blue.fits | FITS | 1392×1040 | 0 | 0 | 100.0% | clear | 1.7 |
| canon_eos_6d.cr2 | RAW | 5496×3670 | 0 | 2018 | 99.98% | review | 18.4 |
| canon_eos_600d.cr2 | RAW | 5202×3464 | 0 | 633 | 96.53% | review | 37.1 |
| nikon_d750.nef | RAW | 6032×4032 | 0 | 4291 | 98.82% | review | 133.4 |
| sony_a7iii.arw | RAW | 6024×4024 | 0 | 8509 | 99.8% | review | 79.2 |

Every file opened and processed without an error. The RAW photos are daytime test scenes, not night skies; the thousands of "hot pixels" flagged in them are most likely sharp detail, so the hot-pixel count is not meaningful on photos like these.

## The Cosmothon 2026 dataset

The organisers' dataset is real data: 24 targets (galaxies, nebulae and star clusters), 40 exposures of 60 seconds each (80 for Trifid), from a ZWO ASI533MC Pro colour camera cooled to -10 °C on a GSO 6" f/5 Newtonian, with master dark, flat and bias frames. The zip is 13 GB (24 GB unpacked), so only what is needed is taken out of it:

```
python -m dataset.organisers unpack "C:\path\to\Cosmothon_2026_Dataset.zip" --per-target 1
python -m dataset.organisers run                 # all targets; --only M13 M51 for some
```

`run` calibrates each photo with the master frames, measures it, applies the recommended corrections, and writes before and after previews to `dataset/organisers_results/` (not committed: the photos are the organisers') with a results table in `results.md`. A real photo has no clean answer, so the table reports the star check rather than an accuracy score.

Working with this data led to three fixes in AstroFix:

- **Colour camera files.** The files are raw colour mosaics (RGGB). They are now turned into colour when opened, by bilinear interpolation, which keeps the data linear so calibration gives the same result either way.
- **Measuring after calibration.** Measured before calibration, the camera's fixed offset of about 2,790 units counted as sky, which made noise and glow look ten times smaller than they are, so nothing was switched on. Measurements now use the calibrated photo whenever calibration frames are attached.
- **Colour casts on an even sky.** Background correction is now suggested for a strong colour cast even when the sky is evenly lit, which is typical of colour cameras before white balance.

Note: the `OBJECT` names in some headers are wrong (several say "Sunflower" or "M12"); the folder names are right. The `M33` folder also holds Siril working files, which are skipped.
