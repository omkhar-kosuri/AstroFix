import { CircleAlert, CircleCheck, Plus, Trash2, TriangleAlert } from "lucide-react";
import { useRef, useState } from "react";

import { api } from "../lib/api";
import { FRAMES } from "../lib/format";
import type { FrameKind, Photo } from "../lib/types";
import { Button, ErrorNote } from "./ui";

const KINDS: FrameKind[] = ["dark", "flat", "bias", "light"];

/** Add and check calibration frames for one photo. */
export function Frames({ photo, accept, onChange }: { photo: Photo; accept: string; onChange: () => void }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {KINDS.map((k) => <FrameSlot key={k} kind={k} photo={photo} accept={accept} onChange={onChange} />)}
    </div>
  );
}

function FrameSlot({ kind, photo, accept, onChange }: { kind: FrameKind; photo: Photo; accept: string; onChange: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const frames = photo.frames.filter((f) => f.kind === kind);

  const add = async (files: File[]) => {
    if (!files.length) return;
    setBusy(true);
    setError(undefined);
    try {
      const r = await api.addFrames(photo.id, kind, files);
      if (r.rejected.length) setError(r.rejected.map((x) => `${x.name}: ${x.reason}`).join(" "));
      onChange();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const drop = async (id: string) => {
    try {
      await api.deleteFrame(photo.id, id);
      onChange();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="flex min-w-0 flex-col rounded-lg border border-line bg-night/50 p-4"
      onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); add([...e.dataTransfer.files]); }}>
      <div className="flex items-start justify-between gap-3">
        <h4 className="font-semibold">{FRAMES[kind].name}</h4>
        {frames.length > 0 && <span className="readout text-sm text-soft">{frames.filter((f) => f.usable).length} of {frames.length} usable</span>}
      </div>
      <p className="mt-1 mb-3 text-sm text-soft">{FRAMES[kind].help}</p>
      {frames.length > 0 && (
        <ul className="mb-3 max-h-52 space-y-2 overflow-y-auto">
          {frames.map((f) => {
            const worst = f.issues.some((i) => i.level === "error") ? "error" : f.issues.length ? "warning" : "ok";
            const Icon = worst === "error" ? CircleAlert : worst === "warning" ? TriangleAlert : CircleCheck;
            return (
              <li key={f.id} className="flex gap-2 text-sm">
                <Icon size={17} aria-label={worst === "error" ? "Cannot be used" : worst === "warning" ? "Usable with care" : "Compatible"}
                  className={worst === "error" ? "mt-0.5 shrink-0 text-alert" : worst === "warning" ? "mt-0.5 shrink-0 text-sodium" : "mt-0.5 shrink-0 text-clear"} />
                <div className="min-w-0 flex-1">
                  <div className="truncate" title={f.name}>{f.name}</div>
                  {f.issues.map((i) => <p key={i.message} className="text-soft">{i.message}</p>)}
                </div>
                <button type="button" aria-label={`Remove ${f.name}`} onClick={() => drop(f.id)} className="size-8 shrink-0 text-faint hover:text-alert"><Trash2 size={16} className="mx-auto" /></button>
              </li>
            );
          })}
        </ul>
      )}
      {error && <div className="mb-3"><ErrorNote>{error}</ErrorNote></div>}
      <input ref={input} type="file" multiple accept={accept} className="sr-only" tabIndex={-1} aria-label={`Add ${FRAMES[kind].name.toLowerCase()}`}
        onChange={(e) => { add([...(e.target.files ?? [])]); e.target.value = ""; }} />
      <Button look="secondary" busy={busy} className="mt-auto self-start" onClick={() => input.current?.click()}>{!busy && <Plus size={17} aria-hidden />}{busy ? "Checking" : "Add files"}</Button>
    </div>
  );
}
