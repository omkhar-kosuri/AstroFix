import { AnimatePresence, motion } from "framer-motion";
import { ArrowUpRight, Check, ChevronDown, CircleAlert, LoaderCircle, TriangleAlert, X } from "lucide-react";
import { type ButtonHTMLAttributes, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

const LOOK = {
  primary: "bg-white text-night shadow-[0_8px_24px_-10px_rgb(255_255_255/0.5)] hover:bg-ice",
  accent: "bg-accent text-white shadow-[0_10px_30px_-8px_rgb(49_112_255/0.85),inset_0_1px_0_rgb(255_255_255/0.25)] hover:bg-[#4d85ff]",
  secondary: "glass text-ink hover:border-edge hover:bg-raised",
  quiet: "text-soft hover:bg-raised hover:text-ink",
  danger: "bg-alert/15 text-[#ffd2cd] border border-alert/50 hover:bg-alert/25",
};
const SHAPE = "inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 text-[15px] font-medium whitespace-nowrap transition-[color,background-color,border-color,transform] duration-150 ease-out active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45";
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

/** A small section name with a glowing dot, as used across the site. */
export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cx("eyebrow", className)}><span className="glow-dot" aria-hidden />{children}</p>;
}

/** A panel of smoked glass. ``to`` adds the corner arrow that opens the full view. */
export function Card({ className, children, title, aside, to, sub }: { className?: string; children: ReactNode; title?: ReactNode; aside?: ReactNode; to?: string; sub?: ReactNode }) {
  return (
    <section className={cx("glass min-w-0 rounded-xl p-5", className)}>
      {(title || to) && (
        <header className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            {title && <h3 className="text-[17px] leading-snug">{title}</h3>}
            {sub && <p className="mt-0.5 text-sm text-faint">{sub}</p>}
          </div>
          <div className="flex items-center gap-2">
            {aside}
            {to && (
              <Link to={to} aria-label="Open" className="grid size-8 place-items-center rounded-full text-soft hover:bg-raised hover:text-ink">
                <ArrowUpRight size={18} strokeWidth={1.5} aria-hidden />
              </Link>
            )}
          </div>
        </header>
      )}
      {children}
    </section>
  );
}

export function PageHead({ title, children, actions }: { title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-7 flex flex-wrap items-end justify-between gap-5">
      <div className="min-w-0">
        <h1 className="text-[36px] leading-[1.05] sm:text-[52px]">{title}</h1>
        {children && <div className="mt-2 max-w-[65ch] text-soft">{children}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-2.5">{actions}</div>}
    </header>
  );
}

const TONE = {
  clear: "text-clear border-clear/30 bg-clear/[0.12]",
  look: "text-sodium border-sodium/30 bg-sodium/[0.12]",
  alert: "text-alert border-alert/35 bg-alert/[0.14]",
  plain: "text-soft border-line bg-raised",
};
export function Tag({ tone = "plain", children }: { tone?: keyof typeof TONE; children: ReactNode }) {
  return <span className={cx("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[13px] font-medium whitespace-nowrap", TONE[tone])}>{children}</span>;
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
      className={cx("relative h-6 w-11 shrink-0 rounded-full border transition-colors disabled:opacity-40", on ? "border-accent bg-accent shadow-[0_0_14px_-2px_rgb(49_112_255/0.8)]" : "border-edge bg-raised")}>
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
    <div role="group" aria-label={label} className="glass inline-flex max-w-full flex-wrap rounded-full p-1">
      {options.map((o) => (
        <button key={o.value} type="button" title={o.title} aria-pressed={value === o.value} onClick={() => onChange(o.value)}
          className={cx("inline-flex min-h-9 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium whitespace-nowrap transition-colors", value === o.value ? "bg-accent text-white shadow-[0_0_16px_-4px_rgb(49_112_255/0.9)]" : "text-soft hover:text-ink")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** A button that shows or hides less-used content. Closed by default; nothing inside is drawn until opened. */
export function Reveal({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className={className}>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}
        className="glass inline-flex min-h-11 items-center gap-2 rounded-lg px-4 text-[15px] font-medium text-soft hover:border-edge hover:text-ink">
        <ChevronDown size={18} aria-hidden className={cx("transition-transform duration-200", open && "rotate-180")} />{label}
      </button>
      <div id={id} hidden={!open} className="mt-4">{open && children}</div>
    </div>
  );
}

export function Loading({ label = "Loading" }: { label?: string }) {
  return (
    <div role="status" className="flex min-h-64 items-center justify-center gap-3 text-soft">
      <LoaderCircle className="animate-spin text-faint" size={22} aria-hidden /> {label}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cx("animate-pulse rounded-xl bg-white/[0.06]", className)} />;
}

export function EmptyState({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-edge bg-night/30 px-6 py-14 text-center backdrop-blur-md">
      <h2 className="text-xl">{title}</h2>
      <p className="mx-auto mt-2 mb-5 max-w-[48ch] text-soft">{children}</p>
      {action}
    </div>
  );
}

export function ErrorNote({ children, retry }: { children: ReactNode; retry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-alert/40 bg-alert/15 px-4 py-3 text-[15px] backdrop-blur-xl">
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
    <dialog ref={ref} onClose={onClose} className="glass-strong m-auto w-[min(92vw,26rem)] rounded-xl p-6 text-ink backdrop:bg-night/70 backdrop:backdrop-blur-sm">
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
          className="glass mb-4 flex items-start gap-3 rounded-xl px-4 py-3 text-[15px]">
          <div className="min-w-0 flex-1">{children}</div>
          <button type="button" aria-label="Dismiss" onClick={onClose} className="p-1 text-soft hover:text-ink"><X size={17} /></button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export { cx };
