import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { createContext, useContext, useEffect, useRef, useState } from "react";

import { checkServer, PlanetMark } from "./Shell";

// Kept in memory only: a reload shows the opening screen again (good for demos),
// but moving around inside the app and returning to "/" does not.
let seen = false;

/** Go to the main page without the opening screen, for example from the logo. */
export const skipSplash = () => { seen = true; };

const EASE = [0.22, 1, 0.36, 1] as const;

/** True while the opening screen covers the page, so the page can hold its own intro animations until it is gone. */
const Covered = createContext(false);
export const useSplashOpen = () => useContext(Covered);

/** Full-screen opening: the AstroFix mark and name first, the website after "Explore". */
export function Splash({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(!seen);
  const button = useRef<HTMLButtonElement>(null);

  const enter = () => {
    seen = true;
    setOpen(false);
  };

  // Wake the processing server while the visitor reads the opening screen. Errors are ignored here;
  // the status pill in the app reports them.
  useEffect(() => {
    if (open) void checkServer();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!open) return;
    document.body.style.overflow = "hidden";
    const t = window.setTimeout(() => button.current?.focus(), 900);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && enter();
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      window.clearTimeout(t);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <>
      <AnimatePresence>
        {open && (
          <motion.div
            key="splash"
            role="dialog"
            aria-modal="true"
            aria-label="AstroFix AI"
            initial={{ opacity: 1 }}
            exit={{ opacity: 0, scale: 1.06, filter: "blur(10px)" }}
            transition={{ duration: 0.7, ease: EASE }}
            className="fixed inset-0 z-50 grid place-items-center overflow-hidden bg-night"
          >
            <div aria-hidden className="pointer-events-none absolute inset-0">
              <div className="absolute -top-[20%] -left-[10%] size-[60vmax] rounded-full bg-[radial-gradient(closest-side,rgb(56_189_248/0.34),transparent)] blur-2xl" />
              <div className="absolute -right-[18%] -bottom-[25%] size-[55vmax] rounded-full bg-[radial-gradient(closest-side,rgb(37_99_235/0.28),transparent)] blur-2xl" />
              <div className="absolute inset-0 opacity-70 [background-image:radial-gradient(1px_1px_at_12%_22%,#fff_50%,transparent),radial-gradient(1px_1px_at_68%_14%,#cfdcff_50%,transparent),radial-gradient(1.5px_1.5px_at_84%_62%,#fff_50%,transparent),radial-gradient(1px_1px_at_32%_78%,#a3bdff_50%,transparent),radial-gradient(1px_1px_at_52%_44%,#fff_50%,transparent),radial-gradient(1px_1px_at_92%_88%,#cfdcff_50%,transparent),radial-gradient(1px_1px_at_6%_64%,#fff_50%,transparent)] [background-size:640px_640px]" />
            </div>

            <div className="relative flex flex-col items-center px-6 text-center">
              <motion.div
                initial={{ opacity: 0, scale: 0.6 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.8, ease: EASE }}
                className="relative grid size-28 place-items-center rounded-[34px] border border-white/15 bg-[linear-gradient(160deg,#13233a,#060a12)] shadow-[0_20px_70px_-12px_rgb(56_189_248/0.7),inset_0_1px_0.5px_rgb(255_255_255/0.4)] sm:size-32"
              >
                <PlanetMark className="size-20 sm:size-24" />
                <motion.span
                  aria-hidden
                  initial={{ opacity: 0.6, scale: 1 }}
                  animate={{ opacity: 0, scale: 1.9 }}
                  transition={{ duration: 2.2, delay: 0.6, repeat: Infinity, ease: "easeOut" }}
                  className="absolute inset-0 rounded-[34px] border border-ice/70"
                />
              </motion.div>

              <motion.h1
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.7, delay: 0.35, ease: EASE }}
                className="mt-9 font-display text-[clamp(3rem,9vw,6.5rem)] leading-none font-medium tracking-[-0.045em]"
              >
                AstroFix<span className="text-ice"> AI</span>
              </motion.h1>

              <motion.p
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.7, delay: 0.6, ease: EASE }}
                className="mt-5 max-w-[34ch] text-lg text-soft sm:text-xl"
              >
                Clean the noise. Preserve the universe.
              </motion.p>

              <motion.button
                ref={button}
                type="button"
                onClick={enter}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6, delay: 0.95, ease: EASE }}
                className="group mt-12 inline-flex min-h-12 items-center gap-2.5 rounded-full glass-tint px-8 text-[17px] font-medium transition-transform hover:-translate-y-0.5 active:translate-y-0"
              >
                Explore
                <ArrowRight size={18} aria-hidden className="transition-transform group-hover:translate-x-1" />
              </motion.button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <Covered.Provider value={open}>{children}</Covered.Provider>
    </>
  );
}
