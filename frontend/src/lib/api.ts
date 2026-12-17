import type { AnalysisReport, Camera, Formats, Frame, FrameKind, HistoryItem, Job, Model, Photo, Settings, Stats, Stretch, Validation } from "./types";

const BASE = `${(import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "")}/api`;

export class ApiError extends Error {}

/**
 * An anonymous, random key for this browser. The server lists and deletes only the photos uploaded with it,
 * so visitors never see each other's work. It identifies nobody and is never sent anywhere else.
 */
const VISITOR = (() => {
  const made = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  try {
    const kept = localStorage.getItem("astrofix-visitor");
    if (kept && /^[0-9a-f]{32}$/.test(kept)) return kept;
    const key = made();
    localStorage.setItem("astrofix-visitor", key);
    return key;
  } catch {
    return made(); // storage blocked: private for this visit only
  }
})();
const IDENTITY = { "X-AstroFix-Client": VISITOR };

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(BASE + path, { ...init, headers: { ...IDENTITY, ...init?.headers } });
  } catch {
    throw new ApiError("The processing server is not responding. Check that the backend is running, then try again.");
  }
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    // The dev proxy answers 500 with no JSON when the backend is down.
    throw new ApiError(body?.detail ?? "The processing server is not responding. Check that the backend is running, then try again.");
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

const post = <T>(path: string, body: unknown = {}) =>
  request<T>(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const remove = (path: string) => request<void>(path, { method: "DELETE" });

/** fetch cannot report upload progress, so uploads use XMLHttpRequest. */
function send<T>(path: string, form: FormData, onProgress?: (fraction: number) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("POST", BASE + path);
    x.setRequestHeader("X-AstroFix-Client", VISITOR);
    x.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    x.onerror = () => reject(new ApiError("The upload was interrupted. Check that the backend is running, then try again."));
    x.onload = () => {
      let body: any = null;
      try {
        body = JSON.parse(x.responseText);
      } catch {
        /* handled below */
      }
      if (x.status >= 200 && x.status < 300 && body) resolve(body);
      else reject(new ApiError(body?.detail ?? "The processing server did not accept the upload. Check that the backend is running."));
    };
    x.send(form);
  });
}

export const api = {
  health: () => request<{ status: string }>("/health"),
  formats: () => request<Formats>("/formats"),
  models: () => request<Model[]>("/models"),
  stats: () => request<Stats>("/stats"),
  photos: () => request<Photo[]>("/images?limit=12"),
  photo: (id: string) => request<Photo>(`/images/${id}`),
  deletePhoto: (id: string) => remove(`/images/${id}`),
  sample: (name: string) => post<Photo>(`/images/samples/${name}`),
  upload(file: File, camera: Camera, onProgress?: (f: number) => void) {
    const form = new FormData();
    form.append("file", file);
    form.append("camera_type", camera);
    return send<Photo>("/images", form, onProgress);
  },
  addFrames(id: string, kind: FrameKind, files: File[], onProgress?: (f: number) => void) {
    const form = new FormData();
    form.append("kind", kind);
    files.forEach((f) => form.append("files", f));
    return send<{ added: Frame[]; rejected: { name: string; reason: string }[] }>(`/images/${id}/frames`, form, onProgress);
  },
  deleteFrame: (id: string, frame: string) => remove(`/images/${id}/frames/${frame}`),
  analyse: (id: string) => post<AnalysisReport>(`/images/${id}/analysis`),
  process: (id: string, settings: Settings | "auto") => post<Job>(`/images/${id}/process`, settings === "auto" ? { auto: true } : settings),
  job: (id: string) => request<Job>(`/jobs/${id}`),
  addReference(id: string, file: File) {
    const form = new FormData();
    form.append("file", file);
    return send<Validation["reference"]>(`/jobs/${id}/reference`, form);
  },
  history: () => request<HistoryItem[]>("/history?limit=100"),
  deleteJob: (id: string) => remove(`/history/${id}`),
  clearHistory: () => remove("/history"),
};

export const urls = {
  photo: (id: string, stretch: Stretch = "auto", size = 2000) => `${BASE}/images/${id}/preview?stretch=${stretch}&size=${size}`,
  result: (id: string, view: "result" | "original" | "difference" | "changes" = "result", stretch: Stretch = "auto", size = 2000) =>
    `${BASE}/jobs/${id}/preview?view=${view}&stretch=${stretch}&size=${size}`,
  original: (id: string) => `${BASE}/images/${id}/original`,
  download: (id: string, format: string, stretched: boolean) => `${BASE}/jobs/${id}/download?format=${format}&stretched=${stretched}`,
  report: (id: string, format: "html" | "json") => `${BASE}/jobs/${id}/report?format=${format}`,
};
