import { ArrowRight } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";

import { api } from "../lib/api";
import { useLoad } from "../lib/hooks";
import { Button, ErrorNote, Skeleton, Tag } from "./ui";

/** Built-in photos for anyone without one to hand. Each says what is real and what is simulated. */
export function Samples() {
  const { data, error, reload } = useLoad(api.formats);
  const [busy, setBusy] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const go = useNavigate();
  const open = async (id: string) => {
    setBusy(id);
    setProblem(undefined);
    try {
      go(`/analysis/${(await api.sample(id)).id}`);
    } catch (e) {
      setProblem((e as Error).message);
      setBusy(undefined);
    }
  };
  if (error) return <ErrorNote retry={reload}>{error}</ErrorNote>;
  return (
    <div>
      {problem && <div className="mb-3"><ErrorNote>{problem}</ErrorNote></div>}
      <div className="grid gap-4 md:grid-cols-3">
        {!data && [0, 1, 2].map((i) => <Skeleton key={i} className="h-80" />)}
        {data?.samples.map((s) => (
          <article key={s.id} data-tilt="4" className="flex flex-col overflow-hidden rounded-xl border border-line bg-panel">
            <img src={`/demo/${s.id}_before.jpg`} alt="" className="aspect-[16/9] w-full object-cover" />
            <div className="flex flex-1 flex-col items-start p-4">
              <Tag>{s.kind}</Tag>
              <h3 className="mt-2.5">{s.title}</h3>
              <p className="mt-1 mb-4 text-sm text-soft">{s.description}</p>
              <Button look="secondary" className="mt-auto" busy={busy === s.id} disabled={!!busy} onClick={() => open(s.id)}>
                {busy === s.id ? "Preparing the sample" : <>Use this sample <ArrowRight size={17} aria-hidden /></>}
              </Button>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
