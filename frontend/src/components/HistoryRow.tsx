import { CircleAlert, Download, LoaderCircle, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";

import { urls } from "../lib/api";
import { OPERATIONS, when } from "../lib/format";
import type { HistoryItem } from "../lib/types";
import { Tag, Verdict } from "./ui";

export function HistoryRow({ item, onDelete }: { item: HistoryItem; onDelete?: () => void }) {
  const done = item.status === "done";
  const to = done ? `/results/${item.id}` : `/studio/${item.image_id}?run=${item.id}`;
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3.5">
      <Link to={to} tabIndex={-1} aria-hidden className="shrink-0">
        <img src={done ? urls.result(item.id, "result", "auto", 240) : urls.photo(item.image_id, "auto", 240)} alt="" loading="lazy" className="h-16 w-24 rounded-md bg-black object-cover" />
      </Link>
      <div className="min-w-0 flex-1 basis-52">
        <Link to={to} className="block truncate font-semibold hover:text-lilac" title={item.image_name}>{item.image_name}</Link>
        <p className="text-sm text-soft">{when(item.created_at)}{item.seconds !== null && `, ${item.seconds.toFixed(1)} s`}{item.sample && ", sample photo"}</p>
        <p className="truncate text-sm text-faint">{item.operations.map((o) => OPERATIONS[o] ?? o).join(", ") || "Nothing applied"}</p>
      </div>
      {done && <Verdict verdict={item.verdict} />}
      {item.status === "failed" && <Tag tone="alert"><CircleAlert size={14} aria-hidden /> Failed</Tag>}
      {!done && item.status !== "failed" && <Tag><LoaderCircle size={14} className="animate-spin" aria-hidden /> {item.status === "queued" ? "Waiting" : "Processing"}</Tag>}
      {onDelete && (
        <div className="flex">
          {done && <a href={urls.download(item.id, "png", false)} download aria-label={`Download ${item.image_name}`} title="Download PNG" className="grid size-11 place-items-center rounded-lg text-soft hover:bg-raised hover:text-ink"><Download size={18} /></a>}
          <button type="button" onClick={onDelete} disabled={!done && item.status !== "failed"} aria-label={`Delete the result for ${item.image_name}`} title="Delete" className="grid size-11 place-items-center rounded-lg text-soft hover:bg-raised hover:text-alert disabled:opacity-35"><Trash2 size={18} /></button>
        </div>
      )}
    </li>
  );
}
