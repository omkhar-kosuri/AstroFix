import { AnimatePresence, motion } from "framer-motion";
import { Check, History, LayoutDashboard, Plus, Search, Upload } from "lucide-react";
import { createContext, type ReactNode, useContext, useEffect, useId, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";

import { api } from "../lib/api";
import { openPalette, PALETTE_KEYS } from "./Palette";
import { skipSplash } from "./Splash";
import { cx } from "./ui";

/** Opens the main page with the galaxy; on the main page it scrolls back to the top. */
export function Logo() {
  const { pathname } = useLocation();
  return (
    <Link to="/" aria-label="AstroFix AI home" className="flex items-center gap-2.5 text-[18px] font-medium tracking-tight"
      onClick={(e) => {
        skipSplash();
        if (pathname === "/") {
          e.preventDefault();
          window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
        }
      }}>
      <span className="grid size-10 place-items-center rounded-[13px] border border-white/15 bg-[linear-gradient(160deg,#13233a,#060a12)] shadow-[0_8px_24px_-8px_rgb(56_189_248/0.6),inset_0_1px_0.5px_rgb(255_255_255/0.35)]">
        <PlanetMark className="size-8" />
      </span>
      <span className="hidden sm:inline">AstroFix<span className="text-ice"> AI</span></span>
    </Link>
  );
}

/** The AstroFix mark: a ringed planet with two sparkles, in the site's ice blues. Drawn for AstroFix. */
export function PlanetMark({ className }: { className?: string }) {
  const id = useId();
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden>
      <defs>
        <linearGradient id={`${id}p`} x1="0.15" y1="0.1" x2="0.85" y2="0.95">
          <stop offset="0" stopColor="#cffafe" />
          <stop offset="0.45" stopColor="#38bdf8" />
          <stop offset="1" stopColor="#1d4ed8" />
        </linearGradient>
        <linearGradient id={`${id}r`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#a5f3fc" />
        </linearGradient>
      </defs>
      <g transform="rotate(-20 23 26)">
        <path d="M3.5 26A19.5 5.6 0 0 1 42.5 26" stroke="#7dd3fc" strokeOpacity="0.85" strokeWidth="2.6" strokeLinecap="round" />
      </g>
      <circle cx="23" cy="26" r="11.5" fill={`url(#${id}p)`} />
      <path d="M15.6 22.4A9 9 0 0 1 22 16.9" stroke="#ffffff" strokeOpacity="0.75" strokeWidth="1.8" strokeLinecap="round" />
      <g transform="rotate(-20 23 26)">
        <path d="M3.5 26A19.5 5.6 0 0 0 42.5 26" stroke="#08111d" strokeWidth="5.4" />
        <path d="M3.5 26A19.5 5.6 0 0 0 42.5 26" stroke={`url(#${id}r)`} strokeWidth="2.6" strokeLinecap="round" />
      </g>
      <path d="M40 4.6Q40 9 44.4 9Q40 9 40 13.4Q40 9 35.6 9Q40 9 40 4.6Z" fill="#e0f7ff" />
      <path d="M8.5 37.4Q8.5 40 11.1 40Q8.5 40 8.5 42.6Q8.5 40 5.9 40Q8.5 40 8.5 37.4Z" fill="#a5f3fc" />
      <circle cx="41.5" cy="37.5" r="1.3" fill="#7dd3fc" />
      <circle cx="7.5" cy="13" r="1" fill="#a5f3fc" />
    </svg>
  );
}

const LINKS = [
  { to: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { to: "/upload", label: "Upload", icon: Upload },
  { to: "/history", label: "History", icon: History },
];

/** Pages about one photo put that photo behind the glass; every other page shows the night sky. */
const BackdropContext = createContext<(url: string | null) => void>(() => {});

export function useBackdrop(url: string | null | undefined) {
  const set = useContext(BackdropContext);
  useEffect(() => {
    set(url ?? null);
    return () => set(null);
  }, [url, set]);
}

/** Deep navy with soft blue glows; a page about one photo shows that photo, tinted blue, behind the glass. */
export function Backdrop({ url }: { url: string | null }) {
  const [shown, setShown] = useState(url);
  useEffect(() => {
    if (!url) { setShown(null); return; }
    // Swap only once the new picture has loaded, so the sky never flashes black.
    const img = new Image();
    img.onload = () => setShown(url);
    img.src = url;
  }, [url]);
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-night">
      <div className="absolute -top-[18%] -left-[12%] size-[55vmax] rounded-full bg-[radial-gradient(closest-side,rgb(56_189_248/0.32),transparent)] blur-2xl" />
      <div className="absolute top-[38%] -right-[18%] size-[50vmax] rounded-full bg-[radial-gradient(closest-side,rgb(37_99_235/0.26),transparent)] blur-2xl" />
      <div className="absolute -bottom-[30%] left-[25%] size-[45vmax] rounded-full bg-[radial-gradient(closest-side,rgb(165_214_255/0.08),transparent)] blur-2xl" />
      <div className="absolute inset-0 opacity-60 [background-image:radial-gradient(1px_1px_at_12%_22%,#fff_50%,transparent),radial-gradient(1px_1px_at_68%_14%,#cfdcff_50%,transparent),radial-gradient(1.5px_1.5px_at_84%_62%,#fff_50%,transparent),radial-gradient(1px_1px_at_32%_78%,#a3bdff_50%,transparent),radial-gradient(1px_1px_at_52%_44%,#fff_50%,transparent),radial-gradient(1px_1px_at_92%_88%,#cfdcff_50%,transparent),radial-gradient(1px_1px_at_6%_64%,#fff_50%,transparent)] [background-size:640px_640px]" />
      <AnimatePresence initial={false}>
        {shown && (
          <motion.div key={shown} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }} className="absolute inset-0">
            <img src={shown} alt="" className="size-full scale-105 object-cover blur-[3px]" />
            {/* A dark veil of about 80%, so text on the panels stays readable over any photo. */}
            <div className="absolute inset-0 bg-[linear-gradient(180deg,rgb(5_7_11/0.86),rgb(8_12_19/0.78)_45%,rgb(5_7_11/0.9))]" />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

type Health = { ok: boolean; ms: number };
let lastHealth: Health | null = null;
let checking: Promise<Health> | null = null;

/**
 * Asks the processing server whether it is up. Never fails. The opening screen calls it so a sleeping
 * server is awake before the visitor reaches the app, and the status pill then shows the answer at once.
 */
export function checkServer(): Promise<Health> {
  if (checking) return checking;
  const t0 = performance.now();
  checking = api.health()
    .then(() => ({ ok: true, ms: Math.round(performance.now() - t0) }), () => ({ ok: false, ms: 0 }))
    .then((h) => { lastHealth = h; checking = null; return h; });
  return checking;
}

function ServerStatus() {
  const [state, setState] = useState<Health | null>(lastHealth);
  useEffect(() => {
    let live = true;
    const check = () => checkServer().then((h) => live && setState(h));
    check();
    const id = window.setInterval(check, 30000);
    return () => { live = false; clearInterval(id); };
  }, []);
  return (
    <span role="status" className="glass-ios hidden h-10 items-center gap-2.5 rounded-full px-4 text-sm md:inline-flex"
      title={state?.ok === false ? "The processing server is not reachable" : "The processing server is running"}>
      <span className="relative flex size-2">
        {state?.ok && <span className="absolute inset-0 animate-ping rounded-full bg-clear/60" />}
        <span className={cx("relative size-2 rounded-full", state === null ? "bg-faint" : state.ok ? "bg-clear" : "bg-alert")} />
      </span>
      <span className="text-soft">{state === null ? "Connecting" : state.ok ? "Server online" : "Server offline"}</span>
      {state?.ok && <span className="readout text-xs text-faint">{state.ms} ms</span>}
    </span>
  );
}

export function Shell() {
  const [backdrop, setBackdrop] = useState<string | null>(null);
  return (
    <BackdropContext.Provider value={setBackdrop}>
      <div className="relative isolate min-h-dvh pb-24 sm:pb-0">
        <Backdrop url={backdrop} />
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-raised focus:p-3">Skip to content</a>
        <header className="sticky top-0 z-30 bg-gradient-to-b from-night/95 via-night/75 to-night/0 backdrop-blur-md [mask-image:linear-gradient(to_bottom,black_75%,transparent)]">
          <div className="wrap flex h-20 items-center justify-between gap-4">
            <Logo />
            {/* A floating bar at the bottom on phones, within thumb reach; a pill in the header on larger screens. */}
            <nav aria-label="Main" className="glass-ios fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 flex justify-around rounded-full p-1.5 sm:static sm:inset-auto sm:gap-1">
              {LINKS.map(({ to, label, icon: Icon }) => (
                <NavLink key={to} to={to} className={({ isActive }) => cx(
                  "flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full px-4 text-[14px] font-medium transition-colors sm:min-h-9 sm:flex-none",
                  isActive ? "glass-thumb" : "text-soft hover:text-ink")}>
                  <Icon size={17} strokeWidth={1.5} aria-hidden className="sm:hidden" /> {label}
                </NavLink>
              ))}
            </nav>
            <div className="flex items-center gap-2">
              <button type="button" onClick={openPalette} aria-label={`Quick search (${PALETTE_KEYS})`} title={`Quick search (${PALETTE_KEYS})`}
                className="glass-ios grid size-10 place-items-center rounded-full text-soft transition-colors hover:bg-white/10 hover:text-ink lg:flex lg:w-auto lg:gap-2 lg:px-3.5">
                <Search size={17} strokeWidth={1.75} aria-hidden /><kbd className="readout hidden text-xs text-faint lg:inline">{PALETTE_KEYS}</kbd>
              </button>
              <ServerStatus />
              <Link to="/upload" aria-label="Upload a photo" title="Upload a photo"
                className="glass-tint grid size-10 place-items-center rounded-full transition-[filter] hover:brightness-110">
                <Plus size={19} strokeWidth={2} aria-hidden />
              </Link>
            </div>
          </div>
        </header>
        <main id="main" className="wrap relative pt-4 pb-10">
          <Outlet />
        </main>
      </div>
    </BackdropContext.Provider>
  );
}

type Stage = "analysis" | "studio" | "compare" | "results";

/** The header of every page about one photo: its name, where you are in the four steps, and what to do next. */
export function StageHead({ current, imageId, jobId, name, actions }: { current: Stage; imageId: string; jobId?: string; name: string; actions?: ReactNode }) {
  const stages: { id: Stage; label: string; to?: string | false }[] = [
    { id: "analysis", label: "Analysis", to: `/analysis/${imageId}` },
    { id: "studio", label: "Studio", to: jobId ? `/studio/${imageId}?run=${jobId}` : `/studio/${imageId}` },
    { id: "compare", label: "Compare", to: !!jobId && `/compare/${jobId}` },
    { id: "results", label: "Results", to: !!jobId && `/results/${jobId}` },
  ];
  const at = stages.findIndex((s) => s.id === current);
  return (
    <header className="mb-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm text-faint"><Link to="/history" className="hover:text-ink">History</Link> <span aria-hidden>/</span> {stages[at].label}</p>
          <h1 className="mt-1 truncate text-[30px] leading-tight sm:text-[40px]" title={name}>{name}</h1>
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      <nav aria-label="Steps for this photo" className="mt-5">
        <ol className="glass-ios inline-flex max-w-full flex-wrap items-center gap-1 rounded-full p-1.5">
          {stages.map((s, i) => {
            const state = i === at ? "current" : i < at ? "done" : s.to ? "open" : "locked";
            const mark = (
              <span className={cx("readout grid size-6 shrink-0 place-items-center rounded-full border text-xs",
                state === "current" ? "glass-tint" : state === "done" ? "border-clear/50 text-clear" : "border-line text-faint")}>
                {state === "done" ? <Check size={13} strokeWidth={2} aria-hidden /> : i + 1}
              </span>
            );
            const look = cx("flex min-h-9 items-center gap-2 rounded-full py-1 pr-3 pl-1.5 text-sm font-medium",
              state === "current" ? "bg-white/[0.12] text-ink" : state === "locked" ? "text-faint" : "text-soft hover:bg-raised hover:text-ink");
            const label = <span className={state === "current" ? undefined : "sr-only sm:not-sr-only"}>{s.label}</span>;
            return (
              <li key={s.id} className="flex items-center gap-2">
                {i > 0 && <span aria-hidden className={cx("h-px w-3 sm:w-6", i <= at ? "bg-clear/40" : "bg-line")} />}
                {state === "locked" || !s.to
                  ? <span className={look} aria-disabled title="Process the photo first">{mark}{label}</span>
                  : <Link to={s.to} className={look} aria-current={state === "current" ? "step" : undefined}>{mark}{label}</Link>}
              </li>
            );
          })}
        </ol>
      </nav>
    </header>
  );
}
