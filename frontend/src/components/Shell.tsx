import { History, LayoutDashboard, Upload } from "lucide-react";
import { Link, NavLink, Outlet } from "react-router-dom";

import { Starfield } from "./Starfield";
import { cx } from "./ui";

export function Logo() {
  return (
    <Link to="/" className="group flex items-center gap-2.5 text-[19px] font-bold tracking-tight [font-stretch:112%]">
      <svg viewBox="0 0 32 32" className="size-8 transition-transform duration-300 group-hover:rotate-12 group-hover:scale-105" aria-hidden>
        <path d="M16 3c1.300 8 4.700 11.700 13 13-8.300 1.300-11.700 4.700-13 13-1.300-8.300-4.700-11.700-13-13 8.300-1.300 11.700-4.700 13-13z" fill="var(--color-violet)" />
        <circle cx="16" cy="16" r="2.800" fill="#fff" />
      </svg>
      AstroFix AI
    </Link>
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
      <Starfield density={0.5} />
      <div aria-hidden className="page-grid pointer-events-none absolute inset-x-0 top-0 h-[38rem]" />
      <header className="glass sticky top-0 z-30 border-b border-line/80">
        <div className="wrap flex h-16 items-center justify-between gap-4">
          <Logo />
          {/* A bottom bar on phones, within thumb reach; a top bar on larger screens. */}
          <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 flex justify-around border-t border-line bg-panel/95 px-2 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] backdrop-blur-lg sm:static sm:gap-1 sm:rounded-xl sm:border sm:border-line/80 sm:bg-panel/70 sm:p-1">
            {LINKS.map(({ to, label, icon: Icon }) => (
              <NavLink key={to} to={to} className={({ isActive }) => cx(
                "flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-lg px-4 text-[13px] font-medium transition-colors sm:min-h-10 sm:flex-row sm:gap-2 sm:text-[15px]",
                isActive ? "text-ink sm:bg-raised sm:shadow-sm" : "text-soft hover:bg-raised/60 hover:text-ink")}>
                <Icon size={18} aria-hidden /> {label}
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

/** Where you are in the five stages for one photo. */
export function Stages({ current, imageId, jobId }: { current: "analysis" | "studio" | "compare" | "results"; imageId: string; jobId?: string }) {
  const stages = [
    { id: "analysis", label: "Analysis", to: `/analysis/${imageId}` },
    { id: "studio", label: "Studio", to: jobId ? `/studio/${imageId}?run=${jobId}` : `/studio/${imageId}` },
    { id: "compare", label: "Compare", to: jobId && `/compare/${jobId}` },
    { id: "results", label: "Results", to: jobId && `/results/${jobId}` },
  ];
  return (
    <nav aria-label="Stages for this photo" className="mb-6 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line">
      {stages.map((s) => {
        const look = "-mb-px inline-flex min-h-11 items-center border-b-2 px-3.5 text-[15px] font-medium whitespace-nowrap";
        if (!s.to) return <span key={s.id} aria-disabled title="Process the photo first" className={cx(look, "border-transparent text-faint/70")}>{s.label}</span>;
        return (
          <Link key={s.id} to={s.to} aria-current={s.id === current ? "step" : undefined}
            className={cx(look, s.id === current ? "border-violet text-ink" : "border-transparent text-soft hover:text-ink")}>{s.label}</Link>
        );
      })}
    </nav>
  );
}
