# Demo script (about 3 minutes)

Before you start: run `start.bat`, open http://localhost:8000, and process each sample once so previews are ready.

1. **Problem (20 s).** On the first page, drag the handle across the Hubble photo. "This is a real Hubble photo. We damaged it on purpose, so we know the right answer."
2. **Upload (20 s).** Open **Upload** and choose the Hubble sample.
3. **Analysis (30 s).** Point at the marked trail and the six measurements. "Nothing is changed yet. It measures first."
4. **Auto Enhance (30 s).** Press it. While it runs, show the progress. Then drag the handle in the studio.
5. **Honesty (45 s).** Open **Results** and show the star check. Select a place to check and let it zoom in. "It tells you what it is unsure about."
6. **Calibration (25 s).** Open the DSLR sample. Show that dust rings and banding disappear with the dark, flat and bias frames.
7. **Close (10 s).** Download the report.

## Likely questions

**How do you know it does not invent stars?** The network only predicts noise to subtract. Pixel changes are limited, and any source that appears during noise reduction is undone. On six fields of pure noise it produced no stars.

**Is your AI better than classical methods?** On simulated skies, yes. On a real Hubble photo it is about level. We trained only on simulated skies, so real photos are the next step.

**Why does the star check report missing stars?** Those are mostly faint sources near the detection limit, or blended with brighter ones. We list them instead of hiding them.

**What if my photo has trees?** It treats the whole picture as sky, so foregrounds are a known gap.
