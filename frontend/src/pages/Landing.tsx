import { motion, useInView } from "framer-motion";
import { ArrowRight, Camera, ChevronDown, ChevronRight, Rotate3d, Smartphone, Telescope, TriangleAlert } from "lucide-react";
import { type ComponentType, lazy, Suspense, useRef, useState } from "react";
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

const H2 = "font-display text-[clamp(2.2rem,4vw,3.25rem)] leading-[1.05] font-medium tracking-[-0.035em]";

// three.js is large, so the galaxy loads in its own file after the page itself.
// The galaxy is decoration: if its code fails to download, the page simply goes without it.
const Galaxy = lazy<ComponentType<{ paused?: boolean; className?: string }>>(() =>
  import("../components/Galaxy").catch(() => ({ default: () => null })),
);

export default function Landing() {
  useTitle("");
  const { data } = useLoad<Demo>(() => fetch("/demo/results.json").then((r) => r.json()));
  const proof = data && (data.hubble.methods.dncnn ?? data.hubble.methods.starlet);

  return (
    <Splash>
    <div className="relative isolate overflow-x-clip">
      <Backdrop url={null} />
      <div className="relative">
        <header className="wrap relative z-10 flex h-20 items-center justify-between gap-4">
          <Logo />
          <nav aria-label="Main" className="glass-ios flex items-center gap-1 rounded-full p-1.5 sm:gap-1">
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
              <h2 className={H2}>From upload to finished photo</h2>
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
                <h2 className={H2}>What it fixes</h2>
                <p className="max-w-[52ch] text-[17px] text-soft">Use one correction or all of them. They always run in this order: calibration first, noise last, then the check.</p>
              </div>
              <ol aria-label="The corrections, in the order they run" className="mt-10 grid snap-x grid-flow-col auto-cols-[minmax(11.5rem,1fr)] gap-3 overflow-x-auto pb-3">
                {PIPELINE.map((p, i) => (
                  <li key={p.id} className="relative snap-start">
                    <figure data-tilt className="glass h-full overflow-hidden rounded-xl">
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
                <h2 className={H2}>Built not to invent stars</h2>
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
                <figure data-tilt="4" className="glass overflow-hidden rounded-xl">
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
            <div data-tilt="4" className="overflow-hidden rounded-xl border border-edge">
              <img src="/demo/hubble_after.jpg" alt="The Hubble demonstration photo after cleaning" loading="lazy" className="aspect-[16/10] w-full object-cover" />
            </div>
            <div>
              <h2 className={H2}>See what is hiding in your photo</h2>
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
  const box = useRef<HTMLDivElement>(null);
  const seen = useInView(box, { once: true, amount: 0.5 }); // sweep once the slider is actually on screen
  const run = data && (data[demo].methods.dncnn ?? data[demo].methods.starlet);
  const d = DEMOS[demo];

  return (
    <>
    {/* The opening view: the headline over an interactive 3D galaxy. The text lets drags through to the galaxy; its buttons do not. */}
    <section className="relative">
      <div aria-hidden className="absolute inset-x-0 -top-20 bottom-0 z-0 [mask-image:linear-gradient(180deg,#000_75%,transparent)]">
        <Suspense fallback={null}>
          <Galaxy paused={covered} className="absolute top-0 left-1/2 h-full w-screen -translate-x-1/2 opacity-70 sm:opacity-100" />
        </Suspense>
      </div>
      <div className="wrap pointer-events-none relative flex min-h-[calc(100svh-5rem)] flex-col justify-center py-12">
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }} className="max-w-[40rem] [text-shadow:0_2px_24px_rgb(5_7_11/0.85)]">
          <h1 className="font-display text-[clamp(2.9rem,6.2vw,5.4rem)] leading-[1] font-medium tracking-[-0.045em]">
            Clean the noise. <br /><em className="bg-[linear-gradient(90deg,#e0f7ff,#7dd3fc_40%,#38bdf8_70%,#3b82f6)] bg-clip-text pr-2 not-italic text-transparent [text-shadow:none]">Preserve the universe.</em>
          </h1>
          <p className="mt-6 max-w-[44ch] text-lg text-soft sm:text-xl">AstroFix AI cleans and calibrates your night-sky photos, then checks the result star by star to show that nothing was made up.</p>
          <div className="pointer-events-auto mt-8 flex flex-wrap gap-3">
            <LinkButton to="/upload" look="accent">Upload a photo <ArrowRight size={18} aria-hidden /></LinkButton>
            <LinkButton to="/upload#samples" look="secondary">Try a sample</LinkButton>
          </div>
        </motion.div>
        <a href="#demo" className="glass-ios pointer-events-auto absolute bottom-6 left-1/2 inline-flex -translate-x-1/2 items-center gap-2 rounded-full px-4 py-2 text-sm text-soft transition-colors hover:bg-white/10 hover:text-ink">
          See the difference <ChevronDown size={16} aria-hidden />
        </a>
        <p className="absolute right-[clamp(1rem,4vw,2.75rem)] bottom-8 hidden items-center gap-2 text-sm text-faint lg:flex">
          <Rotate3d size={16} strokeWidth={1.5} aria-hidden /> Drag the galaxy to spin it
        </p>
      </div>
    </section>

    {/* The demonstration: its own section, so the first screen is only the headline and the galaxy. */}
    <section id="demo" className="wrap scroll-mt-6 pt-16 pb-20">
      <div className="flex flex-wrap items-end justify-between gap-x-12 gap-y-4">
        <h2 className={H2}>See the difference</h2>
        <p className="max-w-[50ch] text-[17px] text-soft">Three demonstration photos, before and after cleaning. Drag the handle to compare<span className="hidden md:inline">; hold Space for the original, or press F for full screen</span>.</p>
      </div>
      <motion.div ref={box} initial={{ opacity: 0, y: 12 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.2 }} transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
        className="glass mt-8 rounded-2xl p-2.5 shadow-[0_40px_120px_-40px_rgb(56_189_248/0.45)] sm:p-3">
        <div className="px-1 pt-0.5 pb-3">
          <Segments label="Demonstration photo" value={demo} onChange={(v) => { setDemo(v); setView(FIT); setFirst(false); }} options={(Object.keys(DEMOS) as DemoName[]).map((k) => ({ value: k, label: DEMOS[k].tab }))} />
        </div>
        <Viewer key={demo} cover intro={first && !covered && seen} width={d.w} height={d.h} src={`/demo/${demo}_before.jpg`} after={`/demo/${demo}_after.jpg`} alt="Before processing" view={view} onView={setView} className="h-[min(58vh,96vw)] sm:h-[clamp(19rem,62vh,42rem)]" />
        <div className="grid gap-x-10 gap-y-4 px-2 pt-4 pb-2 md:grid-cols-[1.2fr_1fr] md:items-center">
          <p className="max-w-[62ch] text-[15px] text-soft">{d.note}</p>
          {run && (
            <dl className="grid grid-cols-3 gap-2 md:border-l md:border-line md:pl-6">
              <Figure label="Closeness to the true picture">{run.before.psnr_db?.toFixed(1)}<span className="text-faint"> to </span>{run.after.psnr_db?.toFixed(1)} dB</Figure>
              <Figure label="Sources kept">{run.stars.matched_percent?.toFixed(1)}%</Figure>
              <Figure label="New sources">{run.stars.new}</Figure>
            </dl>
          )}
        </div>
      </motion.div>
    </section>
    </>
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
    <figure data-tilt="4" className="glass rounded-xl p-5">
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
