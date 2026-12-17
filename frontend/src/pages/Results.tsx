import { Download, FileText, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { useParams } from "react-router-dom";

import { ReviewMarks } from "../components/Overlays";
import { Stages } from "../components/Shell";
import { Card, ErrorNote, FileLink, LinkButton, Loading, PageHead, Segments, Tag, Verdict } from "../components/ui";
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
  const { job, error } = useJob(jobId);
  const [view, setView] = useState(FIT);
  const [format, setFormat] = useState<keyof typeof FORMATS>("png");
  const [brighten, setBrighten] = useState<boolean>();
  const [active, setActive] = useState<number>();

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!job) return <Loading label="Opening the result" />;
  if (!job.result) return <ErrorNote>{job.status === "failed" ? job.message : "This photo is still being processed."}</ErrorNote>;
  const { image, result } = job;
  const v = result.validation;
  // Dark linear photos would look black in an ordinary picture file, so brightening is the default for them.
  const stretched = (brighten ?? image.linear) && format !== "fits";

  const show = (i: number) => {
    setActive(i);
    const r = v.review[i];
    const zoom = 6;
    setView({ zoom, x: -(r.x / image.width - 0.5) * zoom, y: -(r.y / image.height - 0.5) * zoom });
    document.getElementById("result-view")?.scrollIntoView({ block: "center" });
  };

  return (
    <>
      <Stages current="results" imageId={image.id} jobId={jobId} />
      <PageHead title="Results" actions={<LinkButton to={`/studio/${image.id}?run=${jobId}`} look="secondary">Back to the studio</LinkButton>}><span className="[overflow-wrap:anywhere]">{image.name}</span></PageHead>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.75fr)_minmax(20rem,1fr)]">
        <div id="result-view">
          <Viewer width={image.width} height={image.height} src={urls.result(jobId)} alt="Processed photo" view={view} onView={setView} className={viewerHeight}
            overlay={active !== undefined ? <ReviewMarks validation={v} width={image.width} active={active} /> : null} />
        </div>
        <Card title="Download">
          <Segments label="File format" value={format} onChange={setFormat} options={(Object.keys(FORMATS) as (keyof typeof FORMATS)[]).map((k) => ({ value: k, label: FORMATS[k] }))} />
          <p className="mt-2 text-sm text-soft">{HINT[format]}</p>
          {format !== "fits" && (
            <label className="mt-3 flex cursor-pointer items-start gap-2.5 text-[15px]">
              <input type="checkbox" checked={stretched} onChange={(e) => setBrighten(e.target.checked)} className="mt-1 size-4 accent-violet" />
              <span>Brighten for viewing <span className="block text-sm text-soft">{image.linear ? "This photo is very dark without it. Turn it off for measurements." : "Lifts the shadows in the saved file."}</span></span>
            </label>
          )}
          <div className="mt-5 grid gap-2.5">
            <FileLink look="primary" href={urls.download(jobId, format, stretched)}><Download size={18} aria-hidden /> Download photo</FileLink>
            <FileLink href={urls.report(jobId, "html")}><FileText size={18} aria-hidden /> Download report</FileLink>
            <div className="flex flex-wrap justify-center gap-x-5 text-sm">
              <a href={urls.report(jobId, "json")} download className="py-2 text-lilac hover:text-ink">Report as JSON</a>
              <a href={urls.original(image.id)} download className="py-2 text-lilac hover:text-ink">Untouched original</a>
            </div>
          </div>
        </Card>
      </div>

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-2">
        <Card title="Star check" aside={<Verdict verdict={v.verdict} />}>
          <p>{v.summary}</p>
          {v.concerns.length > 0 && <ul className="mt-3 space-y-2">{v.concerns.map((c) => <li key={c} className="flex gap-2.5 text-[15px] text-soft"><TriangleAlert size={17} className="mt-1 shrink-0 text-sodium" aria-hidden />{c}</li>)}</ul>}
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
          <details className="mt-3 text-sm text-soft"><summary className="py-1 font-medium hover:text-ink">What this check cannot tell you</summary><ul className="mt-1 list-disc space-y-1 pl-5">{v.limits.map((l) => <li key={l}>{l}</li>)}</ul></details>
        </Card>
        <div className="grid gap-6">
          <Card title="What was done" aside={job.auto && <Tag>Auto Enhance</Tag>}>
            <ol className="space-y-4">
              {result.steps.filter((s) => s.operation !== "validation").map((s, i) => (
                <li key={i}>
                  <div className="flex items-center justify-between gap-3"><h4 className="font-semibold">{OPERATIONS[s.operation] ?? s.operation}</h4><Tag tone={s.status === "applied" ? "clear" : "plain"}>{s.status === "applied" ? "Applied" : s.status === "skipped" ? "Skipped" : "Nothing found"}</Tag></div>
                  <p className="mt-0.5 text-[15px] text-soft">{s.detail}</p>
                  {s.formula && <p className="readout mt-1 text-[13px] text-faint">{s.formula}</p>}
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
                <button type="button" onClick={() => show(i)} aria-pressed={active === i} className={`w-full rounded-lg border px-3.5 py-2.5 text-left text-sm ${active === i ? "border-violet bg-violet/15" : "border-line hover:border-edge"}`}>
                  <span className="font-semibold">{r.kind.startsWith("new") ? "New source" : "Missing source"}</span> <span className="readout text-faint">{Math.round(r.x)}, {Math.round(r.y)}</span>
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
