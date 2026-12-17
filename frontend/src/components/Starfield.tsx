import { useEffect, useRef } from "react";

/** A still, decorative sky. Drawn once per resize, so it costs nothing while you work. */
export function Starfield({ density = 1 }: { density?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const draw = () => {
      const ratio = Math.min(devicePixelRatio, 2);
      const w = innerWidth, h = innerHeight;
      canvas.width = w * ratio;
      canvas.height = h * ratio;
      const g = canvas.getContext("2d")!;
      g.scale(ratio, ratio);
      let seed = 7;
      const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < (w * h * density) / 5200; i++) {
        const size = 0.35 + random() ** 6 * 1.3;
        g.globalAlpha = 0.18 + random() * 0.45;
        g.fillStyle = random() > 0.75 ? "#b3a1ff" : random() > 0.8 ? "#ffd9a8" : "#e8ecff";
        g.beginPath();
        g.arc(random() * w, random() * h, size, 0, 7);
        g.fill();
      }
    };
    draw();
    addEventListener("resize", draw);
    return () => removeEventListener("resize", draw);
  }, [density]);
  return <canvas ref={ref} aria-hidden className="pointer-events-none fixed inset-0 size-full" />;
}
