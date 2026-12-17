import { AnimatePresence, motion } from "framer-motion";
import { Check, History, LayoutDashboard, Plus, Upload } from "lucide-react";
import { createContext, type ReactNode, useContext, useEffect, useState } from "react";
import { Link, NavLink, Outlet } from "react-router-dom";

import { api } from "../lib/api";
import { cx } from "./ui";

export function Logo() {
  return (
    <Link to="/" className="flex items-center gap-2.5 text-[17px] font-medium [font-stretch:108%]">
      <span className="grid size-10 place-items-center rounded-full bg-white/[0.06] ring-1 ring-white/10"><Reticle className="size-6 text-accent" /></span>
      <span className="hidden sm:inline">AstroFix AI</span>
    </Link>
  );
}

/** The signature mark: the thin ring AstroFix draws around every star it checks. */
export function Reticle({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 28" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" className={className} aria-hidden>
      <circle cx="14" cy="14" r="8.25" />
      <path d="M14 2.5v4.25M14 21.25v4.25M2.5 14h4.25M21.25 14h4.25" />
      <circle cx="14" cy="14" r="1.75" fill="currentColor" stroke="none" />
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

export function Backdrop({ url }: { url: string | null }) {
  const src = url ?? "/backdrop.jpg";
  const [shown, setShown] = useState(src);
  useEffect(() => {
    // Swap only once the new picture has loaded, so the sky never flashes black.
    const img = new Image();
    img.onload = () => setShown(src);
    img.src = src;
  }, [src]);
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-night">
      <AnimatePresence initial={false}>
        <motion.img key={shown} src={shown} alt="" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          className="absolute inset-0 size-full object-cover" />
      </AnimatePresence>
      <div className="absolute inset-0 bg-[radial-gradient(120%_80%_at_50%_40%,transparent_30%,rgb(7_8_11/0.75)_100%)]" />
      <div className="absolute inset-x-0 top-0 h-48 bg-gradient-to-b from-night/80 to-transparent" />
      <div className={cx("absolute inset-0", url ? "bg-night/40" : "bg-night/10")} />
    </div>
  );
}

function ServerStatus() {
  const [state, setState] = useState<{ ok: boolean; ms: number } | null>(null);
  useEffect(() => {
    let live = true;
    const check = async () => {
      const t0 = performance.now();
      try {
        await api.health();
        if (live) setState({ ok: true, ms: Math.round(performance.now() - t0) });
      } catch {
        if (live) setState({ ok: false, ms: 0 });
      }
    };
    check();
    const id = window.setInterval(check, 30000);
    return () => { live = false; clearInterval(id); };
  }, []);
  return (
    <span role="status" className="glass hidden h-10 items-center gap-2.5 rounded-full px-4 text-sm md:inline-flex"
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
        <header className="sticky top-0 z-30">
          <div className="wrap flex h-20 items-center justify-between gap-4">
            <Logo />
            {/* A floating bar at the bottom on phones, within thumb reach; a pill in the header on larger screens. */}
            <nav aria-label="Main" className="glass fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 flex justify-around rounded-full p-1.5 sm:static sm:inset-auto sm:gap-1">
              {LINKS.map(({ to, label, icon: Icon }) => (
                <NavLink key={to} to={to} className={({ isActive }) => cx(
                  "flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full px-4 text-[14px] font-medium transition-colors sm:min-h-9 sm:flex-none",
                  isActive ? "bg-white/[0.13] text-ink shadow-[inset_0_1px_0_rgb(255_255_255/0.1)]" : "text-soft hover:text-ink")}>
                  <Icon size={17} strokeWidth={1.5} aria-hidden className="sm:hidden" /> {label}
                </NavLink>
              ))}
            </nav>
            <div className="flex items-center gap-2">
              <ServerStatus />
              <Link to="/upload" aria-label="Upload a photo" title="Upload a photo"
                className="grid size-10 place-items-center rounded-full bg-accent text-night shadow-[0_0_24px_-4px_rgb(255_122_69/0.7)] hover:bg-[#ff9064]">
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
        <ol className="glass inline-flex max-w-full flex-wrap items-center gap-1 rounded-full p-1.5">
          {stages.map((s, i) => {
            const state = i === at ? "current" : i < at ? "done" : s.to ? "open" : "locked";
            const mark = (
              <span className={cx("readout grid size-6 shrink-0 place-items-center rounded-full border text-xs",
                state === "current" ? "border-accent bg-accent text-night" : state === "done" ? "border-clear/50 text-clear" : "border-line text-faint")}>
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
