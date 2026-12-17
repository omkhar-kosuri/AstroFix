import { useState } from "react";

import { HistoryRow } from "../components/HistoryRow";
import { Button, Card, Confirm, EmptyState, ErrorNote, LinkButton, PageHead, Skeleton } from "../components/ui";
import { api } from "../lib/api";
import { useLoad, useTitle } from "../lib/hooks";

export default function History() {
  useTitle("History");
  const { data, error, reload, setData } = useLoad(api.history);
  const [target, setTarget] = useState<string>(); // a run id, or "all"
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const name = data?.find((h) => h.id === target)?.image_name;

  const confirm = async () => {
    setBusy(true);
    setProblem(undefined);
    try {
      if (target === "all") {
        await api.clearHistory();
        setData(await api.history());
      } else if (target) {
        await api.deleteJob(target);
        setData((d) => d?.filter((h) => h.id !== target));
      }
    } catch (e) {
      setProblem((e as Error).message);
    }
    setBusy(false);
    setTarget(undefined);
  };

  return (
    <>
      <PageHead title="History" actions={data && data.length > 0 && <Button look="secondary" onClick={() => setTarget("all")}>Delete all results</Button>}>Every photo you have processed.</PageHead>
      {error && <ErrorNote retry={reload}>{error}</ErrorNote>}
      {problem && <div className="mb-4"><ErrorNote>{problem}</ErrorNote></div>}
      {!data && !error && <Skeleton className="h-96" />}
      {data?.length === 0 && <EmptyState title="Nothing processed yet" action={<LinkButton to="/upload">Upload a photo</LinkButton>}>Once you process a photo, its result and report are kept here.</EmptyState>}
      {data && data.length > 0 && <Card><ul className="-my-3.5 divide-y divide-line">{data.map((h) => <HistoryRow key={h.id} item={h} onDelete={() => setTarget(h.id)} />)}</ul></Card>}
      <Confirm open={!!target} busy={busy} onClose={() => setTarget(undefined)} onConfirm={confirm} title={target === "all" ? "Delete all results?" : "Delete this result?"} action="Delete">
        {target === "all" ? "Every finished result and report will be removed." : `The result and report for ${name ?? "this photo"} will be removed.`} This cannot be undone. Your original photos are kept.
      </Confirm>
    </>
  );
}
