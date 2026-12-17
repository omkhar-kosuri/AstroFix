import { ArrowRight, Clock3, Images, ScanSearch, Sparkles, Upload, Wand2 } from "lucide-react";
import { Link } from "react-router-dom";

import { Bars } from "../components/Charts";
import { HistoryRow } from "../components/HistoryRow";
import { Card, EmptyState, ErrorNote, LinkButton, PageHead, Skeleton, Tag } from "../components/ui";
import { api, urls } from "../lib/api";
import { CAMERAS, count, OPERATIONS } from "../lib/format";
import { useLoad, useTitle } from "../lib/hooks";

export default function Dashboard() {
  useTitle("Dashboard");
  const { data, error, reload } = useLoad(() => Promise.all([api.stats(), api.history(), api.photos(), api.models()]));
  const [stats, history, photos, models] = data ?? [];
  const fresh = stats?.images === 0;

  return (
    <>
      <PageHead title={fresh ? "Welcome to AstroFix AI" : "Welcome back"} actions={
        <>
          <LinkButton to="/upload#samples" look="secondary"><Images size={18} aria-hidden /> Try a sample</LinkButton>
          <LinkButton to="/upload"><Upload size={18} aria-hidden /> Upload a photo</LinkButton>
        </>
      }>
        {fresh ? "Upload your first night-sky photo, or explore with a sample." : "Pick up where you left off, or start with a new photo."}
      </PageHead>
      {error && <div className="mb-6"><ErrorNote retry={reload}>{error}</ErrorNote></div>}

      {!stats && !error && <Skeleton className="h-24" />}
      {stats && (
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line/90 shadow-[0_16px_40px_rgb(0_0_0_/_0.12)] lg:grid-cols-5">
          {[
            { label: "Photos uploaded", value: count(stats.images), icon: Images },
            { label: "Photos processed", value: count(stats.completed), icon: Wand2 },
            { label: "Average time", value: stats.average_seconds === null ? "None yet" : `${stats.average_seconds} s`, icon: Clock3 },
            { label: "Trails removed", value: count(stats.trails_removed), icon: ScanSearch },
            { label: "Hot pixels repaired", value: count(stats.hot_pixels_repaired), icon: Sparkles },
          ].map(({ label, value, icon: Icon }) => (
            <div key={label} className="relative flex min-h-28 flex-col-reverse justify-end overflow-hidden bg-panel p-5 last:col-span-2 lg:last:col-span-1">
              <Icon className="absolute top-4 right-4 text-violet/45" size={20} aria-hidden />
              <dt className="text-sm text-soft">{label}</dt>
              <dd className="readout mt-1 text-2xl font-medium">{value}</dd>
            </div>
          ))}
        </dl>
      )}

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[1.75fr_1fr]">
          <Card className="bg-panel/95" title="Recent results" aside={history && history.length > 0 && <Link to="/history" className="text-sm font-medium text-lilac hover:text-ink">See all</Link>}>
          {!history && !error && <Skeleton className="h-52" />}
          {history?.length === 0 && <EmptyState title="No results yet" action={<LinkButton to="/upload">Upload a photo</LinkButton>}>Processed photos will appear here, ready to compare and download.</EmptyState>}
          {history && history.length > 0 && <ul className="divide-y divide-line">{history.slice(0, 5).map((h) => <HistoryRow key={h.id} item={h} />)}</ul>}
        </Card>
        <div className="grid gap-6">
          <Card title="Noise reduction methods">
            {!models && !error && <Skeleton className="h-40" />}
            <ul className="space-y-4">
              {models?.map((m) => (
                <li key={m.id}>
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-semibold">{m.name}</span>
                    <Tag tone={m.status === "ready" ? "clear" : "look"}>{m.status === "ready" ? "Ready" : "Not trained"}</Tag>
                  </div>
                  <p className="mt-0.5 text-sm text-soft">{m.description}</p>
                </li>
              ))}
            </ul>
          </Card>
          {stats && stats.operations.length > 0 && (
            <Card title="Corrections applied"><Bars unit="times" data={stats.operations.map((o) => ({ name: OPERATIONS[o.operation] ?? o.operation, value: o.count }))} /></Card>
          )}
        </div>
      </div>

      {photos && photos.length > 0 && (
        <section className="mt-9">
          <h2 className="mb-4 text-xl">Your photos</h2>
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {photos.slice(0, 8).map((p) => (
              <li key={p.id}>
                <Link to={`/studio/${p.id}`} className="group block rounded-xl">
                  <div className="overflow-hidden rounded-xl border border-line bg-black shadow-[0_8px_20px_rgb(0_0_0_/_0.15)] transition-all duration-200 group-hover:-translate-y-0.5 group-hover:border-violet group-hover:shadow-[0_14px_30px_rgb(0_0_0_/_0.2)]">
                    <img src={urls.photo(p.id, "auto", 480)} alt="" loading="lazy" className="aspect-[4/3] w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" />
                  </div>
                  <span className="mt-2 flex items-center gap-1.5 text-[15px] font-medium"><span className="truncate" title={p.name}>{p.name}</span><ArrowRight size={15} className="shrink-0 text-lilac" aria-hidden /></span>
                  <span className="text-sm text-soft">{CAMERAS[p.camera_type]}, {p.format}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
