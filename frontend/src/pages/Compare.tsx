import { ArrowRight } from "lucide-react";
import { useRef, useState } from "react";
import { useParams } from "react-router-dom";

import { ChangeMarks } from "../components/Overlays";
import { ReviewPanel } from "../components/Review";
import { StageHead, useBackdrop } from "../components/Shell";
import { Button, Card, ErrorNote, LinkButton, Loading, Segments } from "../components/ui";
import { FIT, Viewer, viewerHeight } from "../components/Viewer";
import { api, urls } from "../lib/api";
import { decibels } from "../lib/format";
import { useJob, useTitle } from "../lib/hooks";
import type { Quality, Stretch } from "../lib/types";

type Mode = "slider" | "side" | "difference" | "changes";
const ABOUT: Record<Mode, string> = {
  slider: "Drag the handle. Double-click to zoom in on a star.",
  side: "Both pictures zoom and move together.",
  difference: "Grey means unchanged. Darker means light was taken away; brighter means light was added.",
  changes: "Bright areas changed most compared with the noise. Smooth glow is left out, so this shows local changes only.",
};

export default function Compare() {
  useTitle("Compare");
  const { jobId = "" } = useParams();
  useBackdrop(jobId ? urls.result(jobId, "result", "auto", 2000) : null);
  const { job, error, setJob } = useJob(jobId);
  const [view, setView] = useState(FIT);
  const [mode, setMode] = useState<Mode>("slider");
  const [stretch, setStretch] = useState<Stretch>("auto");
  const [marks, setMarks] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const file = useRef<HTMLInputElement>(null);

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!job) return <Loading label="Opening the result" />;
  if (!job.result) return <ErrorNote>{job.status === "failed" ? job.message : "This photo is still being processed."}</ErrorNote>;
  const { image, result } = job;
  const v = result.validation;
  const shape = { width: image.width, height: image.height, view, onView: setView };
  const before = urls.photo(image.id, stretch), after = urls.result(jobId, "result", stretch);
  const overlay = marks ? <ChangeMarks validation={v} width={image.width} /> : null;
  const places = (v.regions?.length ?? 0) + v.review.length;
  // "Show me": the map of local changes, with the changed areas and sources marked on it.
  const showing = marks && mode === "changes";
  const showMe = () => {
    setMarks(!showing);
    setMode(showing ? "slider" : "changes");
    setView(FIT);
    document.getElementById("compare-view")?.scrollIntoView({ block: "center" });
  };

  const score = async (f?: File) => {
    if (!f) return;
    setBusy(true);
    setProblem(undefined);
    try {
      const reference = await api.addReference(jobId, f);
      setJob({ ...job, result: { ...result, validation: { ...v, reference } } });
    } catch (e) {
      setProblem((e as Error).message);
    }
    setBusy(false);
  };

  return (
    <>
      <StageHead current="compare" imageId={image.id} jobId={jobId} name={image.name} actions={<LinkButton to={`/results/${jobId}`} look="accent">Results and download <ArrowRight size={18} aria-hidden /></LinkButton>} />
      <ReviewPanel v={v} className="mb-4" showing={showing} onShow={showMe} />
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <Segments label="Comparison view" value={mode} onChange={setMode} options={[{ value: "slider", label: "Slider" }, { value: "side", label: "Side by side" }, { value: "difference", label: "Difference" }, { value: "changes", label: "Where it changed" }]} />
        <div className="flex flex-wrap items-center gap-4">
          {places > 0 && <label className="flex min-h-9 cursor-pointer items-center gap-2 text-[15px]"><input type="checkbox" checked={marks} onChange={(e) => setMarks(e.target.checked)} className="size-4 accent-accent" /> Mark the places to check</label>}
          {(mode === "slider" || mode === "side") && <Segments label="Viewing brightness" value={stretch} onChange={setStretch} options={[{ value: "auto", label: "Auto" }, { value: "on", label: "Brighten" }, { value: "off", label: "As saved" }]} />}
        </div>
      </div>
      <div id="compare-view">
      {mode === "side" ? (
        <div className="grid gap-3 md:grid-cols-2">
          <Viewer {...shape} src={before} alt="Original photo" label="Before" overlay={overlay} className="h-[min(56vh,90vw)] md:h-[clamp(16rem,56vh,40rem)]" />
          <Viewer {...shape} src={after} alt="Processed photo" label="After" overlay={overlay} className="h-[min(56vh,90vw)] md:h-[clamp(16rem,56vh,40rem)]" />
        </div>
      ) : mode === "slider" ? (
        <Viewer {...shape} src={before} after={after} alt="Original photo" overlay={overlay} className={viewerHeight} />
      ) : (
        <Viewer {...shape} src={urls.result(jobId, mode)} alt={mode === "difference" ? "Difference between original and result" : "Map of local changes"} overlay={overlay} className={viewerHeight} />
      )}
      </div>
      <p className="mt-3 text-sm text-soft">{ABOUT[mode]} {marks && "Dashed boxes mark the areas that changed most (amber needs a look, blue was a trail or hot pixel). Amber circles mark missing sources; red circles mark new ones."}</p>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <Card title="Image quality">
          {v.reference ? (
            <>
              <Scores rows={[["Before", v.reference.before], ["After", v.reference.after]]} />
              <p className="mt-3 text-sm text-soft">{v.reference.note} Higher PSNR and SSIM are better; lower MSE is better.</p>
            </>
          ) : <p className="text-soft">Quality can only be scored against a trusted clean picture of exactly the same view, such as a long stacked exposure. None has been added, so no score is shown.</p>}
          {problem && <div className="mt-4"><ErrorNote>{problem}</ErrorNote></div>}
          <input ref={file} type="file" className="sr-only" tabIndex={-1} aria-label="Reference picture" onChange={(e) => { score(e.target.files?.[0]); e.target.value = ""; }} />
          <Button look="secondary" className="mt-4" busy={busy} onClick={() => file.current?.click()}>{v.reference ? "Use a different reference" : "Add a reference picture"}</Button>
        </Card>
        <Card title="Similarity to the original">
          <Scores rows={[["Original and result", v.similarity_to_original]]} />
          <p className="mt-3 text-sm text-soft">This shows how much the photo changed. It does not say whether the result is better or more accurate.</p>
        </Card>
      </div>

      <section className="glass mt-8 flex flex-wrap items-center justify-between gap-5 rounded-xl p-6">
        <div className="min-w-0 flex-1 basis-72">
          <h2 className="text-2xl">Next: the integrity report</h2>
          <p className="mt-1 text-soft">How many stars were kept, what appeared, how much of the picture changed, and the files to download.</p>
        </div>
        <LinkButton to={`/results/${jobId}`} look="accent">Results and download <ArrowRight size={18} aria-hidden /></LinkButton>
      </section>
    </>
  );
}

function Scores({ rows }: { rows: [string, Quality][] }) {
  return (
    <table className="w-full text-left text-[15px]">
      <thead className="text-sm text-soft"><tr><th className="pb-2 font-medium"><span className="sr-only">Picture</span></th><th className="pb-2 font-medium">PSNR</th><th className="pb-2 font-medium">SSIM</th><th className="pb-2 font-medium">MSE</th></tr></thead>
      <tbody>{rows.map(([n, q]) => <tr key={n} className="border-t border-line"><th className="py-2.5 pr-3 font-medium">{n}</th><td className="readout pr-3">{decibels(q.psnr_db)}</td><td className="readout pr-3">{q.ssim.toFixed(3)}</td><td className="readout">{q.mse.toExponential(1)}</td></tr>)}</tbody>
    </table>
  );
}
