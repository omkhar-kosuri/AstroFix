# Cosmothon Demo Day: live demo script

**Sunday, 20 December.** A live demo, no slides. The judges asked for four things: the problem and who it's for, the prototype working start to finish, how it was built and with what, and what works today and what comes next. This script covers all four in about **5 minutes**. A 3-minute cut is at the end.

The one core feature to land: **AstroFix cleans a night-sky photo and then proves it didn't invent anything.**

---

## The day before

- [ ] **Full practice run with screen sharing**, timed, using the exact browser window you'll share.
- [ ] **Record the backup video** (under 3 minutes) of the same run. Keep it on the desktop. Play it only if the live demo breaks.
- [ ] **Process each sample once** (Hubble, DSLR, phone), so previews load instantly on the day.
- [ ] Check internet, mic and camera. Plug the laptop in. Turn off notifications (Windows: Focus).

## 30 minutes before your slot

1. Start the backend and tunnel. In PowerShell:

   ```powershell
   powershell -ExecutionPolicy Bypass -File C:\Projects\AstroFix\scripts\start-public.ps1
   ```

   Wait for "Redeploying …" to finish (about two minutes). This gives the website a fresh connection to your PC.
2. Open <https://astrofix-ai.vercel.app/dashboard>. The header must say **Server online**.
3. Open these tabs, in this order, and nothing else:
   1. <https://astrofix-ai.vercel.app> (landing page)
   2. The Hubble sample's **Analysis** page (Upload → Try a sample → Hubble)
   3. A finished **Results** page for the Hubble sample
   4. [REFERENCES.md on GitHub](https://github.com/omkhar-kosuri/AstroFix/blob/main/REFERENCES.md)
   5. The backup video, in a paused player
4. Zoom the browser to 110–125% so text reads on a shared screen.

**If the live site fails** (Server offline, or the tunnel is down): open <http://localhost:8000> instead. It is the same app served straight from your PC, with no internet needed. Only if that also fails, play the backup video.

---

## The demo (about 5 minutes)

### 1. The problem and who it's for (40 s): landing page

> "Night-sky photos are full of grain, city glow, satellite trails and dead pixels. Expert tools like PixInsight take months to learn. Generic AI 'enhancers' are worse for astronomy: they can draw in stars that were never there.
>
> AstroFix is for beginner astrophotographers and students with a phone, a DSLR or a small telescope. It cleans the photo, then checks star by star that nothing was invented."

Drag the before/after handle across the Hubble photo.

> "This is a real Hubble photo. We damaged it on purpose, so we know exactly what the right answer is."

### 2. The prototype, start to finish (2 min 30 s)

**Upload (15 s).** Click **Try a sample → Hubble**. "You can upload a phone JPEG, a camera RAW, TIFF or a telescope FITS file. Here's a sample."

**Analysis (35 s).** Point at the marked satellite trail and the measurements.
> "Before changing anything, it measures: noise level, background glow, satellite trails, hot pixels. It found the trail and marked it."

**Auto Enhance (40 s).** Press **Auto Enhance**. While it runs:
> "It picks only the corrections this photo needs: hot pixels, the trail, the glow, then noise. The noise step is a neural network we trained ourselves."

When it finishes, drag the slider on **Compare**.

**The proof (45 s): Results.** Show the star check and the "Stars kept" score.
> "This is the part no generic enhancer does. It finds every star in the original and checks it's still there afterwards, and that no new ones appeared. Anything it's unsure about, it lists for you to check, rather than hiding."

Click a place to check and let it zoom in.

**Download (15 s).** Click **Download photo**, then **Download report**. "You get the cleaned photo and a report of exactly what changed."

*If time allows (+30 s):* open the **DSLR** sample and show dust rings and banding disappear using the dark, flat and bias frames.

### 3. How we built it (1 min): switch to the REFERENCES.md tab

> "The backend is Python with FastAPI. The astronomy uses Astropy, OpenCV and our own code for calibration, trail detection and star matching. The noise reduction is a DnCNN-style network from the Zhang et al. 2017 paper, built in PyTorch and trained on night skies we simulate, because simulation gives us a perfect clean answer to learn from. The website is React, hosted on Vercel.
>
> Our data: the Hubble eXtreme Deep Field from NASA and ESA, our own simulated skies, and public FITS and RAW test files. We built a 15-case benchmark with known answers and 104 automated tests. Every source, paper and tool, including the AI coding assistant we used, is listed here."

### 4. What works today and what's next (40 s)

> "**Today:** phone, DSLR and telescope photos; calibration frames and stacking; trail, hot-pixel, glow and noise removal; and the star-by-star check. On our benchmark, every case came out cleaner, it found all 8 satellite trails and invented none.
>
> **Honest limits:** the network was trained only on simulated skies. On a real Hubble photo it only matches classical methods. It can lose a few very faint stars, and it treats trees and buildings as sky.
>
> **Next:** train on real photo pairs, protect landscape foregrounds, and run it in the cloud so it doesn't depend on our PC."

---

## 3-minute cut

Problem (30 s) → Hubble sample, Analysis, Auto Enhance (60 s) → Results star check (45 s) → How built, one sentence plus the references tab (25 s) → Today and next (20 s).

## Likely questions

**How do you know it doesn't invent stars?** The network only predicts noise to subtract. Pixel changes are limited, and any source that appears during noise reduction is undone. On six fields of pure noise it produced no stars, and the benchmark's empty-sky case came back clean.

**Is your AI better than classical methods?** On simulated skies, yes. On a real Hubble photo it's about level. We trained only on simulated skies, so real photo pairs are the next step.

**Why simulated training data?** To learn noise removal you need the same sky with and without noise. Real clean versions don't exist, but a simulator gives a perfect answer every time.

**Why does the star check report missing stars?** They are mostly faint sources near the detection limit, or blended with brighter ones. We list them rather than hide them.

**Where does it run?** The website is on Vercel. Processing runs on our PC through a secure Cloudflare tunnel, because free cloud hosting had no capacity for the model. It's Docker-ready for a cloud server.

**Is my photo private?** Each browser only sees its own photos, uploads are rate-limited, and nothing is shared. See [SECURITY.md](../SECURITY.md).

**Did you use AI to build it?** Yes. Claude Code, an AI coding assistant, helped write and test the code, and it's credited in REFERENCES.md. *(Add a sentence here on what your team decided and did yourselves.)*

**What if my photo has trees?** It treats the whole picture as sky, so foregrounds are a known gap.
