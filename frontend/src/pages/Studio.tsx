import { ArrowRight, Check, ChevronDown, CircleMinus } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";

import { Frames } from "../components/Frames";
import { ChangeMarks, TrailMarks } from "../components/Overlays";
import { ReviewPanel } from "../components/Review";
import { StageHead, useBackdrop } from "../components/Shell";
import { Button, Card, cx, ErrorNote, LinkButton, Loading, Segments, Slider, Tag, Toggle, Verdict } from "../components/ui";
import { FIT, Viewer, viewerHeight } from "../components/Viewer";
import { api, urls } from "../lib/api";
import { FRAMES, OPERATIONS } from "../lib/format";
import { useJob, useLoad, useTitle } from "../lib/hooks";
import type { AnalysisReport, FrameKind, Method, Model, Settings, Step, Stretch } from "../lib/types";

type Mode = "split" | "original" | "result";

/** Start from what the analysis recommends, so the sliders open at sensible values. */
function fromAdvice(r: AnalysisReport, models: Model[]): Settings {
  const a = r.recommended;
  return {
    noise: a.noise.enabled, noise_strength: a.noise.strength ?? 0.65, noise_method: models.some((m) => m.id === "dncnn" && m.status === "ready") ? "dncnn" : "starlet",
    background: a.background.enabled, background_strength: a.background.strength ?? 1, background_darken: a.background.darken ?? 0, background_neutralise: a.background.neutralise ?? true,
    satellites: a.satellites.enabled, satellite_ids: r.satellites.trails.filter((t) => t.status === "confident").map((t) => t.id), satellite_method: "subtract",
    hot_pixels: a.hot_pixels.enabled, hot_pixel_strength: a.hot_pixels.strength ?? 0.5,
    dark: a.dark.enabled, flat: a.flat.enabled, bias: a.bias.enabled, stack: a.stack.enabled,
  };
}

export default function Studio() {
  useTitle("Studio");
  const { imageId = "" } = useParams();
  useBackdrop(imageId ? urls.photo(imageId, "auto", 2000) : null);
  const [params, setParams] = useSearchParams();
  const runId = params.get("run") ?? undefined;
  const { data: photo, error: missing, reload: reloadPhoto } = useLoad(() => api.photo(imageId), [imageId]);
  const { data: report, error: analysisError, reload: reanalyse } = useLoad(() => api.analyse(imageId), [imageId, photo?.frames.length]);
  const { data: models } = useLoad(api.models);
  const { data: formats } = useLoad(api.formats);
  const { job, error: jobError } = useJob(runId);
  const [s, setS] = useState<Settings>();
  const [view, setView] = useState(FIT);
  const [mode, setMode] = useState<Mode>("split");
  const [stretch, setStretch] = useState<Stretch>("auto");
  const [starting, setStarting] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [advanced, setAdvanced] = useState(false); // sliders, methods and trail choices stay folded away until asked for
  const [marks, setMarks] = useState(false);

  useEffect(() => {
    if (report && models && !s) setS(fromAdvice(report, models));
  }, [report, models, s]);
  // Newly added frames switch their own correction on.
  useEffect(() => {
    if (report) setS((v) => v && { ...v, dark: v.dark && report.frames.dark > 0, flat: v.flat && report.frames.flat > 0, bias: v.bias && report.frames.bias > 0, stack: v.stack && report.frames.light > 0 });
  }, [report]);
  // When a run opens, show the settings it used.
  useEffect(() => {
    if (job) setS((v) => ({ ...job.settings, satellite_ids: job.settings.satellite_ids ?? v?.satellite_ids ?? null }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job?.id]);

  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setS((o) => o && { ...o, [k]: v });
  const running = job?.status === "queued" || job?.status === "running";
  const done = job?.status === "done" ? job : undefined;
  const steps = useMemo(() => Object.fromEntries((done?.result?.steps ?? []).map((x) => [x.operation, x])), [done]);
  const any = s && (["noise", "background", "satellites", "hot_pixels", "dark", "flat", "bias", "stack"] as const).some((k) => s[k]);

  const start = async (settings: Settings | "auto") => {
    setStarting(true);
    setProblem(undefined);
    try {
      const j = await api.process(imageId, settings);
      setParams({ run: j.id });
      setMode("split");
      setMarks(false);
    } catch (e) {
      setProblem((e as Error).message);
    }
    setStarting(false);
  };

  if (missing) return <ErrorNote>{missing}</ErrorNote>;
  if (!photo) return <Loading label="Opening the photo" />;

  const trails = report?.satellites.trails ?? [];
  const chosen = new Set(s?.satellite_ids ?? trails.filter((t) => t.status === "confident").map((t) => t.id));
  const before = urls.photo(imageId, stretch);
  const after = done && urls.result(done.id, "result", stretch);
  const showAfter = after && mode === "result";
  const busy = running || starting;
  const noFrames = report && (["dark", "flat", "bias", "light"] as FrameKind[]).every((k) => report.frames[k] === 0);

  return (
    <>
      <StageHead current="studio" imageId={imageId} jobId={done?.id} name={photo.name} actions={done && <LinkButton to={`/results/${done.id}`}>Results and download <ArrowRight size={18} aria-hidden /></LinkButton>} />
      {[problem, jobError, analysisError && !report ? analysisError : undefined, job?.status === "failed" ? job.message : undefined].filter(Boolean).map((m) => (
        <div key={m} className="mb-4"><ErrorNote retry={m === analysisError ? reanalyse : undefined}>{m}</ErrorNote></div>
      ))}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.9fr)_minmax(21rem,1fr)]">
        <div id="studio-view" className="min-w-0 lg:sticky lg:top-20">
          <Viewer width={photo.width} height={photo.height} src={showAfter ? after : before} alt={showAfter ? "Processed photo" : "Original photo"} after={mode === "split" ? after : undefined}
            view={view} onView={setView} className={viewerHeight} label={mode !== "split" || !after ? (showAfter ? "After" : "Original") : undefined}
            overlay={marks && done?.result ? <ChangeMarks validation={done.result.validation} width={photo.width} />
              : (!after || mode === "original") && s?.satellites ? <TrailMarks trails={trails} chosen={chosen} width={photo.width} /> : null}>
            {running && job && (
              <div role="status" className="absolute inset-x-0 bottom-0 bg-night/95 p-4 pr-52">
                <p className="mb-2 text-[15px] font-medium">{job.message}</p>
                <div className="h-1.5 overflow-hidden rounded-full bg-line"><div className="h-full bg-accent transition-[width] duration-300" style={{ width: `${Math.max(3, job.progress * 100)}%` }} /></div>
              </div>
            )}
          </Viewer>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            {after ? (
              <Segments label="What to show" value={mode} onChange={setMode} options={[{ value: "split", label: "Compare" }, { value: "original", label: "Original" }, { value: "result", label: "Processed" }]} />
            ) : <p className="text-sm text-soft">Double-click to zoom, then drag to move around.</p>}
            <Segments label="Viewing brightness" value={stretch} onChange={setStretch} options={[{ value: "auto", label: "Auto" }, { value: "on", label: "Brighten", title: "Brighten the view only. The data does not change." }, { value: "off", label: "As saved" }]} />
          </div>
          {done?.result && (
            <Card className="mt-5" title="Last run" aside={<Verdict verdict={done.result.validation.verdict} />}>
              {done.result.validation.verdict === "review"
                ? <ReviewPanel v={done.result.validation} showing={marks} onShow={() => { setMarks(!marks); setView(FIT); document.getElementById("studio-view")?.scrollIntoView({ block: "nearest" }); }} />
                : <p className="text-soft">{done.result.validation.summary}</p>}
              <p className="mt-3 text-sm text-soft">Finished in {done.result.seconds.toFixed(1)} s.</p>
              <div className="mt-4 flex flex-wrap gap-2.5">
                <LinkButton to={`/compare/${done.id}`} look="secondary">Compare in detail</LinkButton>
                <LinkButton to={`/results/${done.id}`} look="accent">Results and download <ArrowRight size={18} aria-hidden /></LinkButton>
              </div>
            </Card>
          )}
          {job && job.log.length > 0 && (
            <details className="mt-5 rounded-xl border border-line bg-panel" open={running}>
              <summary className="px-5 py-3.5 font-medium">Processing log</summary>
              <ol className="max-h-64 space-y-1.5 overflow-y-auto px-5 pb-4 text-sm">
                {job.log.map((l, i) => <li key={i} className="flex gap-4"><time className="readout shrink-0 text-faint">{new Date(l.time).toLocaleTimeString()}</time><span className="text-soft">{l.message}</span></li>)}
              </ol>
            </details>
          )}
        </div>

        {!s || !report ? !analysisError && <Card><Loading label="Measuring the photo" /></Card> : (
          <div className="min-w-0 space-y-4">
            <Card className="!bg-raised">
              <h2 className="text-lg">Auto Enhance</h2>
              <p className="mt-1 mb-4 text-[15px] text-soft">Uses the measurements from your photo to choose the corrections.</p>
              <Button className="w-full" busy={busy} onClick={() => start("auto")}>{running ? "Processing" : "Auto Enhance"}</Button>
            </Card>
            <div className="divide-y divide-line rounded-xl border border-line bg-panel">
              <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                <h2 className="text-lg">Corrections</h2>
                <button type="button" aria-expanded={advanced} onClick={() => setAdvanced(!advanced)}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-[15px] font-medium text-soft hover:bg-raised hover:text-ink">
                  Advanced <ChevronDown size={17} aria-hidden className={cx("transition-transform duration-200", advanced && "rotate-180")} />
                </button>
              </div>
              <Control name="noise" on={s.noise} set={(v) => set("noise", v)} step={steps.noise} open={advanced} help="Removes grain while protecting faint stars.">
                <Slider label="Strength" value={s.noise_strength} onChange={(v) => set("noise_strength", v)} />
                <label className="mt-2 block text-sm text-soft">Method
                  <select value={s.noise_method} onChange={(e) => set("noise_method", e.target.value as Method)} className="mt-1 block h-11 w-full rounded-lg border border-edge bg-night px-3 text-[15px] text-ink">
                    {models?.map((m) => <option key={m.id} value={m.id} disabled={m.status !== "ready"}>{m.name}{m.kind === "neural" ? (m.status === "ready" ? " (neural network)" : " (not trained)") : ""}</option>)}
                  </select>
                </label>
                <p className="mt-2 text-sm text-soft">{models?.find((m) => m.id === s.noise_method)?.description}</p>
              </Control>
              <Control name="background" on={s.background} set={(v) => set("background", v)} step={steps.background} open={advanced} help="Evens out city light and moonlight.">
                <Slider label="Strength" value={s.background_strength} onChange={(v) => set("background_strength", v)} />
                <Slider label="Darken the sky" value={s.background_darken} onChange={(v) => set("background_darken", v)} />
                <div className="mt-2 flex items-center justify-between gap-3 text-sm text-soft">Remove the sky's colour cast<Toggle label="Remove the sky's colour cast" on={s.background_neutralise} onChange={(v) => set("background_neutralise", v)} /></div>
              </Control>
              <Control name="satellites" on={s.satellites} set={(v) => set("satellites", v)} step={steps.satellites} open={advanced}
                help={advanced ? "Removes the trails you tick below." : trails.length ? `Removes ${chosen.size} of ${trails.length} line${trails.length > 1 ? "s" : ""} found. Choose which under Advanced.` : "No trails were found in this photo."}>
                {trails.length === 0 ? <p className="text-sm text-soft">No trails were found in this photo.</p> : (
                  <ul className="space-y-2">
                    {trails.map((t) => (
                      <li key={t.id}>
                        <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-line p-3 hover:border-edge">
                          <input type="checkbox" checked={chosen.has(t.id)} className="mt-1 size-4 accent-accent"
                            onChange={(e) => { const n = new Set(chosen); if (e.target.checked) n.add(t.id); else n.delete(t.id); set("satellite_ids", [...n]); }} />
                          <span className="min-w-0 text-sm"><span className="font-medium">Line {t.id}</span> <span className={t.status === "confident" ? "text-sodium" : "text-soft"}>{t.status === "confident" ? "clear trail" : "uncertain"}, {Math.round(t.confidence * 100)}% sure</span><br /><span className="text-soft">{t.note}.</span></span>
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
                <Segments label="Removal method" value={s.satellite_method} onChange={(v) => set("satellite_method", v)} options={[{ value: "subtract", label: "Subtract light" }, { value: "inpaint", label: "Fill from sides" }]} />
                <p className="mt-2 text-sm text-soft">{s.satellite_method === "subtract" ? "Keeps the stars beneath the trail. Best for most photos." : "Replaces the trail with nearby sky. Any stars beneath it are lost."}</p>
              </Control>
              <Control name="hot_pixels" on={s.hot_pixels} set={(v) => set("hot_pixels", v)} step={steps.hot_pixels} open={advanced} help="Repairs single bright dots caused by the sensor.">
                <Slider label="Sensitivity" value={s.hot_pixel_strength} onChange={(v) => set("hot_pixel_strength", v)} />
              </Control>
              {noFrames && !advanced ? (
                <div className="px-4 py-3">
                  <h3 className="text-base">Calibration and stacking</h3>
                  <p className="text-sm text-soft">Need dark, flat or bias frames, or more photos of the same sky. <a href="#frames" className="text-ice underline-offset-2 hover:underline">Add them below</a>.</p>
                </div>
              ) : (["dark", "flat", "bias", "light"] as FrameKind[]).map((k) => {
                const key = k === "light" ? "stack" : k;
                const n = report.frames[k];
                return <Control key={k} name={key} on={s[key]} set={(v) => set(key, v)} step={steps[key]} disabled={n === 0} open={advanced}
                  help={n ? `${n} usable frame${n > 1 ? "s" : ""} will be used.` : `Add ${FRAMES[k].name.toLowerCase()} below to use this.`} />;
              })}
            </div>
            <Button className="w-full" look="secondary" busy={busy} disabled={!any} onClick={() => start({ ...s, satellite_ids: [...chosen] })}>{running ? "Processing" : "Apply these settings"}</Button>
          </div>
        )}
      </div>

      <section id="frames" className="mt-10 scroll-mt-20">
        <h2 className="text-xl">Calibration frames</h2>
        <p className="mt-1 mb-4 max-w-[70ch] text-soft">Optional. Each file is checked against your photo, and frames that do not match are never used.</p>
        <Frames photo={photo} accept={formats?.groups.flatMap((g) => g.extensions).join(",") ?? ""} onChange={reloadPhoto} />
      </section>
    </>
  );
}

function Control({ name, on, set, help, step, disabled, open, children }: { name: string; on: boolean; set: (v: boolean) => void; help: string; step?: Step; disabled?: boolean; open?: boolean; children?: ReactNode }) {
  return (
    <div className="px-4 py-3">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="flex flex-wrap items-center gap-2 text-base">{OPERATIONS[name]}
            {step && <Tag tone={step.status === "applied" ? "clear" : "plain"}>{step.status === "applied" ? <Check size={13} aria-hidden /> : <CircleMinus size={13} aria-hidden />}{step.status === "applied" ? "Applied" : step.status === "skipped" ? "Skipped" : "Nothing found"}</Tag>}
          </h3>
          <p className="text-sm text-soft">{help}</p>
        </div>
        <Toggle label={OPERATIONS[name]} on={on && !disabled} onChange={set} disabled={disabled} />
      </div>
      {step && open && <p className="mt-2 text-sm text-soft">{step.detail}</p>}
      {open && on && !disabled && children && <div className="mt-3 space-y-2">{children}</div>}
    </div>
  );
}
