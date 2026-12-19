import { ArrowRight, TriangleAlert } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";

import { Histogram, SkyProfile } from "../components/Charts";
import { HotMarks, TrailMarks } from "../components/Overlays";
import { StageHead, useBackdrop } from "../components/Shell";
import { Button, Card, ErrorNote, LinkButton, Loading, Reveal, Segments, Tag } from "../components/ui";
import { FIT, Viewer } from "../components/Viewer";
import { api, urls } from "../lib/api";
import { CAMERAS, count, FRAMES, OPERATIONS, percent } from "../lib/format";
import { useLoad, useTitle } from "../lib/hooks";
import type { FrameKind, Grade } from "../lib/types";

/**
 * "Uneven lighting" above this means the photo is probably not of the night sky. Measured with this app:
 * night-sky photos (demo, samples and all 24 Cosmothon targets) gave 0.15 or less (M31, which fills the
 * frame, was highest); daytime and indoor photos gave 0.29 or more.
 */
const NOT_A_SKY_UNEVENNESS = 0.25;

/** Shorter than on the other pages, so the photo, the suggestions and the measurements fit on one screen. */
const viewerHeight = "h-[min(52vh,96vw)] sm:h-[clamp(17rem,46vh,34rem)]";

const WORD: Record<Grade, { text: string; tone: "clear" | "plain" | "look" }> = {
  low: { text: "Low", tone: "clear" }, moderate: { text: "Moderate", tone: "plain" }, high: { text: "High", tone: "look" },
};

export default function Analysis() {
  useTitle("Analysis");
  const { imageId = "" } = useParams();
  useBackdrop(imageId ? urls.photo(imageId, "auto", 2000) : null);
  const go = useNavigate();
  const { data: photo, error: missing } = useLoad(() => api.photo(imageId), [imageId]);
  const { data: r, error, reload } = useLoad(() => api.analyse(imageId), [imageId]);
  const [view, setView] = useState(FIT);
  const [marks, setMarks] = useState<"trails" | "hot" | "none">("trails");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();

  const auto = async () => {
    setBusy(true);
    setProblem(undefined);
    try {
      go(`/studio/${imageId}?run=${(await api.process(imageId, "auto")).id}`);
    } catch (e) {
      setProblem((e as Error).message);
      setBusy(false);
    }
  };

  if (missing) return <ErrorNote>{missing}</ErrorNote>;
  if (!photo) return <Loading label="Opening the photo" />;
  const fixes = r && (["noise", "background", "satellites", "hot_pixels", "dark", "flat", "bias", "stack"] as const).filter((k) => r.recommended[k].enabled);

  return (
    <>
      <StageHead current="analysis" imageId={imageId} name={photo.name} actions={r && (
        <>
          <LinkButton to={`/studio/${imageId}`} look="secondary">Adjust it myself</LinkButton>
          <Button onClick={auto} busy={busy}>Auto Enhance</Button>
        </>
      )} />
      {problem && <div className="mb-5"><ErrorNote>{problem}</ErrorNote></div>}
      {error && <div className="mb-5"><ErrorNote retry={reload}>{error}</ErrorNote></div>}
      {r && r.illumination.unevenness > NOT_A_SKY_UNEVENNESS && (
        <div role="status" className="mb-5 flex items-start gap-3 rounded-xl border border-sodium/45 bg-[rgb(40_30_8/0.72)] px-4 py-3.5 text-[16px] backdrop-blur-xl">
          <TriangleAlert size={20} className="mt-0.5 shrink-0 text-sodium" aria-hidden />
          <p>This does not look like a night-sky photo. Results may be poor. You can still continue.</p>
        </div>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[1.75fr_1fr]">
        <div>
          <Viewer width={photo.width} height={photo.height} src={urls.photo(imageId)} alt={photo.name} view={view} onView={setView} className={viewerHeight}
            overlay={r && (marks === "trails" ? <TrailMarks trails={r.satellites.trails} width={photo.width} /> : marks === "hot" ? <HotMarks report={r} width={photo.width} /> : null)} />
        </div>
        {!r && !error && <Card><Loading label="Measuring noise, glow and trails" /></Card>}
        {r && fixes && (
          <Card title="What we suggest">
            {fixes.length === 0 && <p className="text-soft">This photo already looks clean. You can still try any correction in the studio.</p>}
            <ul className="space-y-4">
              {fixes.map((k) => <li key={k}><h4 className="font-medium">{OPERATIONS[k]}</h4><p className="text-[15px] text-soft">{r.recommended[k].reason}</p></li>)}
            </ul>
            {r.satellites.uncertain > 0 && r.satellites.confident === 0 && <p className="mt-4 text-[15px] text-soft">{r.recommended.satellites.reason}</p>}
            <div className="mt-5 border-t border-line pt-4">
              <Segments label="Show on the photo" value={marks} onChange={setMarks} options={[{ value: "trails", label: "Trails" }, { value: "hot", label: "Hot pixels" }, { value: "none", label: "Photo only" }]} />
              <p className="mt-2 text-sm text-soft">{marks === "trails" ? (r.satellites.trails.length ? "Orange: clear trail. Grey dashes: uncertain." : "No trails were found.") : marks === "hot" ? `Showing ${count(r.hot_pixels.positions.length)} of ${count(r.hot_pixels.count)}.` : "The photo without marks."}</p>
            </div>
          </Card>
        )}
      </div>

      {r && (
        <>
          <h2 className="mt-5 mb-2.5 text-lg">Measurements</h2>
          <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-6">
            <Reading title="Noise" grade={r.noise.grade} value={percent(r.noise.relative, 1)} unit="of sky brightness">Grain that varies from pixel to pixel.</Reading>
            <Reading title="Background glow" grade={r.background.grade} value={percent(r.background.gradient)} unit="change across the sky">
              {r.background.colour_cast > 0.08 ? `The sky has a ${percent(r.background.colour_cast)} colour cast.` : "The sky colour is close to neutral."}
              {r.background.possible_structure_fraction > 0.02 && ` ${percent(r.background.possible_structure_fraction)} of it may be real nebulosity, so it is protected.`}
            </Reading>
            <Reading title="Satellite trails" value={String(r.satellites.confident)} unit={r.satellites.confident === 1 ? "clear trail" : "clear trails"}>
              {r.satellites.uncertain ? `${r.satellites.uncertain} more uncertain line${r.satellites.uncertain > 1 ? "s" : ""} for you to check.` : "No uncertain lines."}
            </Reading>
            <Reading title="Hot pixels" grade={r.hot_pixels.grade} value={count(r.hot_pixels.count)} unit="found">{r.hot_pixels.per_million.toFixed(0)} per million pixels.</Reading>
            <Reading title="Uneven lighting" grade={r.illumination.grade} value={percent(r.illumination.unevenness, 1)} unit="patchiness">Dust shadows raise this, but so can real nebulae.</Reading>
            <Reading title="Dark corners" grade={r.vignetting.grade} value={percent(r.vignetting.corner_darkening)} unit="darker than the centre">Flat frames are the accurate fix for this.</Reading>
          </div>
          <Reveal label="Details" className="mt-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <Card title="Sky brightness"><SkyProfile horizontal={r.background.horizontal} vertical={r.background.vertical} /></Card>
            <Card title="Histogram"><Histogram data={r.histogram} channels={r.channels} /></Card>
          </div>
          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <Card title="Photo details">
              <Facts rows={[
                ["Size", `${r.image.width} x ${r.image.height} (${r.image.megapixels} MP)`], ["Format", `${r.image.format}, ${r.image.bit_depth}-bit, ${r.image.channels === 1 ? "monochrome" : "colour"}`],
                ["Taken with", CAMERAS[photo.camera_type]], ["Camera", photo.details.camera], ["Exposure", photo.details.exposure_s && `${photo.details.exposure_s} s`], ["ISO", photo.details.iso],
                ["Pixel values", r.image.linear ? "Linear (unprocessed)" : "Already tone-adjusted"], ["Stars detected", count(r.stars.count)], ["Burnt-out pixels", `${r.clipping.white_percent}%`], ["Analysis time", `${r.seconds} s`],
              ]} />
            </Card>
            <Card title="Calibration frames" aside={<LinkButton to={`/studio/${imageId}#frames`} look="quiet">Add frames <ArrowRight size={16} aria-hidden /></LinkButton>}>
              <Facts rows={(Object.keys(FRAMES) as FrameKind[]).map((k) => {
                const all = photo.frames.filter((f) => f.kind === k).length;
                return [FRAMES[k].name, all ? `${r.frames[k]} usable of ${all}` : "None added"];
              })} />
            </Card>
          </div>
          </Reveal>
        </>
      )}
    </>
  );
}

function Reading({ title, value, unit, grade, children }: { title: string; value: string; unit: string; grade?: Grade; children: ReactNode }) {
  return (
    <Card className="!p-4">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1"><h3 className="text-[15px]">{title}</h3>{grade && <Tag tone={WORD[grade].tone}>{WORD[grade].text}</Tag>}</div>
      <p className="mt-2 leading-tight"><span className="readout text-2xl font-medium">{value}</span> <span className="text-sm text-soft">{unit}</span></p>
      <p className="mt-1 text-sm text-soft">{children}</p>
    </Card>
  );
}

export function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="divide-y divide-line">
      {rows.filter(([, v]) => v !== undefined && v !== null && v !== "").map(([k, v]) => (
        <div key={k} className="flex justify-between gap-5 py-2 text-[15px]"><dt className="text-soft">{k}</dt><dd className="text-right [overflow-wrap:anywhere]">{v}</dd></div>
      ))}
    </dl>
  );
}
