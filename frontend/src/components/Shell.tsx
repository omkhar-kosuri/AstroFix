import { Check, History, LayoutDashboard, Upload } from "lucide-react";
import type { ReactNode } from "react";
import { Link, NavLink, Outlet } from "react-router-dom";

import { cx } from "./ui";

export function Logo() {
  return (
    <Link to="/" className="flex items-center gap-2.5 text-lg font-medium [font-stretch:112%]">
      <Reticle className="size-7 text-accent" />
      AstroFix AI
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
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/upload", label: "Upload", icon: Upload },
  { to: "/history", label: "History", icon: History },
];

export function Shell() {
  return (
    <div className="relative min-h-dvh pb-20 sm:pb-0">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-raised focus:p-3">Skip to content</a>
      <header className="sticky top-0 z-30 border-b border-line bg-night">
        <div className="wrap flex h-16 items-center justify-between gap-4">
          <Logo />
          {/* A bottom bar on phones, within thumb reach; a top bar on larger screens. */}
          <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 flex justify-around border-t border-line bg-panel px-2 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] sm:static sm:gap-1 sm:border-0 sm:bg-transparent sm:p-0">
            {LINKS.map(({ to, label, icon: Icon }) => (
              <NavLink key={to} to={to} className={({ isActive }) => cx(
                "flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-lg px-4 text-[13px] font-medium transition-colors sm:min-h-9 sm:flex-row sm:gap-2 sm:px-3 sm:text-[15px]",
                isActive ? "text-ink sm:bg-raised" : "text-soft hover:text-ink")}>
                <Icon size={18} strokeWidth={1.5} aria-hidden /> {label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>
      <main id="main" className="wrap relative py-8">
        <Outlet />
      </main>
    </div>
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
    <header className="mb-6 border-b border-line pb-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm text-faint"><Link to="/history" className="hover:text-ink">History</Link> <span aria-hidden>/</span> {stages[at].label}</p>
          <h1 className="mt-1 truncate text-2xl leading-tight" title={name}>{name}</h1>
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      <nav aria-label="Steps for this photo" className="mt-5">
        <ol className="flex flex-wrap items-center gap-2">
          {stages.map((s, i) => {
            const state = i === at ? "current" : i < at ? "done" : s.to ? "open" : "locked";
            const mark = (
              <span className={cx("readout grid size-6 shrink-0 place-items-center rounded-full border text-xs",
                state === "current" ? "border-ink bg-ink text-night" : state === "done" ? "border-edge text-soft" : "border-line text-faint")}>
                {state === "done" ? <Check size={13} strokeWidth={2} aria-hidden /> : i + 1}
              </span>
            );
            const look = cx("flex min-h-9 items-center gap-2 rounded-lg px-2 text-sm font-medium",
              state === "current" ? "text-ink" : state === "locked" ? "text-faint" : "text-soft hover:bg-raised hover:text-ink");
            const label = <span className={state === "current" ? undefined : "sr-only sm:not-sr-only"}>{s.label}</span>;
            return (
              <li key={s.id} className="flex items-center gap-2">
                {i > 0 && <span aria-hidden className={cx("h-px w-4 sm:w-10", i <= at ? "bg-edge" : "bg-line")} />}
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
