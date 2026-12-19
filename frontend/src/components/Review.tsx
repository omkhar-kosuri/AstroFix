import { Eye, EyeOff, TriangleAlert } from "lucide-react";

import type { Validation } from "../lib/types";
import { Button, cx } from "./ui";

/** A strongly changed area larger than this share of the picture is named first, as the main reason. */
const WIDE_CHANGE_PERCENT = 1;

const share = (p: number) => `${p >= 10 ? p.toFixed(0) : p >= 1 ? p.toFixed(1) : p.toFixed(2)}%`;

/** Why the result needs a look, in one sentence, built only from what the check measured. */
export function reviewHeadline(v: Validation): string {
  const p = v.pixels.heavily_altered_percent;
  if (p >= WIDE_CHANGE_PERCENT) {
    // The integrity check counts a pixel as strongly changed above four times the noise.
    const unexplained = (v.regions ?? []).some((r) => r.cause === "other");
    return `Brightness changed by more than four times the noise across ${share(p)} of the image.`
      + (unexplained ? " This may be buildings, trees or clouds, so please review." : "");
  }
  return v.concerns[0] ?? v.summary;
}

/** The amber "worth a look" panel: the specific reason, every other concern, and a button that marks the places. */
export function ReviewPanel({ v, showing, onShow, className }: { v: Validation; showing?: boolean; onShow?: () => void; className?: string }) {
  if (v.verdict !== "review") return null;
  const head = reviewHeadline(v);
  const rest = v.concerns.filter((c) => c !== head);
  const marks = (v.regions?.length ?? 0) + v.review.length > 0;
  return (
    <div className={cx("flex flex-wrap items-start gap-x-4 gap-y-3 rounded-xl border border-sodium/45 bg-[rgb(40_30_8/0.72)] p-4 backdrop-blur-xl", className)}>
      <TriangleAlert size={20} className="mt-0.5 shrink-0 text-sodium" aria-hidden />
      <div className="min-w-0 flex-1 basis-64">
        <p className="text-[16px] leading-snug"><span className="font-semibold text-sodium">Worth a look:</span> {head}</p>
        {rest.length > 0 && (
          <ul className="mt-2 list-disc space-y-1 pl-5 text-[15px] text-soft marker:text-sodium/70">
            {rest.map((c) => <li key={c}>{c}</li>)}
          </ul>
        )}
      </div>
      {onShow && marks && (
        <Button look="secondary" onClick={onShow} aria-pressed={showing} className="shrink-0">
          {showing ? <EyeOff size={17} aria-hidden /> : <Eye size={17} aria-hidden />}{showing ? "Hide the marks" : "Show me"}
        </Button>
      )}
    </div>
  );
}
