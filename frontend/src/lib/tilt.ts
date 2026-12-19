/**
 * Cards marked with `data-tilt` lean towards the mouse in 3D, with a soft light where the pointer is.
 * One listener serves the whole app. Mouse only (touch screens scroll instead), and off for visitors
 * who prefer reduced motion. `data-tilt="4"` sets the largest lean in degrees (default 6).
 */
export function installTilt() {
  if (!matchMedia("(hover: hover) and (pointer: fine)").matches) return;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  let current: HTMLElement | null = null;

  const reset = (el: HTMLElement) => {
    el.style.removeProperty("--rx");
    el.style.removeProperty("--ry");
    el.classList.remove("tilting");
  };

  document.addEventListener("pointermove", (e) => {
    if (reduce.matches || e.pointerType !== "mouse") return;
    const el = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-tilt]") : null;
    if (current && current !== el) reset(current);
    current = el;
    if (!el) return;
    const b = el.getBoundingClientRect();
    const x = (e.clientX - b.left) / b.width, y = (e.clientY - b.top) / b.height;
    const max = Number(el.dataset.tilt) || 6;
    el.style.setProperty("--rx", `${((0.5 - y) * max).toFixed(2)}deg`);
    el.style.setProperty("--ry", `${((x - 0.5) * max).toFixed(2)}deg`);
    el.style.setProperty("--mx", `${(x * 100).toFixed(1)}%`);
    el.style.setProperty("--my", `${(y * 100).toFixed(1)}%`);
    el.classList.add("tilting");
  }, { passive: true });

  // The pointer left the window.
  document.addEventListener("pointerout", (e) => {
    if (!e.relatedTarget && current) { reset(current); current = null; }
  });
}
