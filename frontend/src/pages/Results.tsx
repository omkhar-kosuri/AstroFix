import { Check, Copy, Download, FileText, Share2 } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useParams } from "react-router-dom";

import { ChangeMarks, ReviewMarks } from "../components/Overlays";
import { ReviewPanel } from "../components/Review";
import { StageHead, useBackdrop } from "../components/Shell";
import { Button, Card, cx, ErrorNote, FileLink, LinkButton, Loading, Segments, Tag, Verdict } from "../components/ui";
import { FIT, Viewer, viewerHeight } from "../components/Viewer";
import { urls } from "../lib/api";
import { count, decibels, OPERATIONS } from "../lib/format";
import { useJob, useTitle } from "../lib/hooks";
import { Facts } from "./Analysis";

const FORMATS = { png: "PNG", jpeg: "JPEG", tiff: "TIFF", fits: "FITS" };
const HINT: Record<keyof typeof FORMATS, string> = {
  png: "Good for most uses. 8-bit, no quality loss.", jpeg: "Smallest file, best for sharing.",
  tiff: "16-bit, best for more editing.", fits: "For astronomy software. Keeps the original brightness scale and records each step.",
};

export default function Results() {
  useTitle("Results");
  const { jobId = "" } = useParams();
  useBackdrop(jobId ? urls.result(jobId, "result", "auto", 2000) : null);
  const { job, error } = useJob(jobId);
  const [view, setView] = useState(FIT);
  const [format, setFormat] = useState<keyof typeof FORMATS>("png");
  const [brighten, setBrighten] = useState<boolean>();
  const [active, setActive] = useState<number>();
  const [marks, setMarks] = useState(false);
  const [copied, setCopied] = useState<"yes" | "no">();

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!job) return <Loading label="Opening the result" />;
  if (!job.result) return <ErrorNote>{job.status === "failed" ? job.message : "This photo is still being processed."}</ErrorNote>;
  const { image, result } = job;
  const v = result.validation;
  // Dark linear photos would look black in an ordinary picture file, so brightening is the default for them.
  const stretched = (brighten ?? image.linear) && format !== "fits";
  const explained = v.stars.new - v.stars.new_unexplained;

  // A short plain-text summary to paste into a chat or a report. Results belong to this browser,
  // so a link would not open for anyone else; the summary carries the numbers instead.
  const canShare = typeof navigator.share === "function" && matchMedia("(pointer: coarse)").matches;
  const summary = () => [
    `AstroFix AI result for ${image.name}`,
    `Verdict: ${v.verdict === "clear" ? "no unexplained changes" : v.verdict === "review" ? "worth a look" : "not checked"}`,
    v.stars.matched_percent === null ? "Stars kept: no sources found in the original" : `Stars kept: ${v.stars.matched_percent}% (${count(v.stars.matched)} of ${count(v.stars.original)})`,
    `New sources, unexplained: ${count(v.stars.new_unexplained)}`,
    `Brightness-changed area: ${v.pixels.heavily_altered_percent}%`,
    "This is a consistency check, not scientific proof.",
  ].join("\n");
  const share = async () => {
    try {
      if (canShare) await navigator.share({ title: "AstroFix AI result", text: summary() });
      else await navigator.clipboard.writeText(summary());
      setCopied("yes");
    } catch (e) {
      if ((e as Error).name !== "AbortError") setCopied("no");
    }
    setTimeout(() => setCopied(undefined), 2500);
  };

  const toViewer = () => document.getElementById("result-view")?.scrollIntoView({ block: "center" });
  const show = (i: number) => {
    setActive(i);
    setMarks(false);
    const r = v.review[i];
    const zoom = 6;
    setView({ zoom, x: -(r.x / image.width - 0.5) * zoom, y: -(r.y / image.height - 0.5) * zoom });
    toViewer();
  };

  return (
    <>
      <StageHead current="results" imageId={image.id} jobId={jobId} name={image.name} actions={<LinkButton to={`/studio/${image.id}?run=${jobId}`} look="secondary">Back to the studio</LinkButton>} />

      <section aria-labelledby="integrity" className="glass mb-5 rounded-xl p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 id="integrity" className="text-xl">Integrity check</h2>
          <Verdict verdict={v.verdict} />
        </div>
        <dl className="grid gap-x-8 gap-y-6 sm:grid-cols-3">
          <Big label="Stars kept" tone={v.stars.missing_unexplained ? undefined : "clear"}
            note={v.stars.matched_percent === null ? "No sources were found in the original." : `${count(v.stars.matched)} of ${count(v.stars.original)} sources are still there.`}>
            {v.stars.matched_percent === null ? "–" : `${v.stars.matched_percent}%`}
          </Big>
          <Big label="New sources" tone={v.stars.new_unexplained ? "look" : "clear"}
            note={explained > 0 ? `Not in the original and not explained. ${count(explained)} more sit where a trail or hot pixel was repaired.` : "In the result but not in the original."}>
            {count(v.stars.new_unexplained)}
          </Big>
          <Big label="Brightness-changed area" note="Changed by more than four times the noise, after leaving out smooth glow.">
            {`${v.pixels.heavily_altered_percent}%`}
          </Big>
        </dl>
      </section>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.75fr)_minmax(20rem,1fr)]">
        <div id="result-view">
          <Viewer width={image.width} height={image.height} src={urls.photo(image.id)} after={urls.result(jobId)} alt="Original photo" afterAlt="Processed photo" view={view} onView={setView} className={viewerHeight}
            overlay={marks ? <ChangeMarks validation={v} width={image.width} /> : active !== undefined ? <ReviewMarks validation={v} width={image.width} active={active} /> : null} />
          <p className="mt-2.5 text-sm text-soft">Drag the handle to compare. Double-click to zoom in.{marks && " Dashed boxes: the areas that changed most (amber needs a look, blue was a trail or hot pixel). Circles: sources to check."}</p>
        </div>
        <div className="grid gap-5">
          <ReviewPanel v={v} showing={marks} onShow={() => { setMarks(!marks); setActive(undefined); setView(FIT); toViewer(); }} />
          <Card title="Download">
            <Segments label="File format" value={format} onChange={setFormat} options={(Object.keys(FORMATS) as (keyof typeof FORMATS)[]).map((k) => ({ value: k, label: FORMATS[k] }))} />
            <p className="mt-2 text-sm text-soft">{HINT[format]}</p>
            {format !== "fits" && (
              <label className="mt-3 flex cursor-pointer items-start gap-2.5 text-[15px]">
                <input type="checkbox" checked={stretched} onChange={(e) => setBrighten(e.target.checked)} className="mt-1 size-4 accent-accent" />
                <span>Brighten for viewing <span className="block text-sm text-soft">{image.linear ? "This photo is very dark without it. Turn it off for measurements." : "Lifts the shadows in the saved file."}</span></span>
              </label>
            )}
            <div className="mt-5 grid gap-2.5">
              <FileLink look="accent" href={urls.download(jobId, format, stretched)}><Download size={18} aria-hidden /> Download photo</FileLink>
              <FileLink href={urls.report(jobId, "html")}><FileText size={18} aria-hidden /> Download report</FileLink>
              <Button look="secondary" onClick={share}>
                {copied === "yes" ? <><Check size={18} aria-hidden /> {canShare ? "Shared" : "Summary copied"}</>
                  : copied === "no" ? "Could not copy. Try again."
                  : <>{canShare ? <Share2 size={18} aria-hidden /> : <Copy size={18} aria-hidden />} {canShare ? "Share summary" : "Copy summary"}</>}
              </Button>
              <span role="status" className="sr-only">{copied === "yes" ? "Summary copied" : ""}</span>
              <div className="flex flex-wrap justify-center gap-x-5 text-sm">
                <a href={urls.report(jobId, "json")} download className="py-2 text-ice hover:text-ink">Report as JSON</a>
                <a href={urls.original(image.id)} download className="py-2 text-ice hover:text-ink">Untouched original</a>
              </div>
            </div>
          </Card>
        </div>
      </div>

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-2">
        <Card title="Star check">
          <p>{v.summary}</p>
          <div className="mt-4">
            <Facts rows={[
              ["Sources in the original", count(v.stars.original)], ["Still there", v.stars.matched_percent !== null && `${count(v.stars.matched)} (${v.stars.matched_percent}%)`],
              ["Missing, unexplained", count(v.stars.missing_unexplained)], ["New, unexplained", count(v.stars.new_unexplained)],
              ["Typical movement", v.stars.median_shift_px !== null && `${v.stars.median_shift_px} px`],
              ["Put back by the safeguard", v.denoise_guard && count(v.denoise_guard.stars_restored + v.denoise_guard.new_sources_reverted)],
              ["Pixel noise", v.noise.before > 0 && (v.noise.after <= v.noise.before ? `${Math.round(100 * (1 - v.noise.after / v.noise.before))}% lower` : `${Math.round(100 * (v.noise.after / v.noise.before - 1))}% higher`)],
              ["PSNR against the reference", v.reference && `${decibels(v.reference.before.psnr_db)} to ${decibels(v.reference.after.psnr_db)}`],
            ]} />
          </div>
          <p className="mt-4 text-sm text-soft">This is a consistency check, not scientific proof.</p>
          <details className="mt-2 text-sm text-soft"><summary className="py-1 font-medium hover:text-ink">What this check cannot tell you</summary><ul className="mt-1 list-disc space-y-1 pl-5">{v.limits.map((l) => <li key={l}>{l}</li>)}</ul></details>
        </Card>
        <div className="grid gap-6">
          <Card title="What was done" aside={job.auto && <Tag>Auto Enhance</Tag>}>
            <ol className="space-y-4">
              {result.steps.filter((s) => s.operation !== "validation").map((s, i) => (
                <li key={i}>
                  <div className="flex items-center justify-between gap-3"><h4 className="font-medium">{OPERATIONS[s.operation] ?? s.operation}</h4><Tag tone={s.status === "applied" ? "clear" : "plain"}>{s.status === "applied" ? "Applied" : s.status === "skipped" ? "Skipped" : "Nothing found"}</Tag></div>
                  <p className="mt-0.5 text-[15px] text-soft">{s.detail}</p>
                  {s.formula && <p className="readout mt-1 text-sm text-faint">{s.formula}</p>}
                </li>
              ))}
            </ol>
          </Card>
          <Card title="Details"><Facts rows={[["Processing time", `${result.seconds.toFixed(1)} s`], ["Original size", `${image.width} x ${image.height}`], ["Result size", `${result.width} x ${result.height}`], ["Repaired hot pixels", count(v.pixels.hot_pixels_repaired)], ["Covered by removed trails", `${v.pixels.trail_percent}%`], ["No recoverable data", `${count(v.pixels.no_data_pixels)} pixels`]]} /></Card>
        </div>
      </div>

      {v.review.length > 0 && (
        <Card className="mt-6" title="Places to check by eye">
          <p className="mb-4 text-soft">Select one to zoom in on it.</p>
          <ul className="grid max-h-80 gap-2 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
            {v.review.map((r, i) => (
              <li key={i}>
                <button type="button" onClick={() => show(i)} aria-pressed={active === i} className={`w-full rounded-lg border px-3.5 py-2.5 text-left text-sm ${active === i ? "border-accent bg-raised" : "border-line hover:border-edge"}`}>
                  <span className="font-medium">{r.kind.startsWith("new") ? "New source" : "Missing source"}</span> <span className="readout text-faint">{Math.round(r.x)}, {Math.round(r.y)}</span>
                  <span className="block text-soft">{r.detail}</span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

function Big({ label, note, tone, children }: { label: string; note: string; tone?: "clear" | "look"; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="mb-2 text-[15px] font-medium">{label}</dt>
      <dd className={cx("readout text-[clamp(2.5rem,4.6vw,3.75rem)] leading-none tracking-tight", tone === "clear" ? "text-clear" : tone === "look" ? "text-sodium" : "text-ink")}>{children}</dd>
      <dd className="mt-2 text-sm text-soft">{note}</dd>
    </div>
  );
}
