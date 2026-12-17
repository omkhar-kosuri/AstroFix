import { AnimatePresence, motion } from "framer-motion";
import { Check, CircleAlert, LoaderCircle, TriangleAlert, X } from "lucide-react";
import { type ButtonHTMLAttributes, type ReactNode, useEffect, useId, useRef } from "react";
import { Link } from "react-router-dom";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

const LOOK = {
  primary: "border border-violet/70 bg-[#7250dc] text-white shadow-[0_8px_24px_rgb(91_67_184_/_0.28)] hover:-translate-y-px hover:bg-[#8163ea] hover:shadow-[0_12px_30px_rgb(91_67_184_/_0.38)]",
  secondary: "border border-edge bg-raised/90 text-ink shadow-[inset_0_1px_0_rgb(255_255_255_/_0.04)] hover:-translate-y-px hover:border-lilac hover:bg-[#211e43]",
  quiet: "text-soft hover:bg-raised hover:text-ink",
  danger: "bg-[#5a1f28] text-[#ffd9d4] border border-[#93404a] hover:bg-[#6d2631]",
};
const SHAPE = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-[15px] font-semibold whitespace-nowrap transition-all duration-200 disabled:pointer-events-none disabled:opacity-45";
type Look = keyof typeof LOOK;

export function Button({ look = "primary", busy, className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { look?: Look; busy?: boolean }) {
  return (
    <button type="button" {...rest} disabled={busy || rest.disabled} className={cx(SHAPE, LOOK[look], className)}>
      {busy && <LoaderCircle size={17} className="animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

export function LinkButton({ to, look = "primary", className, children }: { to: string; look?: Look; className?: string; children: ReactNode }) {
  return (
    <Link to={to} className={cx(SHAPE, LOOK[look], className)}>
      {children}
    </Link>
  );
}

export function FileLink({ href, look = "secondary", children }: { href: string; look?: Look; children: ReactNode }) {
  return (
    <a href={href} download className={cx(SHAPE, LOOK[look])}>
      {children}
    </a>
  );
}

export function Card({ className, children, title, aside }: { className?: string; children: ReactNode; title?: ReactNode; aside?: ReactNode }) {
  return (
    <section className={cx("min-w-0 rounded-2xl border border-line/90 bg-panel/90 p-5 shadow-[0_12px_36px_rgb(0_0_0_/_0.12)] ring-1 ring-white/[0.015]", className)}>
      {title && (
        <header className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[17px]">{title}</h3>
          {aside}
        </header>
      )}
      {children}
    </section>
  );
}

export function PageHead({ title, children, actions }: { title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-5 border-b border-line/70 pb-6">
      <div className="min-w-0">
        <p className="mb-1.5 text-[11px] font-semibold tracking-[0.16em] text-lilac uppercase">AstroFix workspace</p>
        <h1 className="text-[clamp(1.8rem,3.2vw,2.45rem)] leading-tight">{title}</h1>
        {children && <div className="mt-1.5 max-w-[65ch] text-soft">{children}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-2.5">{actions}</div>}
    </header>
  );
}

const TONE = {
  clear: "text-clear border-clear/40 bg-clear/10",
  look: "text-sodium border-sodium/40 bg-sodium/10",
  alert: "text-alert border-alert/40 bg-alert/10",
  plain: "text-soft border-line bg-raised",
};
export function Tag({ tone = "plain", children }: { tone?: keyof typeof TONE; children: ReactNode }) {
  return <span className={cx("inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[13px] font-medium whitespace-nowrap", TONE[tone])}>{children}</span>;
}

export function Verdict({ verdict }: { verdict: "clear" | "review" | null }) {
  if (!verdict) return null;
  return verdict === "clear" ? (
    <Tag tone="clear"><Check size={14} aria-hidden /> No unexplained changes</Tag>
  ) : (
    <Tag tone="look"><TriangleAlert size={14} aria-hidden /> Worth a look</Tag>
  );
}

export function Toggle({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}
      className={cx("relative h-6 w-11 shrink-0 rounded-full border transition-colors disabled:opacity-40", on ? "border-violet bg-violet" : "border-edge bg-raised")}>
      <motion.span layout transition={{ duration: 0.15 }} className={cx("absolute top-[3px] size-4 rounded-full", on ? "right-[3px] bg-white" : "left-[3px] bg-soft")} />
    </button>
  );
}

export function Slider({ label, value, onChange, disabled }: { label: string; value: number; onChange: (v: number) => void; disabled?: boolean }) {
  const id = useId();
  return (
    <div>
      <div className="flex justify-between text-sm text-soft">
        <label htmlFor={id}>{label}</label>
        <span className="readout text-ink">{Math.round(value * 100)}%</span>
      </div>
      <input id={id} type="range" min={0} max={1} step={0.05} value={value} disabled={disabled} onChange={(e) => onChange(+e.target.value)}
        style={{ "--fill": `${value * 100}%` } as React.CSSProperties} />
    </div>
  );
}

export function Segments<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: ReactNode; title?: string }[]; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="inline-flex max-w-full flex-wrap rounded-lg border border-line bg-night p-1">
      {options.map((o) => (
        <button key={o.value} type="button" title={o.title} aria-pressed={value === o.value} onClick={() => onChange(o.value)}
          className={cx("inline-flex min-h-9 items-center gap-1.5 rounded-md px-3 text-sm font-medium whitespace-nowrap transition-colors", value === o.value ? "bg-raised text-ink" : "text-soft hover:text-ink")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Loading({ label = "Loading" }: { label?: string }) {
  return (
    <div role="status" className="flex min-h-64 items-center justify-center gap-3 text-soft">
      <LoaderCircle className="animate-spin text-violet" size={22} aria-hidden /> {label}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cx("animate-pulse rounded-xl bg-raised/70", className)} />;
}

export function EmptyState({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-edge bg-raised/35 px-6 py-14 text-center">
      <h2 className="text-xl">{title}</h2>
      <p className="mx-auto mt-2 mb-5 max-w-[48ch] text-soft">{children}</p>
      {action}
    </div>
  );
}

export function ErrorNote({ children, retry }: { children: ReactNode; retry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-alert/40 bg-alert/10 px-4 py-3 text-[15px] shadow-[0_8px_24px_rgb(0_0_0_/_0.1)]">
      <CircleAlert size={19} className="shrink-0 text-alert" aria-hidden />
      <span className="min-w-0 flex-1 basis-56 [overflow-wrap:anywhere]">{children}</span>
      {retry && <Button look="secondary" onClick={retry}>Try again</Button>}
    </div>
  );
}

/** Asks before anything is deleted. Uses the browser's own modal, which traps focus and closes on Escape. */
export function Confirm({ open, title, children, action, onConfirm, onClose, busy }: {
  open: boolean; title: string; children: ReactNode; action: string; onConfirm: () => void; onClose: () => void; busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) ref.current?.showModal();
    else ref.current?.close();
  }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} className="m-auto w-[min(92vw,26rem)] rounded-xl border border-edge bg-panel p-6 text-ink backdrop:bg-night/80">
      <h2 className="text-xl">{title}</h2>
      <p className="mt-2 mb-6 text-soft">{children}</p>
      <div className="flex justify-end gap-2.5">
        <Button look="secondary" onClick={onClose}>Keep it</Button>
        <Button look="danger" onClick={onConfirm} busy={busy}>{action}</Button>
      </div>
    </dialog>
  );
}

export function Notice({ show, children, onClose }: { show: boolean; children: ReactNode; onClose: () => void }) {
  return (
    <AnimatePresence>
      {show && (
        <motion.div role="status" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
          className="mb-4 flex items-start gap-3 rounded-lg border border-line bg-raised px-4 py-3 text-[15px]">
          <div className="min-w-0 flex-1">{children}</div>
          <button type="button" aria-label="Dismiss" onClick={onClose} className="p-1 text-soft hover:text-ink"><X size={17} /></button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export { cx };
