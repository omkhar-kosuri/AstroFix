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
