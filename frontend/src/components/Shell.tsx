import { AnimatePresence, motion } from "framer-motion";
import { Check, History, LayoutDashboard, Plus, Upload } from "lucide-react";
import { createContext, type ReactNode, useContext, useEffect, useState } from "react";
import { Link, NavLink, Outlet } from "react-router-dom";

import { api } from "../lib/api";
import { cx } from "./ui";

export function Logo() {
  return (
    <Link to="/dashboard" aria-label="AstroFix AI dashboard" className="flex items-center gap-2.5 text-[18px] font-medium tracking-tight">
      <span className="grid size-10 place-items-center rounded-[13px] bg-[linear-gradient(145deg,#5b8fff,#2458e6)] shadow-[0_8px_24px_-6px_rgb(49_112_255/0.8),inset_0_1px_0_rgb(255_255_255/0.35)]">
        <Reticle className="size-6 text-white" />
      </span>
      <span className="hidden sm:inline">AstroFix<span className="text-ice"> AI</span></span>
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
      <div className="absolute -top-[18%] -left-[12%] size-[55vmax] rounded-full bg-[radial-gradient(closest-side,rgb(49_112_255/0.32),transparent)] blur-2xl" />
      <div className="absolute top-[38%] -right-[18%] size-[50vmax] rounded-full bg-[radial-gradient(closest-side,rgb(36_88_230/0.26),transparent)] blur-2xl" />
      <div className="absolute -bottom-[30%] left-[25%] size-[45vmax] rounded-full bg-[radial-gradient(closest-side,rgb(163_189_255/0.08),transparent)] blur-2xl" />
      <div className="absolute inset-0 opacity-60 [background-image:radial-gradient(1px_1px_at_12%_22%,#fff_50%,transparent),radial-gradient(1px_1px_at_68%_14%,#cfdcff_50%,transparent),radial-gradient(1.5px_1.5px_at_84%_62%,#fff_50%,transparent),radial-gradient(1px_1px_at_32%_78%,#a3bdff_50%,transparent),radial-gradient(1px_1px_at_52%_44%,#fff_50%,transparent),radial-gradient(1px_1px_at_92%_88%,#cfdcff_50%,transparent),radial-gradient(1px_1px_at_6%_64%,#fff_50%,transparent)] [background-size:640px_640px]" />
      <AnimatePresence initial={false}>
        {shown && (
          <motion.div key={shown} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }} className="absolute inset-0">
            <img src={shown} alt="" className="size-full scale-105 object-cover blur-[3px]" />
            {/* A dark veil of about 80%, so text on the panels stays readable over any photo. */}
            <div className="absolute inset-0 bg-[linear-gradient(180deg,rgb(4_6_12/0.86),rgb(6_10_24/0.78)_45%,rgb(4_6_12/0.9))]" />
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
        <header className="sticky top-0 z-30 bg-gradient-to-b from-night/95 via-night/75 to-night/0 backdrop-blur-md [mask-image:linear-gradient(to_bottom,black_75%,transparent)]">
          <div className="wrap flex h-20 items-center justify-between gap-4">
            <Logo />
            {/* A floating bar at the bottom on phones, within thumb reach; a pill in the header on larger screens. */}
            <nav aria-label="Main" className="glass fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 flex justify-around rounded-full p-1.5 sm:static sm:inset-auto sm:gap-1">
              {LINKS.map(({ to, label, icon: Icon }) => (
                <NavLink key={to} to={to} className={({ isActive }) => cx(
                  "flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full px-4 text-[14px] font-medium transition-colors sm:min-h-9 sm:flex-none",
                  isActive ? "bg-accent/90 text-white shadow-[0_0_20px_-4px_rgb(49_112_255/0.9)]" : "text-soft hover:text-ink")}>
                  <Icon size={17} strokeWidth={1.5} aria-hidden className="sm:hidden" /> {label}
                </NavLink>
              ))}
            </nav>
            <div className="flex items-center gap-2">
              <ServerStatus />
              <Link to="/upload" aria-label="Upload a photo" title="Upload a photo"
                className="grid size-10 place-items-center rounded-full bg-accent text-white shadow-[0_0_24px_-4px_rgb(49_112_255/0.7)] hover:bg-[#4d85ff]">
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
                state === "current" ? "border-accent bg-accent text-white shadow-[0_0_14px_rgb(49_112_255/0.7)]" : state === "done" ? "border-clear/50 text-clear" : "border-line text-faint")}>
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
