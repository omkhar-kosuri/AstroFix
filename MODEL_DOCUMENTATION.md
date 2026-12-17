# Model

## What it is

A DnCNN: 8 convolution layers, 32 channels, 56,289 parameters. It looks at a noisy image and predicts the noise, which is subtracted. It is not a generative model and cannot be asked to produce a picture. A small U-Net is available with `--arch unet`; no trained weights are included for it.

Each colour channel is processed separately. Values are scaled by the measured noise first, so one network handles dark FITS files and bright phone photos.

## Training

- **Data:** 64 simulated skies, with 12 more for validation. No real photos.
- **Length:** 25 epochs on a laptop processor. The checkpoint with the best validation loss is kept.
- **Augmentation:** flips and quarter turns only. Other changes would produce skies that cannot exist.
- **Record:** `ai_models/weights/denoiser.json` holds the settings, history and every score below.

## Results

**12 simulated skies not used in training.** Higher is better.

| Method | PSNR | SSIM |
|---|---|---|
| Noisy input | 39.24 dB | 0.823 |
| Starlet | 49.31 dB | 0.981 |
| Non-local means | 52.37 dB | 0.994 |
| Bilateral | 49.21 dB | 0.982 |
| **Network** | **55.51 dB** | **0.997** |

**Real Hubble photo with noise we added, at three noise levels.** Never used in training.

| Method | PSNR | SSIM |
|---|---|---|
| Noisy input | 28.90 dB | 0.627 |
| Starlet | 32.51 dB | 0.767 |
| **Non-local means** | **32.98 dB** | 0.788 |
| Bilateral | 32.83 dB | **0.788** |
| Network | 32.90 dB | 0.772 |

On the real photo the network is **not better** than the classical methods. The likely reason is the gap between simulated and real skies, which training on real photos should narrow.

**Invented detail.** Six fields of pure noise contain no stars. After noise reduction, sources found: starlet 0, non-local means 0, network 0.

**Faint stars kept**, by brightness above the noise, among stars that were detectable before:

| Method | 3x | 5x | 10x |
|---|---|---|---|
| Starlet | 96.2% | 100% | 100% |
| Non-local means | 100% | 100% | 100% |
| Network | 96.2% | 100% | 100% |

These scores are for the noise step alone, before the safeguards in the app.

## Whole pipeline

Noise, glow, trails, hot pixels and calibration together, on the three samples:

| Sample | Before | After |
|---|---|---|
| Real Hubble photo, faults added | 25.4 dB | 33.1 dB |
| Simulated DSLR session | 35.7 dB | 48.5 dB |
| Simulated phone photo | 23.9 dB | 42.9 dB |

In the Hubble sample 98.7% of detected sources were still found afterwards and none were new. The sky level is matched before scoring; contrast is not adjusted in our favour.

## Retraining

See [dataset/README.md](dataset/README.md) for the folder layout.

```powershell
.venv\Scripts\python -m training.train --mode paired
```
```powershell
.venv\Scripts\python -m training.evaluate --mode paired
```

- `paired` learns from noisy and clean versions of the same view.
- `noisy-only` needs no clean photos. It follows the Neighbor2Neighbor idea: two nearby samples of the same photo share the sky but not the noise. Both modes have been run only as short trials on simulated files, to check that they work. The second one assumes noise is independent between pixels, which JPEG files break.
- Training overwrites `denoiser.pt`. Copy the old file first if you want to compare.

## Limits

It removes fine-grained noise only. Trails, glow and calibration are handled by measured, explainable methods, not by the network.
