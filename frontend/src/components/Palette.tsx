import { AnimatePresence, motion } from "framer-motion";
import { CornerDownLeft, FileImage, History, Home, Images, Keyboard, LayoutDashboard, Search, Sparkles, Upload } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

import { api } from "../lib/api";
import { skipSplash } from "./Splash";
import { cx } from "./ui";

/** Opens the quick search from anywhere, for example a header button. */
export const openPalette = () => window.dispatchEvent(new Event("astrofix:palette"));

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
export const PALETTE_KEYS = isMac ? "⌘K" : "Ctrl K";

interface Item { id: string; label: string; hint?: string; icon: ReactNode; to?: string; run?: () => void }

const PAGES: Item[] = [
  { id: "home", label: "Home", hint: "Page", icon: <Home size={17} />, to: "/" },
  { id: "dashboard", label: "Dashboard", hint: "Page", icon: <LayoutDashboard size={17} />, to: "/dashboard" },
  { id: "upload", label: "Upload a photo", hint: "Page", icon: <Upload size={17} />, to: "/upload" },
  { id: "sample", label: "Try a sample photo", hint: "Page", icon: <Images size={17} />, to: "/upload#samples" },
  { id: "history", label: "History", hint: "Page", icon: <History size={17} />, to: "/history" },
];

const SHORTCUTS: [string, string][] = [
  [PALETTE_KEYS, "Open quick search"],
  ["?", "Show these shortcuts"],
  ["Space (hold)", "See the original photo"],
  ["← →", "Move the before and after divider"],
  ["+  −", "Zoom in and out"],
  ["0", "Fit the whole picture"],
  ["F", "Full screen, and back"],
  ["Esc", "Close a window or leave full screen"],
];

/**
 * Quick search (Ctrl K or ⌘K): jump to any page or recent photo by typing a few letters.
 * Press ? (outside a text box) for the keyboard shortcuts. Viewer shortcuts work on the photo under the mouse.
 */
export function Palette() {
  const [open, setOpen] = useState<false | "search" | "keys">(false);
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const [recent, setRecent] = useState<Item[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const back = useRef<HTMLElement | null>(null);
  const go = useNavigate();

  useEffect(() => {
    const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => (o === "search" ? false : "search"));
      } else if (e.key === "?" && !typing(e.target)) {
        e.preventDefault();
        setOpen((o) => (o === "keys" ? false : "keys"));
      }
    };
    const fromButton = () => setOpen("search");
    window.addEventListener("keydown", key);
    window.addEventListener("astrofix:palette", fromButton);
    return () => { window.removeEventListener("keydown", key); window.removeEventListener("astrofix:palette", fromButton); };
  }, []);

  // Each time it opens: remember where focus was, start fresh, and fetch the latest photos and results.
  useEffect(() => {
    if (!open) { back.current?.focus?.(); return; }
    back.current = document.activeElement as HTMLElement | null;
    setQuery("");
    setAt(0);
    if (open !== "search") return;
    let live = true;
    Promise.allSettled([api.history(), api.photos()]).then(([h, p]) => {
      if (!live) return;
      const items: Item[] = [];
      if (h.status === "fulfilled") {
        for (const r of h.value.slice(0, 8)) {
          items.push({ id: `job-${r.id}`, label: r.image_name, hint: r.status === "done" ? "Result" : "Processing", icon: <Sparkles size={17} />,
            to: r.status === "done" ? `/results/${r.id}` : `/studio/${r.image_id}?run=${r.id}` });
        }
      }
      if (p.status === "fulfilled") {
        for (const ph of p.value.slice(0, 8)) items.push({ id: `photo-${ph.id}`, label: ph.name, hint: "Photo", icon: <FileImage size={17} />, to: `/studio/${ph.id}` });
      }
      setRecent(items);
    });
    return () => { live = false; };
  }, [open]);

  const items = useMemo(() => {
    const all = [...PAGES, ...recent, { id: "keys", label: "Keyboard shortcuts", hint: "?", icon: <Keyboard size={17} />, run: () => setOpen("keys") }];
    const q = query.trim().toLowerCase();
    return q ? all.filter((i) => `${i.label} ${i.hint ?? ""}`.toLowerCase().includes(q)) : all;
  }, [query, recent]);

  const choose = (i: Item | undefined) => {
    if (!i) return;
    if (i.run) { i.run(); return; }
    setOpen(false);
    if (i.to === "/") skipSplash();
    if (i.to) go(i.to);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div key="veil" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}
          className="fixed inset-0 z-[60] grid items-start justify-items-center bg-night/55 px-4 pt-[12vh] backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}
          onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setOpen(false); } }}>
          <motion.div role="dialog" aria-modal="true" aria-label={open === "keys" ? "Keyboard shortcuts" : "Quick search"}
            initial={{ opacity: 0, y: -8, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -8, scale: 0.98 }} transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="glass-strong w-full max-w-xl overflow-hidden rounded-2xl shadow-[0_30px_80px_-20px_rgb(0_0_0/0.8),inset_0_1px_0.5px_rgb(255_255_255/0.25)]">
            {open === "keys" ? (
              <div className="p-5">
                <h2 className="flex items-center gap-2.5 text-lg"><Keyboard size={19} className="text-ice" aria-hidden /> Keyboard shortcuts</h2>
                <dl className="mt-4 divide-y divide-line">
                  {SHORTCUTS.map(([k, v]) => (
                    <div key={k} className="flex items-center justify-between gap-4 py-2.5 text-[15px]">
                      <dt className="text-soft">{v}</dt>
                      <dd><kbd className="glass-ios readout rounded-md px-2 py-0.5 text-[13px]">{k}</kbd></dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-4 text-sm text-faint">Photo shortcuts work on the photo under the mouse. Press Esc to close.</p>
                <button type="button" autoFocus onClick={() => setOpen(false)} className="sr-only">Close</button>
              </div>
            ) : (
              <>
                <label className="flex items-center gap-3 border-b border-line px-4">
                  <Search size={19} className="shrink-0 text-faint" aria-hidden />
                  <input ref={input} autoFocus value={query} placeholder="Search pages and photos" aria-label="Search pages and photos"
                    role="combobox" aria-expanded="true" aria-controls="palette-list" aria-activedescendant={items[at] ? `palette-${items[at].id}` : undefined}
                    onChange={(e) => { setQuery(e.target.value); setAt(0); }}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowDown") { e.preventDefault(); setAt((a) => Math.min(items.length - 1, a + 1)); }
                      else if (e.key === "ArrowUp") { e.preventDefault(); setAt((a) => Math.max(0, a - 1)); }
                      else if (e.key === "Enter") { e.preventDefault(); choose(items[at]); }
                    }}
                    className="h-14 min-w-0 flex-1 bg-transparent text-[16px] text-ink outline-none placeholder:text-faint" />
                  <kbd className="glass-ios readout hidden rounded-md px-2 py-0.5 text-xs text-faint sm:block">Esc</kbd>
                </label>
                <ul id="palette-list" role="listbox" aria-label="Results" className="max-h-[50vh] overflow-y-auto p-2">
                  {items.length === 0 && <li className="px-3 py-6 text-center text-soft">Nothing matches “{query}”.</li>}
                  {items.map((i, n) => (
                    <li key={i.id} id={`palette-${i.id}`} role="option" aria-selected={n === at}
                      onMouseMove={() => setAt(n)} onClick={() => choose(i)}
                      className={cx("flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-[15px]", n === at ? "glass-thumb" : "text-soft")}>
                      <span className="text-ice" aria-hidden>{i.icon}</span>
                      <span className="min-w-0 flex-1 truncate">{i.label}</span>
                      {i.hint && <span className="text-sm text-faint">{i.hint}</span>}
                      {n === at && <CornerDownLeft size={15} className="text-faint" aria-hidden />}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
