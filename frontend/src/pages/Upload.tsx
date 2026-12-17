import { ArrowRight, Camera, FileLock2, ImageUp, Smartphone, Telescope } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";

import { Frames } from "../components/Frames";
import { Samples } from "../components/Samples";
import { Button, Card, cx, ErrorNote, LinkButton, PageHead } from "../components/ui";
import { api, urls } from "../lib/api";
import { bytes, CAMERAS } from "../lib/format";
import { useLoad, useTitle } from "../lib/hooks";
import type { Camera as CameraType, Photo } from "../lib/types";

const ICONS = { mobile: Smartphone, dslr: Camera, telescope: Telescope };

export default function Upload() {
  useTitle("Upload");
  const { hash } = useLocation();
  const { data: formats, error: offline, reload } = useLoad(api.formats);
  const [camera, setCamera] = useState<CameraType>("mobile");
  const [photo, setPhoto] = useState<Photo>();
  const [progress, setProgress] = useState<number>();
  const [error, setError] = useState<string>();
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const known = formats?.groups.flatMap((g) => g.extensions) ?? [];
  const accept = known.join(",");

  useEffect(() => {
    if (hash === "#samples" && formats) document.getElementById("samples")?.scrollIntoView();
  }, [hash, formats]);

  const take = async (files: File[]) => {
    setError(undefined);
    const file = files[0];
    if (!file || progress !== undefined) return;
    const ext = "." + (file.name.split(".").pop() ?? "").toLowerCase();
    if (files.length > 1) return setError("Add one photo here. Extra photos of the same sky can be added as light frames in the next step.");
    if (known.length && !known.includes(ext)) return setError(`${ext} files are not supported. Use JPEG, PNG, TIFF, FITS or a camera RAW file.`);
    if (formats && file.size > formats.max_upload_mb * 1048576) return setError(`This file is ${bytes(file.size)}. The limit is ${formats.max_upload_mb} MB.`);
    setProgress(0);
    try {
      setPhoto(await api.upload(file, camera, setProgress));
    } catch (e) {
      setError((e as Error).message);
    }
    setProgress(undefined);
  };
  const refresh = async () => photo && setPhoto(await api.photo(photo.id));

  if (photo) {
    return (
      <>
        <PageHead title="Photo ready" actions={
          <>
            <Button look="secondary" onClick={() => setPhoto(undefined)}>Choose another</Button>
            <LinkButton to={`/analysis/${photo.id}`}>Analyse this photo <ArrowRight size={18} aria-hidden /></LinkButton>
          </>
        }>You can analyse it now, or add calibration frames first.</PageHead>
        <div className="grid items-start gap-6 lg:grid-cols-[1fr_1.3fr]">
          <Card>
            <img src={urls.photo(photo.id, "auto", 1000)} alt={`Preview of ${photo.name}`} className="w-full rounded-lg bg-black" />
            <h3 className="mt-4 [overflow-wrap:anywhere]">{photo.name}</h3>
            <p className="mt-1 text-sm text-soft">{photo.width} x {photo.height}, {photo.format}, {photo.bit_depth}-bit, {bytes(photo.size_bytes)}</p>
            <p className="text-sm text-soft">{CAMERAS[photo.camera_type]}{photo.details.exposure_s ? `, ${photo.details.exposure_s} s exposure` : ""}{photo.details.iso ? `, ISO ${photo.details.iso}` : ""}</p>
            {photo.linear && <p className="mt-3 text-sm text-soft">This is a dark, unprocessed file, so the preview is brightened for viewing. The data itself is unchanged.</p>}
          </Card>
          <Card title="Calibration frames (optional)">
            <p className="mb-4 max-w-[65ch] text-soft">Skip this if you have none. Anything you add is checked against your photo first, and frames that do not match are never used.</p>
            <Frames photo={photo} accept={accept} onChange={refresh} />
          </Card>
        </div>
      </>
    );
  }

  return (
    <>
      <PageHead title="Upload a photo">One night-sky photo from any camera. Your original stays untouched while you explore the corrections.</PageHead>
      {offline && <div className="mb-5"><ErrorNote retry={reload}>{offline}</ErrorNote></div>}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div>
          <fieldset className="mb-5">
            <legend className="mb-2 font-semibold">What did you take it with?</legend>
            <div className="grid gap-3 sm:grid-cols-3">
              {(Object.keys(CAMERAS) as CameraType[]).map((c) => {
                const Icon = ICONS[c];
                return (
                  <label key={c} className={cx("flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border px-4 font-medium shadow-[inset_0_1px_0_rgb(255_255_255_/_0.02)] transition-colors has-focus-visible:outline-2 has-focus-visible:outline-electric", camera === c ? "border-violet bg-violet/15 text-ink" : "border-line bg-panel/70 text-soft hover:border-edge hover:text-ink")}>
                    <input type="radio" name="camera" value={c} checked={camera === c} onChange={() => setCamera(c)} className="sr-only" />
                    <Icon size={21} className={camera === c ? "text-lilac" : "text-faint"} aria-hidden /> {CAMERAS[c]}
                  </label>
                );
              })}
            </div>
          </fieldset>
          <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); take([...e.dataTransfer.files]); }}
            className={cx("relative grid min-h-80 place-items-center overflow-hidden rounded-2xl border-2 border-dashed p-6 text-center shadow-[0_16px_38px_rgb(0_0_0_/_0.12)] transition-all", over ? "border-violet bg-violet/15 shadow-[0_0_0_5px_rgb(139_108_240_/_0.10)]" : "border-edge bg-panel/75 hover:border-lilac/70")}>
            <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_28%,rgb(139_108_240_/_0.13),transparent_42%)]" />
            {progress === undefined ? (
              <div className="relative">
                <span className="mx-auto grid size-16 place-items-center rounded-2xl border border-violet/30 bg-violet/10 text-lilac shadow-[0_10px_28px_rgb(91_67_184_/_0.18)]"><ImageUp size={31} strokeWidth={1.5} aria-hidden /></span>
                <p className="mt-4 text-xl font-semibold">Drop your photo here</p>
                <p className="mt-1 mb-5 text-soft">or choose a single photo from your device</p>
                <input ref={input} type="file" accept={accept} className="sr-only" tabIndex={-1} aria-label="Photo file" onChange={(e) => { take([...(e.target.files ?? [])]); e.target.value = ""; }} />
                <Button onClick={() => input.current?.click()} disabled={!formats}>Browse files</Button>
              </div>
            ) : (
              <div role="status" className="relative w-full max-w-sm">
                <p className="mb-3 font-semibold">{progress < 1 ? `Uploading, ${Math.round(progress * 100)}%` : "Reading the photo"}</p>
                <div className="h-2 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-linear-to-r from-violet to-electric transition-[width]" style={{ width: `${Math.max(3, progress * 100)}%` }} /></div>
                <p className="mt-3 text-sm text-soft">Your original file is never edited.</p>
              </div>
            )}
          </div>
          {error && <div className="mt-4"><ErrorNote>{error}</ErrorNote></div>}
          {formats && (
            <details className="mt-4 rounded-xl border border-line/80 bg-panel/50 px-4 text-soft">
              <summary className="py-3 font-medium hover:text-ink">Supported files, up to {formats.max_upload_mb} MB and {formats.max_megapixels} megapixels</summary>
              <dl className="border-t border-line/70 py-3 grid max-w-2xl grid-cols-[auto_1fr] gap-x-5 gap-y-1 text-sm">
                {formats.groups.map((g) => <div key={g.name} className="contents"><dt className="font-medium text-ink">{g.name}</dt><dd>{g.extensions.join(" ")}</dd></div>)}
              </dl>
              <p className="pb-3 max-w-[65ch] text-sm">HEIC photos from an iPhone are not supported yet. Share or export them as JPEG first.</p>
            </details>
          )}
        </div>
        <aside className="grid gap-4">
          <Card className="bg-panel/85" title="What happens next">
            <ol className="space-y-4 text-sm">
              {[
                ["1", "We inspect the file", "Broken, oversized and unsupported photos are refused before they are saved."],
                ["2", "You see the measurements", "Noise, glow, trails and sensor faults are measured before anything changes."],
                ["3", "You stay in control", "Use Auto Enhance or select exactly which corrections to apply."],
              ].map(([n, title, copy]) => <li key={n} className="flex gap-3"><span className="readout grid size-6 shrink-0 place-items-center rounded-full bg-violet/15 text-xs text-lilac">{n}</span><p><strong className="block text-ink">{title}</strong><span className="text-soft">{copy}</span></p></li>)}
            </ol>
          </Card>
          <Card className="border-clear/25 bg-clear/[0.045]">
            <div className="flex gap-3"><FileLock2 size={20} className="shrink-0 text-clear" aria-hidden /><div><h3 className="text-base">Original protected</h3><p className="mt-1 text-sm text-soft">Every processed result is saved separately. You can download the original at any time.</p></div></div>
          </Card>
        </aside>
      </div>
      <section id="samples" className="mt-14 scroll-mt-20">
        <h2 className="text-2xl">No photo to hand?</h2>
        <p className="mt-1 mb-5 text-soft">Try a sample. Each one states what is real and what is simulated.</p>
        <Samples />
      </section>
    </>
  );
}
