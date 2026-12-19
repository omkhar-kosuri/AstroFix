import { motion } from "framer-motion";
import { ArrowRight, Camera, ChevronRight, Smartphone, Telescope, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";

import { Backdrop, Logo } from "../components/Shell";
import { Splash, useSplashOpen } from "../components/Splash";
import { LinkButton, Segments } from "../components/ui";
import { FIT, Viewer } from "../components/Viewer";
import { count } from "../lib/format";
import { useLoad, useTitle } from "../lib/hooks";
import type { Quality, Validation } from "../lib/types";

type DemoName = "hubble" | "camera" | "phone";
interface DemoRun { seconds: number; before: Quality; after: Quality; stars: Validation["stars"]; concerns: string[]; guard: { new_sources_reverted: number; stars_restored: number } | null }
type Demo = Record<DemoName, { methods: Record<string, DemoRun> }>;

const DEMOS: Record<DemoName, { tab: string; w: number; h: number; note: string }> = {
  hubble: { tab: "Hubble photo", w: 1000, h: 872, note: "A real NASA/ESA Hubble photo. We added the noise, glow, trail and hot pixels, so the correct answer is known." },
  camera: { tab: "DSLR calibration", w: 900, h: 600, note: "A simulated camera session, calibrated with dark, flat and bias frames. Not a real observation." },
  phone: { tab: "Phone in the city", w: 1440, h: 1080, note: "A simulated phone photo under city lights. Not a real observation." },
};

const FLOW = [
  ["Upload", "Add one photo from a phone, camera or telescope. Calibration frames are optional."],
  ["Analyse", "AstroFix measures the noise, glow, trails and faults in your photo."],
  ["Fix", "Press Auto Enhance, or switch each correction on and off yourself."],
  ["Check", "Compare before and after, see what changed, then download the photo and its report."],
];

/** The corrections in the order they run. Each picture is a real crop of a demonstration photo: left half before, right half after. */
const PIPELINE = [
  { id: "calibrate", name: "Calibrate", text: "Applies dark, flat and bias frames once each one is checked against your photo.", from: "Simulated DSLR session", alt: "Dust rings and stripes in a raw frame, removed by calibration" },
  { id: "trails", name: "Trails", text: "Finds each streak and subtracts its light, so the stars beneath survive.", from: "Hubble photo", alt: "A satellite trail crossing galaxies, then gone" },
  { id: "hot", name: "Hot pixels", text: "Tells a faulty pixel from a star by checking for light on its neighbours.", from: "Hubble photo, enlarged", alt: "Single bright coloured pixels, then repaired" },
  { id: "glow", name: "Glow", text: "Fits the smooth light from cities and the Moon, and leaves nebulae in place.", from: "Simulated phone photo", alt: "An orange city glow, then a neutral sky" },
  { id: "noise", name: "Noise", text: "A neural network predicts the grain and subtracts it.", from: "Hubble photo", alt: "Grainy galaxies, then smooth ones" },
  { id: "verify", name: "Verify", text: "Matches every source before and after, and reports any that appeared or vanished.", from: "Hubble photo", alt: "The cleaned photo with a ring round each source found in both versions" },
];

const SERIF_H2 = "font-serif text-[clamp(2.4rem,4.4vw,3.6rem)] leading-[1.02] font-normal tracking-[-0.01em]";

export default function Landing() {
  useTitle("");
  const { data } = useLoad<Demo>(() => fetch("/demo/results.json").then((r) => r.json()));
  const proof = data && (data.hubble.methods.dncnn ?? data.hubble.methods.starlet);

  return (
    <Splash>
    <div className="relative isolate overflow-x-clip">
      <Backdrop url={null} />
      <div className="relative">
        <header className="wrap flex h-20 items-center justify-between gap-4">
          <Logo />
          <nav aria-label="Main" className="glass flex items-center gap-1 rounded-full p-1.5 sm:gap-1">
            <a href="#how" className="hidden rounded-full px-3.5 py-1.5 text-[15px] font-medium text-soft hover:text-ink md:block">How it works</a>
            <a href="#accuracy" className="hidden rounded-full px-3.5 py-1.5 text-[15px] font-medium text-soft hover:text-ink md:block">Accuracy</a>
            <Link to="/history" className="hidden rounded-full px-3.5 py-1.5 text-[15px] font-medium text-soft hover:text-ink sm:block">History</Link>
            <LinkButton to="/dashboard" look="accent" className="min-h-9 px-4">Open app</LinkButton>
          </nav>
        </header>

        <main>
          <Hero data={data} />

          <section id="how" className="scroll-mt-6 py-20">
            <div className="wrap">
              <h2 className={SERIF_H2}>From upload to finished photo</h2>
              <ol className="mt-10 grid gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
                {FLOW.map(([t, b], i) => (
                  <li key={t} className="border-t border-edge pt-5">
                    <h3 className="text-xl"><span className="readout mr-2.5 text-base text-ice">{i + 1}</span>{t}</h3>
                    <p className="mt-2 text-[16px] text-soft">{b}</p>
                  </li>
                ))}
              </ol>
            </div>
          </section>

          <section id="features" className="scroll-mt-6 py-20">
            <div className="wrap">
              <div className="flex flex-wrap items-end justify-between gap-x-12 gap-y-4">
                <h2 className={SERIF_H2}>What it fixes</h2>
                <p className="max-w-[52ch] text-[17px] text-soft">Use one correction or all of them. They always run in this order: calibration first, noise last, then the check.</p>
              </div>
              <ol aria-label="The corrections, in the order they run" className="mt-10 grid snap-x grid-flow-col auto-cols-[minmax(11.5rem,1fr)] gap-3 overflow-x-auto pb-3">
                {PIPELINE.map((p, i) => (
                  <li key={p.id} className="relative snap-start">
                    <figure className="glass h-full overflow-hidden rounded-xl">
                      <Split id={p.id} alt={p.alt} />
                      <figcaption className="p-4">
                        <h3 className="text-lg">{p.name}</h3>
                        <p className="mt-1 text-[15px] leading-snug text-soft">{p.text}</p>
                        <p className="mt-2 text-sm text-faint">{p.from}</p>
                      </figcaption>
                    </figure>
                    {i < PIPELINE.length - 1 && (
                      <ChevronRight size={18} aria-hidden className="absolute top-[4.6rem] -right-[0.95rem] z-10 hidden rounded-full bg-night text-ice lg:block" />
                    )}
                  </li>
                ))}
              </ol>
              <ul className="mt-8 flex flex-wrap gap-x-8 gap-y-3 text-[16px] text-soft">
                <li className="flex items-center gap-2.5"><Smartphone size={18} strokeWidth={1.5} className="text-ice" aria-hidden /> Phones: JPEG, PNG</li>
                <li className="flex items-center gap-2.5"><Camera size={18} strokeWidth={1.5} className="text-ice" aria-hidden /> DSLR and mirrorless: RAW, TIFF, JPEG</li>
                <li className="flex items-center gap-2.5"><Telescope size={18} strokeWidth={1.5} className="text-ice" aria-hidden /> Small telescopes: FITS, TIFF</li>
                <li>Also stacks extra photos of the same sky.</li>
              </ul>
            </div>
          </section>

          <section id="accuracy" className="scroll-mt-6 py-20">
            <div className="wrap grid items-start gap-x-14 gap-y-10 lg:grid-cols-[1fr_1.15fr]">
              <div>
                <h2 className={SERIF_H2}>Built not to invent stars</h2>
                <p className="mt-5 max-w-[52ch] text-lg text-soft">A prettier photo with a star that was never there is worse than a noisy one. Noise reduction cannot move a pixel by more than three times the measured noise, and if a star appears or fades, its original pixels are put back.</p>
                {proof && (
                  <p className="mt-9 border-l-2 border-clear pl-5">
                    <span className="readout block text-[clamp(3rem,6vw,4.75rem)] leading-none text-clear">{count(proof.stars.new)}</span>
                    <span className="mt-2 block text-xl">new sources in the Hubble demonstration</span>
                    <span className="mt-1 block text-[15px] text-soft">{count(proof.stars.matched)} of {count(proof.stars.original)} sources kept ({proof.stars.matched_percent}%). The report lists every one that went missing.</span>
                  </p>
                )}
                <p className="mt-9 max-w-[55ch] text-soft">This is a consistency check, not scientific proof. Anything fainter than about five times the noise is below what it can test, and the app says so in every report.</p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-[1fr_1fr]">
                {proof && <Report run={proof} />}
                <figure className="glass overflow-hidden rounded-xl">
                  <img src="/demo/hubble_changes.jpg" alt="Map of local changes in the Hubble demonstration: dark everywhere except one thin line where the satellite trail was removed" loading="lazy" className="aspect-[1000/872] w-full object-cover" />
                  <figcaption className="p-4">
                    <h3 className="text-base">Where it changed</h3>
                    <p className="mt-1 text-[15px] text-soft">Brighter means a bigger local change, measured against the noise. The removed trail is the only clear line.</p>
                  </figcaption>
                </figure>
              </div>
            </div>
          </section>

          <section className="wrap grid items-center gap-x-14 gap-y-8 py-20 lg:grid-cols-2">
            <div className="overflow-hidden rounded-xl border border-edge">
              <img src="/demo/hubble_after.jpg" alt="The Hubble demonstration photo after cleaning" loading="lazy" className="aspect-[16/10] w-full object-cover" />
            </div>
            <div>
              <h2 className={SERIF_H2}>See what is hiding in your photo</h2>
              <p className="mt-4 mb-8 max-w-[46ch] text-lg text-soft">Upload one photo and press Auto Enhance. Your original file is kept exactly as it was.</p>
              <div className="flex flex-wrap gap-3">
                <LinkButton to="/upload" look="accent">Upload a photo <ArrowRight size={18} aria-hidden /></LinkButton>
                <LinkButton to="/upload#samples" look="secondary">Try a sample</LinkButton>
              </div>
            </div>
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

function Hero({ data }: { data?: Demo }) {
  const [demo, setDemo] = useState<DemoName>("hubble");
  const [view, setView] = useState(FIT);
  const [first, setFirst] = useState(true); // the divider sweeps once, on the first photo only
  const covered = useSplashOpen();
  const run = data && (data[demo].methods.dncnn ?? data[demo].methods.starlet);
  const d = DEMOS[demo];

  return (
    <section className="wrap pt-10 pb-20 md:pt-16">
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }} className="grid items-end gap-x-12 gap-y-6 lg:grid-cols-[1.55fr_1fr]">
        <h1 className="font-serif text-[clamp(3rem,6.6vw,5.75rem)] leading-[0.98] font-normal tracking-[-0.015em]">
          Clean the noise. <br /><em className="bg-[linear-gradient(90deg,#a3bdff,#3170ff)] bg-clip-text pr-2 text-transparent">Preserve the universe.</em>
        </h1>
        <div>
          <p className="max-w-[46ch] text-lg text-soft">AstroFix AI cleans and calibrates your night-sky photos, then checks the result star by star to show that nothing was made up.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <LinkButton to="/upload" look="accent">Upload a photo <ArrowRight size={18} aria-hidden /></LinkButton>
            <LinkButton to="/upload#samples" look="secondary">Try a sample</LinkButton>
          </div>
        </div>
      </motion.div>

      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, delay: 0.06, ease: [0.22, 1, 0.36, 1] }} className="mt-12">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <Segments label="Demonstration photo" value={demo} onChange={(v) => { setDemo(v); setView(FIT); setFirst(false); }} options={(Object.keys(DEMOS) as DemoName[]).map((k) => ({ value: k, label: DEMOS[k].tab }))} />
          <p className="text-[15px] text-soft">Drag the handle to compare</p>
        </div>
        <div className="overflow-hidden rounded-xl border border-edge shadow-[0_40px_120px_-40px_rgb(49_112_255/0.55)]">
          <Viewer key={demo} cover intro={first && !covered} width={d.w} height={d.h} src={`/demo/${demo}_before.jpg`} after={`/demo/${demo}_after.jpg`} alt="Before processing" view={view} onView={setView} className="h-[min(60vh,96vw)] rounded-none border-0 sm:h-[clamp(19rem,64vh,44rem)]" />
        </div>
        <div className="mt-4 grid gap-x-10 gap-y-4 md:grid-cols-[1.2fr_1fr]">
          <p className="max-w-[62ch] text-[16px] text-soft">{d.note}</p>
          {run && (
            <dl className="glass grid grid-cols-3 gap-2 rounded-xl p-4">
              <Figure label="Closeness to the true picture">{run.before.psnr_db?.toFixed(1)}<span className="text-faint"> to </span>{run.after.psnr_db?.toFixed(1)} dB</Figure>
              <Figure label="Sources kept">{run.stars.matched_percent?.toFixed(1)}%</Figure>
              <Figure label="New sources">{run.stars.new}</Figure>
            </dl>
          )}
        </div>
      </motion.div>
    </section>
  );
}

/** One crop, before on the left and after on the right, split down the middle. */
function Split({ id, alt }: { id: string; alt: string }) {
  return (
    <div className="relative aspect-[3/2] bg-black">
      <img src={`/demo/steps/${id}_before.jpg`} alt={alt} loading="lazy" className="absolute inset-0 size-full object-cover" />
      <img src={`/demo/steps/${id}_after.jpg`} alt="" loading="lazy" className="absolute inset-0 size-full object-cover [clip-path:inset(0_0_0_50%)]" />
      <span aria-hidden className="absolute inset-y-0 left-1/2 w-px bg-white/80" />
      <span aria-hidden className="absolute bottom-2 left-2 rounded bg-night/85 px-1.5 py-0.5 text-xs font-medium text-sodium">Before</span>
      <span aria-hidden className="absolute right-2 bottom-2 rounded bg-night/85 px-1.5 py-0.5 text-xs font-medium">After</span>
    </div>
  );
}

/** The integrity report of the Hubble demonstration, with its real numbers. */
function Report({ run }: { run: DemoRun }) {
  const s = run.stars;
  const rows: [string, string][] = [
    ["Sources in the original", count(s.original)],
    ["Still there", `${count(s.matched)} (${s.matched_percent}%)`],
    ["Missing, unexplained", count(s.missing_unexplained)],
    ["New, unexplained", count(s.new_unexplained)],
    ["Typical movement", `${s.median_shift_px} px`],
    ["Put back by the safeguard", run.guard ? count(run.guard.stars_restored + run.guard.new_sources_reverted) : "None"],
  ];
  return (
    <figure className="glass rounded-xl p-5">
      <figcaption className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-base">Integrity report</h3>
        <span className="text-sm text-faint">Hubble demonstration</span>
      </figcaption>
      <dl className="divide-y divide-line">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4 py-2 text-[15px]"><dt className="text-soft">{k}</dt><dd className="readout">{v}</dd></div>
        ))}
      </dl>
      {run.concerns.map((c) => (
        <p key={c} className="mt-3 flex gap-2 text-sm text-soft"><TriangleAlert size={16} className="mt-0.5 shrink-0 text-sodium" aria-hidden />{c}</p>
      ))}
    </figure>
  );
}

function Figure({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col-reverse justify-end px-2">
      <dt className="text-sm text-faint">{label}</dt>
      <dd className="readout text-[24px] leading-tight">{children}</dd>
    </div>
  );
}
