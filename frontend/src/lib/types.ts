export type Camera = "mobile" | "dslr" | "telescope";
export type FrameKind = "light" | "dark" | "flat" | "bias";
export type Method = "starlet" | "nlm" | "bilateral" | "dncnn";
export type Grade = "low" | "moderate" | "high";
export type Stretch = "auto" | "on" | "off";

export interface Frame {
  id: string;
  kind: FrameKind;
  name: string;
  usable: boolean;
  issues: { level: "error" | "warning"; message: string }[];
}

export interface Photo {
  id: string;
  name: string;
  camera_type: Camera;
  sample: string | null;
  size_bytes: number;
  width: number;
  height: number;
  channels: number;
  format: string;
  bit_depth: number;
  linear: boolean;
  details: Record<string, string | number>;
  created_at: string;
  frames: Frame[];
  has_reference: boolean;
  has_analysis: boolean;
}

export interface Trail {
  id: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
  confidence: number;
  status: "confident" | "uncertain";
  note: string;
}

export interface Advice {
  enabled: boolean;
  strength?: number;
  darken?: number;
  neutralise?: boolean;
  reason: string;
}

export interface AnalysisReport {
  image: { width: number; height: number; megapixels: number; channels: number; format: string; bit_depth: number; linear: boolean; metadata: Record<string, string | number> };
  noise: { sigma: number; relative: number; grade: Grade; per_channel: { channel: string; sigma: number }[] };
  background: { level: number[]; gradient: number; grade: Grade; colour_cast: number; possible_structure_fraction: number; horizontal: number[]; vertical: number[] };
  vignetting: { corner_darkening: number; grade: Grade };
  illumination: { unevenness: number; grade: Grade };
  hot_pixels: { count: number; per_million: number; grade: Grade; positions: [number, number][] };
  satellites: { trails: Trail[]; confident: number; uncertain: number };
  stars: { count: number };
  clipping: { white_percent: number; black_percent: number };
  histogram: Record<string, number>[];
  channels: string[];
  frames: Record<FrameKind, number>;
  recommended: Record<"noise" | "background" | "satellites" | "hot_pixels" | "dark" | "flat" | "bias" | "stack", Advice>;
  seconds: number;
}

export interface Settings {
  noise: boolean;
  noise_strength: number;
  noise_method: Method;
  background: boolean;
  background_strength: number;
  background_darken: number;
  background_neutralise: boolean;
  satellites: boolean;
  satellite_ids: number[] | null;
  satellite_method: "subtract" | "inpaint";
  hot_pixels: boolean;
  hot_pixel_strength: number;
  dark: boolean;
  flat: boolean;
  bias: boolean;
  stack: boolean;
}

export interface Step {
  operation: string;
  status: "applied" | "skipped" | "nothing_found";
  detail: string;
  seconds: number;
  formula?: string;
}

export interface Quality {
  mse: number;
  psnr_db: number | null;
  ssim: number;
}

export interface Validation {
  verdict: "clear" | "review";
  summary: string;
  concerns: string[];
  stars: {
    original: number; result: number; matched: number; matched_percent: number | null; missing: number; missing_unexplained: number;
    new: number; new_unexplained: number; hot_pixels_excluded: number; on_trail_excluded: number;
    median_shift_px: number | null; p95_shift_px: number | null; median_brightness_ratio: number | null;
  };
  pixels: { heavily_altered_percent: number; hot_pixels_repaired: number; trail_percent: number; no_data_pixels: number };
  denoise_guard: { pixels_limited_fraction: number; new_sources_reverted: number; stars_restored: number } | null;
  noise: { before: number; after: number };
  similarity_to_original: Quality;
  reference: { before: Quality; after: Quality; note: string } | null;
  review: { kind: string; x: number; y: number; radius: number; detail: string }[];
  regions: { x: number; y: number; width: number; height: number; area: number; cause: string }[];
  limits: string[];
}

export interface Job {
  id: string;
  status: "queued" | "running" | "done" | "failed";
  progress: number;
  message: string;
  log: { time: string; message: string }[];
  settings: Settings;
  auto: boolean;
  created_at: string;
  finished_at: string | null;
  image: Photo;
  result: { width: number; height: number; seconds: number; calibrated: boolean; steps: Step[]; trails: Trail[]; validation: Validation } | null;
}

export interface HistoryItem {
  id: string;
  image_id: string;
  image_name: string;
  sample: string | null;
  status: Job["status"];
  auto: boolean;
  operations: string[];
  verdict: "clear" | "review" | null;
  seconds: number | null;
  created_at: string;
}

export interface Stats {
  images: number;
  runs: number;
  completed: number;
  failed: number;
  average_seconds: number | null;
  operations: { operation: string; count: number }[];
  by_day: { day: string; count: number }[];
  trails_removed: number;
  hot_pixels_repaired: number;
  needs_review: number;
}

export interface Model {
  id: Method;
  name: string;
  kind: "classical" | "neural";
  status: "ready" | "not_trained";
  description: string;
  card: { parameters?: number; training_data?: string; metrics?: Record<string, { scores?: Record<string, Quality> }> };
}

export interface Formats {
  groups: { name: string; extensions: string[] }[];
  max_upload_mb: number;
  max_megapixels: number;
  max_frames_per_kind: number;
  samples: { id: string; title: string; description: string; kind: string; camera_type: Camera }[];
}
