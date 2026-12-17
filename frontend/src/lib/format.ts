import type { Camera, FrameKind } from "./types";

export const OPERATIONS: Record<string, string> = {
  dark: "Dark frames",
  flat: "Flat frames",
  bias: "Bias frames",
  stack: "Stacking",
  hot_pixels: "Hot pixels",
  satellites: "Satellite trails",
  background: "Background glow",
  noise: "Noise",
  validation: "Star check",
};

export const CAMERAS: Record<Camera, string> = { mobile: "Phone", dslr: "DSLR or mirrorless", telescope: "Telescope" };

export const FRAMES: Record<FrameKind, { name: string; help: string }> = {
  dark: { name: "Dark frames", help: "Same exposure time and ISO as your photo, with the lens cap on. Removes hot pixels and sensor glow." },
  flat: { name: "Flat frames", help: "A photo of an evenly lit white surface at the same focus. Removes dust shadows and dark corners." },
  bias: { name: "Bias frames", help: "The shortest exposure your camera allows, with the lens cap on. Removes the sensor's fixed pattern." },
  light: { name: "Extra light frames", help: "More photos of the same sky. They are aligned and averaged, which is the only step that adds real detail." },
};

export const percent = (v: number, digits = 0) => `${(v * 100).toFixed(digits)}%`;
export const count = (v: number) => v.toLocaleString("en");
export const bytes = (v: number) => (v > 1e6 ? `${(v / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(v / 1e3))} KB`);
export const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
export const decibels = (v: number | null) => (v === null ? "Identical" : `${v.toFixed(1)} dB`);
export function ago(iso: string) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  const [n, u] = s < 3600 ? [s / 60, "minute"] : s < 86400 ? [s / 3600, "hour"] : [s / 86400, "day"];
  const v = Math.floor(n);
  return `${v} ${u}${v === 1 ? "" : "s"} ago`;
}
