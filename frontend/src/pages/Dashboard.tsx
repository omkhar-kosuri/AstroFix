import { Aperture, ArrowUpRight, BrainCircuit, Download, Images, Layers, RotateCw, SplitSquareHorizontal, Upload, Waves } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis } from "recharts";

import { useBackdrop } from "../components/Shell";
import { Card, cx, EmptyState, ErrorNote, LinkButton, PageHead, Segments, Skeleton, Tag, Verdict } from "../components/ui";
import { FIT, Viewer } from "../components/Viewer";
import { api, urls } from "../lib/api";
import { ago, CAMERAS, count, OPERATIONS, when } from "../lib/format";
import { useLoad, useTitle } from "../lib/hooks";
import type { HistoryItem, Job, Model, Photo } from "../lib/types";

export default function Dashboard() {
  useTitle("Overview");
  const { data, error, reload } = useLoad(async () => {
    const [stats, history, photos, models] = await Promise.all([api.stats(), api.history(), api.photos(), api.models()]);
    const last = history.find((h) => h.status === "done");
    const job = last ? await api.job(last.id).catch(() => undefined) : undefined;
    return { stats, history, photos, models, last, job };
  });
  const { stats, history, photos, models, last, job } = data ?? {};
  useBackdrop(last ? urls.result(last.id, "result", "auto", 2000) : photos?.[0] ? urls.photo(photos[0].id, "auto", 2000) : null);
  const fresh = stats?.images === 0;

  return (
    <>
      <PageHead title="Your night sky, at a glance" actions={
        <>
          <LinkButton to="/upload#samples" look="secondary"><Images size={18} strokeWidth={1.5} aria-hidden /> Try a sample</LinkButton>
          <LinkButton to="/upload" look="accent"><Upload size={18} strokeWidth={1.5} aria-hidden /> Upload a photo</LinkButton>
        </>
      }>
        {fresh ? "Upload your first night-sky photo, or explore with a sample." : "Your latest result, the photos behind it, and every correction made."}
      </PageHead>
      {error && <div className="mb-6"><ErrorNote retry={reload}>{error}</ErrorNote></div>}

      {stats && (
        <dl className="glass mb-5 grid grid-cols-2 divide-line rounded-xl sm:grid-cols-3 lg:grid-cols-5 lg:divide-x">
          {[
            ["Photos", count(stats.images)],
            ["Processed", count(stats.completed)],
            ["Average time", stats.average_seconds === null ? "–" : `${stats.average_seconds}s`],
            ["Trails removed", count(stats.trails_removed)],
            ["Hot pixels repaired", count(stats.hot_pixels_repaired)],
          ].map(([label, value]) => (
            <div key={label} className="flex flex-col-reverse gap-1.5 px-5 py-4">
              <dt className="eyebrow text-faint">{label}</dt>
              <dd className="figure text-[34px] leading-none">{value}</dd>
            </div>
          ))}
        </dl>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        {!data && !error ? <Skeleton className="h-[540px]" />
          : photos?.length === 0 ? (
            <EmptyState title="No photos yet" action={<LinkButton to="/upload#samples" look="secondary">Try a sample</LinkButton>}>
              Your photos appear here with their camera and file details.
            </EmptyState>
          ) : <Stage last={last} job={job} photo={job?.image ?? photos?.[0]} />}

        <QualityReport last={last} job={job} byDay={stats?.by_day} loading={!data && !error} />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px_300px]">
        <Timeline history={history} onRefresh={reload} />
        {!models && !error && <><Skeleton className="h-56" /><Skeleton className="h-56" /></>}
        {models && pickModels(models).map((m) => <ModelCard key={m.id} model={m} />)}
      </div>

      {photos && photos.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-4 text-xl">Your photos</h2>
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            {photos.map((p) => (
              <li key={p.id}>
                <Link to={`/studio/${p.id}`} data-tilt className="glass group block overflow-hidden rounded-xl p-1.5">
                  <span className="relative block overflow-hidden rounded-[13px]">
                    <img src={urls.photo(p.id, "auto", 480)} alt="" loading="lazy" className="aspect-[4/3] w-full bg-black object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]" />
                    <span className="absolute top-2 right-2">{p.has_analysis ? <Tag tone="clear">Analysed</Tag> : <Tag tone="look">Not analysed</Tag>}</span>
                  </span>
                  <span className="block truncate px-1.5 pt-2 text-sm font-medium" title={p.name}>{p.name}</span>
                  <span className="block px-1.5 pb-1 text-sm text-faint">{CAMERAS[p.camera_type].split(" ")[0]} · {p.width}×{p.height} · {p.format}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

/** The middle of the page: the latest result, before and after, with its details and shortcuts on glass. */
function Stage({ last, job, photo: p }: { last?: HistoryItem; job?: Job; photo?: Photo }) {
  const [view, setView] = useState(FIT);
  if (!p) return null;
  const done = last && job?.image.id === p.id ? last : undefined;
  const tools = done
    ? [
        { to: `/results/${done.id}`, label: "Open the result", icon: ArrowUpRight },
        { to: `/compare/${done.id}`, label: "Compare before and after", icon: SplitSquareHorizontal },
        { to: `/studio/${done.image_id}?run=${done.id}`, label: "Adjust in the studio", icon: Layers },
        { to: `/analysis/${done.image_id}`, label: "See the analysis", icon: Aperture },
        { href: urls.download(done.id, "png", false), label: "Download PNG", icon: Download },
      ]
    : [
        { to: `/studio/${p.id}`, label: "Clean it in the studio", icon: Layers },
        { to: `/analysis/${p.id}`, label: "See the analysis", icon: Aperture },
      ];
  const look = "glass-ios grid size-10 place-items-center rounded-full text-soft transition-colors hover:bg-white/[0.12] hover:text-ink";
  return (
    <section aria-label="Latest photo" className="glass flex min-w-0 flex-col rounded-2xl p-2.5">
      <Viewer key={p.id} cover width={p.width} height={p.height} src={urls.photo(p.id)} after={done ? urls.result(done.id) : undefined}
        alt={done ? "Original photo" : p.name} afterAlt="Processed photo" view={view} onView={setView}
        className="h-[min(56vh,80vw)] min-h-72 lg:h-auto lg:min-h-[440px] lg:flex-1" label={done ? undefined : "Not processed yet"} />
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 px-2.5 pt-3.5 pb-1.5">
        <div className="min-w-0 flex-1 basis-56">
          <p className="flex items-center gap-2.5">
            {done && <span className="glass-tint shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium">Latest</span>}
            <span className="truncate font-medium" title={p.name}>{p.name}</span>
          </p>
          <p className="readout mt-1 truncate text-[13px] text-faint">
            {CAMERAS[p.camera_type].split(" ")[0]} · {p.width}×{p.height} · {p.format}, {p.bit_depth}-bit · {ago(done?.created_at ?? p.created_at)}
          </p>
        </div>
        <nav aria-label={done ? "Latest result" : "This photo"} className="flex gap-1.5">
          {tools.map(({ to, href, label, icon: Icon }) => href
            ? <a key={label} href={href} download aria-label={label} title={label} className={look}><Icon size={17} strokeWidth={1.5} aria-hidden /></a>
            : <Link key={label} to={to!} aria-label={label} title={label} className={look}><Icon size={17} strokeWidth={1.5} aria-hidden /></Link>)}
        </nav>
      </div>
    </section>
  );
}

function QualityReport({ last, job, byDay, loading }: { last?: HistoryItem; job?: Job; byDay?: { day: string; count: number }[]; loading: boolean }) {
  if (loading) return <Skeleton className="h-[540px]" />;
  const stars = job?.result?.validation.stars;
  const score = stars?.matched_percent ?? null;
  const week = (byDay ?? []).slice(-7).map((d) => ({ day: new Date(d.day).toLocaleDateString(undefined, { weekday: "short" }), runs: d.count }));
  return (
    <Card title="Quality report" sub={last ? `${last.image_name}` : "Process a photo to see its report"} to={last ? `/results/${last.id}` : undefined} className="flex flex-col">
      {last && <p className="readout -mt-2 mb-4 truncate rounded-full bg-white/[0.05] px-3 py-1.5 text-xs text-soft">Run {last.id.slice(0, 8)} · {when(last.created_at)}</p>}
      <div className="rounded-xl bg-white/[0.04] p-4 ring-1 ring-white/[0.06]">
        <div className="flex items-center justify-between text-sm text-soft">
          <span>Star check</span>
          {last && <Verdict verdict={last.verdict} />}
        </div>
        <Dial value={score} />
        <p className="mt-3 text-sm text-faint">
          {stars ? `${count(stars.matched)} of ${count(stars.original)} stars found again after processing; ${stars.new_unexplained} unexplained new.` : "Every run checks that stars were kept, not invented."}
        </p>
      </div>

      <div className="mt-4 flex-1 rounded-xl bg-white/[0.04] p-4 ring-1 ring-white/[0.06]">
        <div className="flex items-center justify-between text-sm text-soft">
          <span>Runs this week</span>
          <span className="rounded-full bg-white/[0.06] px-2.5 py-0.5 text-xs">7 days</span>
        </div>
        {week.length > 1 ? (
          <div className="mt-3 h-32">
            <ResponsiveContainer>
              <LineChart data={week} margin={{ top: 8, right: 6, left: 6, bottom: 0 }}>
                <XAxis dataKey="day" stroke="#8193a6" fontSize={11} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={{ background: "rgba(12,18,27,0.94)", border: "1px solid rgba(165,214,255,0.16)", borderRadius: 12, color: "#f1f7fb", fontSize: 13 }} formatter={(v) => [v, "Runs"]} />
                <Line dataKey="runs" type="monotone" stroke="#38bdf8" strokeWidth={2} dot={{ r: 3, fill: "#05070b", stroke: "#a5f3fc", strokeWidth: 2 }} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : <p className="mt-3 text-sm text-faint">A trend appears after runs on two different days.</p>}
      </div>

      <div className="mt-4 flex items-center justify-between rounded-full bg-white/[0.04] px-4 py-2.5 text-sm ring-1 ring-white/[0.06]">
        <span className="text-soft">Last run</span>
        <span>{last ? ago(last.created_at) : "Never"}</span>
      </div>
    </Card>
  );
}

/** A ring of ticks lit in blue up to the score, with the figure in the middle. */
function Dial({ value }: { value: number | null }) {
  const n = 60;
  const lit = value === null ? 0 : Math.round((value / 100) * n);
  return (
    <div className="relative mx-auto mt-3 aspect-square w-full max-w-[220px]">
      <svg viewBox="0 0 200 200" className="size-full" aria-hidden>
        <defs>
          <radialGradient id="dial-glow"><stop offset="0%" stopColor="#38bdf8" stopOpacity="0.35" /><stop offset="100%" stopColor="#38bdf8" stopOpacity="0" /></radialGradient>
        </defs>
        <circle cx="100" cy="100" r="70" fill="url(#dial-glow)" />
        <circle cx="100" cy="100" r="66" fill="none" stroke="rgb(165 214 255 / 0.12)" strokeWidth="1" />
        {Array.from({ length: n }, (_, i) => {
          const a = (i / n) * Math.PI * 2 - Math.PI / 2;
          const long = i % 5 === 0;
          const r1 = long ? 78 : 81, r2 = 92;
          const on = i < lit;
          return <line key={i} x1={100 + r1 * Math.cos(a)} y1={100 + r1 * Math.sin(a)} x2={100 + r2 * Math.cos(a)} y2={100 + r2 * Math.sin(a)}
            stroke={on ? "#38bdf8" : "rgb(165 214 255 / 0.16)"} strokeOpacity={on ? 0.5 + (0.5 * i) / n : 1} strokeWidth={long ? 2.4 : 1.6} strokeLinecap="round" />;
        })}
      </svg>
      <div className="absolute inset-0 grid place-content-center text-center">
        <p className="figure text-[52px] leading-none">{value === null ? "–" : value.toFixed(1)}<span className="text-[22px] text-ice">{value === null ? "" : "%"}</span></p>
        <p className="eyebrow mt-2 justify-center">Stars kept</p>
      </div>
    </div>
  );
}

function Timeline({ history, onRefresh }: { history?: HistoryItem[]; onRefresh: () => void }) {
  const [filter, setFilter] = useState<"all" | "review">("all");
  const runs = useMemo(() => (history ?? []).filter((h) => filter === "all" || h.verdict === "review" || h.status === "failed").slice(0, 9).reverse(), [history, filter]);
  // The axis ends now and covers at least the last hour, so a single run still sits on a readable scale.
  const t1 = Date.now();
  const first = runs.length ? new Date(runs[0].created_at).getTime() : t1;
  const t0 = Math.min(first - (t1 - first) * 0.08, t1 - 3600e3);
  const span = t1 - t0;
  const marks = Array.from({ length: 5 }, (_, i) => new Date(t0 + (span * i) / 4));
  const fmt = (d: Date) => span > 2 * 86400e3 ? d.toLocaleDateString(undefined, { day: "numeric", month: "short" }) : d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });

  return (
    <Card title="Processing timeline" className="min-w-0" aside={
      <>
        <Segments label="Show" value={filter} onChange={setFilter} options={[{ value: "all", label: "All runs" }, { value: "review", label: "Worth a look" }]} />
        <button type="button" onClick={onRefresh} aria-label="Refresh" title="Refresh" className="grid size-9 place-items-center rounded-full text-soft hover:bg-raised hover:text-ink">
          <RotateCw size={17} strokeWidth={1.5} aria-hidden />
        </button>
      </>
    }>
      {!history && <Skeleton className="h-40" />}
      {history && runs.length === 0 && <p className="py-10 text-center text-sm text-faint">{filter === "all" ? "No runs yet. Processed photos appear here in order." : "Nothing needs a look."}</p>}
      {runs.length > 0 && (
        <div className="overflow-x-auto">
          <div className="relative min-w-[520px] pt-1 pb-2">
            <div className="readout flex justify-between text-xs text-faint">{marks.map((m, i) => <span key={i}>{fmt(m)}</span>)}</div>
            <div aria-hidden className="mt-2 flex justify-between">{marks.map((_, i) => <span key={i} className="h-2 w-px bg-white/20" />)}</div>
            <ol className="relative mt-3 h-[124px]">
              {runs.map((r, i) => {
                const x = Math.min(((new Date(r.created_at).getTime() - t0) / span) * 100, 76);
                const tone = r.status === "failed" ? "alert" : r.verdict === "review" ? "look" : "plain";
                return (
                  <li key={r.id} className="absolute" style={{ left: `min(${x}%, calc(100% - 15.5rem))`, top: (i % 3) * 42 }}>
                    <Link to={r.status === "done" ? `/results/${r.id}` : `/studio/${r.image_id}?run=${r.id}`} title={`${r.image_name}, ${when(r.created_at)}`}
                      className={cx("flex max-w-[15rem] items-center gap-2 truncate rounded-full border px-3 py-1.5 text-sm transition-colors",
                        tone === "alert" ? "border-alert/50 bg-[repeating-linear-gradient(135deg,rgb(255_107_107/0.22)_0_6px,rgb(255_107_107/0.1)_6px_12px)] text-[#ffd2cd]"
                          : tone === "look" ? "border-sodium/40 bg-sodium/[0.12] text-sodium hover:bg-sodium/20"
                          : "border-white/10 bg-white/[0.06] text-soft hover:bg-white/[0.12] hover:text-ink")}>
                      <span className="truncate">{r.image_name}</span>
                      <span className="shrink-0 text-faint">{r.operations.map((o) => OPERATIONS[o] ?? o)[0] ?? "Nothing applied"}</span>
                    </Link>
                  </li>
                );
              })}
            </ol>
            <span aria-hidden className="absolute top-6 right-0 bottom-0 w-px bg-gradient-to-b from-ink/70 to-transparent">
              <span className="absolute -top-1 -left-[3px] size-[7px] rounded-full bg-ink" />
            </span>
          </div>
        </div>
      )}
    </Card>
  );
}

const pickModels = (models: Model[]) => [models.find((m) => m.kind === "neural"), models.find((m) => m.id === "starlet") ?? models.find((m) => m.kind === "classical")].filter(Boolean) as Model[];

function ModelCard({ model: m }: { model: Model }) {
  const ready = m.status === "ready";
  const Icon = m.kind === "neural" ? BrainCircuit : Waves;
  return (
    <Card title={m.name} sub={m.kind === "neural" ? "Neural network" : "Classical method"}>
      <div className="grid h-20 place-items-center rounded-xl bg-white/[0.03] ring-1 ring-white/[0.05]">
        <Icon size={40} strokeWidth={1} className="text-soft" aria-hidden />
      </div>
      <div className="mt-4 flex items-center justify-between">
        <Tag tone={ready ? "clear" : "look"}>{ready ? "Ready" : "Not trained"}</Tag>
        <svg aria-hidden viewBox="0 0 100 20" className="h-5 w-24 text-soft" fill="none" stroke="currentColor" strokeWidth={1.5}>
          <path d="M0 15h18v-8h16v5h14v-9h18v12h14v-4h20" />
          <circle cx="98" cy="11" r="2" fill="currentColor" />
        </svg>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-2 text-sm">
        <div><dt className="text-faint">Parameters</dt><dd className="readout">{m.card.parameters ? count(m.card.parameters) : "None to learn"}</dd></div>
        <div><dt className="text-faint">Trained on</dt><dd className="truncate" title={m.card.training_data}>{m.card.training_data ? "Simulated skies" : "Not needed"}</dd></div>
      </dl>
    </Card>
  );
}
