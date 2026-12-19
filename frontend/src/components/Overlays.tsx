import type { AnalysisReport, Trail, Validation } from "../lib/types";

// All shapes use full-size pixel coordinates; strokes keep a constant width on screen.
const FIXED = { vectorEffect: "non-scaling-stroke" as const, fill: "none" };

export function TrailMarks({ trails, chosen, width }: { trails: Trail[]; chosen?: Set<number>; width: number }) {
  const size = width / 42;
  return (
    <>
      {trails.map((t) => {
        const picked = chosen ? chosen.has(t.id) : t.status === "confident";
        // Two rails beside the trail, so the trail itself stays visible.
        const len = Math.hypot(t.x2 - t.x1, t.y2 - t.y1) || 1;
        const gap = t.width + width / 160;
        const nx = (-(t.y2 - t.y1) / len) * gap, ny = ((t.x2 - t.x1) / len) * gap;
        const mx = t.x1 + (t.x2 - t.x1) * 0.3 + nx * 2, my = t.y1 + (t.y2 - t.y1) * 0.3 + ny * 2 + size;
        const colour = picked ? "#f0a64b" : "#a3a9b8";
        return (
          <g key={t.id} stroke={colour}>
            {[1, -1].map((s) => <line key={s} x1={t.x1 + nx * s} y1={t.y1 + ny * s} x2={t.x2 + nx * s} y2={t.y2 + ny * s} strokeWidth={1.75} strokeDasharray={picked ? undefined : "6 5"} {...FIXED} />)}
            <circle cx={mx} cy={my} r={size * 0.72} fill="#05070b" stroke={colour} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
            <text x={mx} y={my} fill={colour} stroke="none" fontSize={size} fontWeight={700} textAnchor="middle" dominantBaseline="central">{t.id}</text>
          </g>
        );
      })}
    </>
  );
}

export function HotMarks({ report, width }: { report: AnalysisReport; width: number }) {
  return <>{report.hot_pixels.positions.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={width / 200} stroke="#ff8577" strokeWidth={1.25} {...FIXED} />)}</>;
}

export function ReviewMarks({ validation, width, active }: { validation: Validation; width: number; active?: number }) {
  return (
    <>
      {validation.review.map((r, i) => (
        <circle key={i} cx={r.x} cy={r.y} r={width / (active === i ? 60 : 110)} stroke={r.kind.startsWith("new") ? "#fb7185" : "#f2c14e"} strokeWidth={active === i ? 3 : 1.75} {...FIXED} />
      ))}
    </>
  );
}

/** The areas that changed most, as dashed boxes, plus the single sources to check. Shown by "Show me". */
export function ChangeMarks({ validation, width }: { validation: Validation; width: number }) {
  return (
    <>
      {(validation.regions ?? []).map((r, i) => {
        // Trails and hot pixels were meant to change; anything else is what a person should look at.
        const meant = r.cause === "trail removal" || r.cause === "hot pixel repair";
        return <rect key={i} x={r.x} y={r.y} width={r.width} height={r.height} stroke={meant ? "#a5f3fc" : "#f2c14e"} strokeWidth={2.5} strokeDasharray="8 5" {...FIXED} />;
      })}
      <ReviewMarks validation={validation} width={width} />
    </>
  );
}
