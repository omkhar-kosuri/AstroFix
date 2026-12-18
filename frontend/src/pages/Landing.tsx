import { motion } from "framer-motion";
import { ArrowRight, Camera, Smartphone, Telescope } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";

import { Backdrop, Logo } from "../components/Shell";
import { Splash } from "../components/Splash";
import { Eyebrow, LinkButton, Segments } from "../components/ui";
import { FIT, Viewer } from "../components/Viewer";
import { useLoad, useTitle } from "../lib/hooks";
import type { Quality, Validation } from "../lib/types";

type DemoName = "hubble" | "camera" | "phone";
interface DemoRun { seconds: number; before: Quality; after: Quality; stars: Validation["stars"] }
type Demo = Record<DemoName, { methods: Record<string, DemoRun> }>;

const DEMOS: Record<DemoName, { tab: string; w: number; h: number; note: string }> = {
  hubble: { tab: "Hubble photo", w: 1000, h: 872, note: "A real NASA/ESA Hubble photo. We added the noise, glow, trail and hot pixels, so the correct answer is known." },
  camera: { tab: "DSLR calibration", w: 900, h: 600, note: "A simulated camera session, calibrated with dark, flat and bias frames. Not a real observation." },
  phone: { tab: "Phone in the city", w: 1440, h: 1080, note: "A simulated phone photo under city lights. Not a real observation." },
};

const FIXES = [
  ["Noise reduction", "A neural network predicts the grain and subtracts it. Three classical methods are there to compare."],
  ["Background glow", "Fits the smooth light from cities and the Moon, and leaves nebulae in place."],
  ["Satellite trails", "Finds streaks, shows you each one, then subtracts its light so the stars beneath survive."],
  ["Hot pixels", "Tells a faulty pixel from a star by checking whether light spills onto its neighbours."],
  ["Dark, flat and bias frames", "Checks that each frame matches your photo, then applies the standard calibration formulas."],
  ["Stacking", "Aligns extra photos of the same sky and averages them, which brings out real detail."],
];

const FLOW = [
  ["Upload", "Add one photo from a phone, camera or telescope. Calibration frames are optional."],
  ["Analyse", "AstroFix measures the noise, glow, trails and faults in your photo."],
  ["Fix", "Press Auto Enhance, or switch each correction on and off yourself."],
  ["Check", "Compare before and after, see what changed, then download the photo and its report."],
];

const LOCKS = [
  ["A limit on every pixel", "Noise reduction cannot move a pixel by more than three times the measured noise."],
  ["A check on every source", "If a star appears or fades during noise reduction, its original pixels are put back."],
  ["A report you can read", "Every remaining difference is counted, marked on the photo and explained."],
];

export default function Landing() {
  useTitle("");
  const [demo, setDemo] = useState<DemoName>("hubble");
  const [view, setView] = useState(FIT);
  const { data } = useLoad<Demo>(() => fetch("/demo/results.json").then((r) => r.json()));
  const run = data && (data[demo].methods.dncnn ?? data[demo].methods.starlet);
  const d = DEMOS[demo];

  return (
    <Splash>
    <div className="relative isolate overflow-x-clip">
      <Backdrop url={null} />
      <div className="relative">
        <header className="wrap flex h-20 items-center justify-between gap-4">
          <Logo />
          <nav aria-label="Main" className="glass flex items-center gap-1 rounded-full p-1.5 sm:gap-1">
            <a href="#how" className="hidden rounded-full px-3.5 py-1.5 text-[14px] font-medium text-soft hover:text-ink md:block">How it works</a>
            <a href="#accuracy" className="hidden rounded-full px-3.5 py-1.5 text-[14px] font-medium text-soft hover:text-ink md:block">Accuracy</a>
            <Link to="/history" className="hidden rounded-full px-3.5 py-1.5 text-[14px] font-medium text-soft hover:text-ink sm:block">History</Link>
            <LinkButton to="/dashboard" look="accent" className="min-h-9 px-4">Open app</LinkButton>
          </nav>
        </header>

        <main>
          <section className="wrap pt-12 pb-20 md:pt-20">
            <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }} className="grid items-end gap-x-12 gap-y-6 lg:grid-cols-[1.55fr_1fr]">
              <div>
                <Eyebrow className="mb-5">Measured corrections for night skies</Eyebrow>
                <h1 className="text-[clamp(2.6rem,5.6vw,4.75rem)] leading-[1.02]">Clean the noise. <br /><span className="bg-[linear-gradient(90deg,#a3bdff,#3170ff)] bg-clip-text text-transparent">Preserve the universe.</span></h1>
              </div>
              <div>
                <p className="max-w-[46ch] text-lg text-soft">AstroFix AI cleans and calibrates your night-sky photos, then checks the result star by star to show that nothing was made up.</p>
                <div className="mt-6 flex flex-wrap gap-3">
                  <LinkButton to="/upload" look="accent">Upload a photo <ArrowRight size={18} aria-hidden /></LinkButton>
                  <LinkButton to="/upload#samples" look="secondary">Try a sample</LinkButton>
                </div>
              </div>
            </motion.div>

            <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, delay: 0.06, ease: [0.22, 1, 0.36, 1] }} className="mt-14">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <Segments label="Demonstration photo" value={demo} onChange={(v) => { setDemo(v); setView(FIT); }} options={(Object.keys(DEMOS) as DemoName[]).map((k) => ({ value: k, label: DEMOS[k].tab }))} />
                <p className="text-sm text-soft">Drag the handle to compare</p>
              </div>
              <div className="overflow-hidden rounded-[26px] border border-edge shadow-[0_40px_120px_-40px_rgb(49_112_255/0.55)]"><Viewer key={demo} cover width={d.w} height={d.h} src={`/demo/${demo}_before.jpg`} after={`/demo/${demo}_after.jpg`} alt="Before processing" view={view} onView={setView} className="h-[min(60vh,96vw)] border-0 sm:h-[clamp(19rem,66vh,44rem)]" /></div>
              <div className="mt-4 grid gap-x-10 gap-y-4 md:grid-cols-[1.2fr_1fr]">
                <p className="max-w-[62ch] text-soft">{d.note}</p>
                {run && (
                  <dl className="glass grid grid-cols-3 gap-2 rounded-[22px] p-4">
                    <Figure label="Closeness to the true picture">{run.before.psnr_db?.toFixed(1)}<span className="text-faint"> to </span>{run.after.psnr_db?.toFixed(1)} dB</Figure>
                    <Figure label="Sources kept">{run.stars.matched_percent?.toFixed(1)}%</Figure>
                    <Figure label="New sources">{run.stars.new}</Figure>
                  </dl>
                )}
              </div>
            </motion.div>
          </section>

          <section id="how" className="scroll-mt-6 py-20">
            <div className="wrap">
              <Eyebrow className="mb-4">How it works</Eyebrow>
              <h2 className="text-3xl md:text-4xl">From upload to finished photo</h2>
              <ol className="mt-10 grid gap-x-8 gap-y-9 sm:grid-cols-2 lg:grid-cols-4">
                {FLOW.map(([t, b], i) => (
                  <li key={t} className="glass relative rounded-[22px] p-5">
                    <span className="figure text-[40px] leading-none text-ice">{String(i + 1).padStart(2, "0")}</span>
                    <h3 className="mt-2 text-xl">{t}</h3>
                    <p className="mt-1.5 text-soft">{b}</p>
                  </li>
                ))}
              </ol>
            </div>
          </section>

          <section id="features" className="wrap grid scroll-mt-6 gap-x-16 gap-y-10 py-20 lg:grid-cols-[1fr_1.7fr]">
            <div>
              <Eyebrow className="mb-4">Corrections</Eyebrow>
              <h2 className="text-3xl md:text-[44px]">What it <span className="text-ice">fixes</span></h2>
              <p className="mt-3 text-soft">Use one correction or all of them. They always run in the right order: calibration first, noise last.</p>
              <h3 className="mt-9 mb-3">Works with photos from</h3>
              <ul className="space-y-3 text-soft">
                <li className="flex items-center gap-3"><Smartphone size={18} strokeWidth={1.5} className="text-accent" aria-hidden /> Phones: JPEG, PNG</li>
                <li className="flex items-center gap-3"><Camera size={18} strokeWidth={1.5} className="text-accent" aria-hidden /> DSLR and mirrorless: RAW, TIFF, JPEG</li>
                <li className="flex items-center gap-3"><Telescope size={18} strokeWidth={1.5} className="text-accent" aria-hidden /> Small telescopes: FITS, TIFF</li>
              </ul>
            </div>
            <dl className="grid content-start gap-x-4 sm:grid-cols-2">
              {FIXES.map(([t, b]) => (
                <div key={t} className="glass mb-4 rounded-[20px] p-5 sm:mr-0">
                  <dt className="text-lg font-medium">{t}</dt>
                  <dd className="mt-1 text-soft">{b}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section id="accuracy" className="scroll-mt-6 py-20">
            <div className="wrap grid gap-x-16 gap-y-10 lg:grid-cols-2">
              <div>
                <Eyebrow className="mb-4">Accuracy</Eyebrow>
                <h2 className="text-3xl md:text-[44px]">Built <span className="text-ice">not to invent</span> stars</h2>
                <p className="mt-4 max-w-[55ch] text-lg text-soft">A prettier photo with a star that was never there is worse than a noisy one. Three safeguards work on every photo.</p>
                <p className="mt-4 max-w-[55ch] text-soft">This is a consistency check, not scientific proof. Anything fainter than about five times the noise is below what it can test, and the app says so in every report.</p>
              </div>
              <ol className="space-y-6">
                {LOCKS.map(([t, b], i) => (
                  <li key={t} className="glass flex gap-5 rounded-[22px] p-5">
                    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent/15 text-sm font-medium text-ice ring-1 ring-accent/40">{i + 1}</span>
                    <div><h3 className="text-lg">{t}</h3><p className="mt-1 text-soft">{b}</p></div>
                  </li>
                ))}
              </ol>
            </div>
          </section>

          <section className="wrap py-20 text-center">
            <h2 className="text-3xl md:text-[52px]">See what is <span className="text-ice">hiding</span> in your photo</h2>
            <p className="mx-auto mt-3 mb-7 max-w-[50ch] text-soft">Your original file is kept exactly as it was.</p>
            <LinkButton to="/upload" look="accent">Upload a photo <ArrowRight size={18} aria-hidden /></LinkButton>
          </section>
        </main>

        <footer className="border-t border-line">
          <div className="wrap flex flex-wrap items-center justify-between gap-5 py-8 text-sm text-soft">
            <span>AstroFix AI, by team data docs for Cosmothon 2026</span>
            <nav aria-label="Footer" className="flex flex-wrap gap-5">
              <Link to="/dashboard" className="hover:text-ink">Dashboard</Link>
              <Link to="/upload" className="hover:text-ink">Upload</Link>
              <Link to="/history" className="hover:text-ink">History</Link>
            </nav>
            <span>Hubble Deep Field photo: NASA/ESA</span>
          </div>
        </footer>
      </div>
    </div>
    </Splash>
  );
}

function Figure({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col-reverse justify-end px-2">
      <dt className="text-xs text-faint">{label}</dt>
      <dd className="figure text-[26px] leading-tight">{children}</dd>
    </div>
  );
}
