import { Area, AreaChart, Bar, BarChart, CartesianGrid, LabelList, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const CHANNEL: Record<string, string> = { red: "#e0614f", green: "#3f9d6b", blue: "#4f86e8", mono: "#a9b3c9" };
const AXIS = { stroke: "#6f7a93", fontSize: 12, tickLine: false } as const;
const TIP = {
  contentStyle: { background: "rgba(10,14,28,0.94)", border: "1px solid rgba(163,189,255,0.16)", borderRadius: 12, color: "#f4f6fb", fontSize: 13 },
  labelStyle: { color: "#a9b3c9" },
  itemStyle: { color: "#eef0f5" },
};
const name = (c: string) => c[0].toUpperCase() + c.slice(1);

export function Histogram({ data, channels }: { data: Record<string, number>[]; channels: string[] }) {
  // Star counts span thousands to one, so the count axis is logarithmic.
  const rows = data.map((d) => ({ ...d, ...Object.fromEntries(channels.map((c) => [c, Math.max(d[c], 1)])) }));
  return (
    <figure>
      <div className="h-60">
        <ResponsiveContainer>
          <AreaChart data={rows} margin={{ top: 6, right: 8, left: 0, bottom: 4 }}>
            <CartesianGrid stroke="rgba(255,255,255,0.07)" vertical={false} />
            <XAxis dataKey="level" type="number" domain={["dataMin", "dataMax"]} tickFormatter={(v) => `${+(v * 100).toFixed(1)}%`} {...AXIS} />
            <YAxis scale="log" domain={[1, "auto"]} tickFormatter={(v) => Intl.NumberFormat("en", { notation: "compact" }).format(v)} width={44} {...AXIS} axisLine={false} />
            <Tooltip {...TIP} labelFormatter={(v) => `Brightness ${(Number(v) * 100).toFixed(1)}%`} formatter={(v, n) => [Number(v).toLocaleString("en"), name(String(n))]} />
            {channels.length > 1 && <Legend formatter={(v) => <span style={{ color: "#a9b3c9" }}>{name(v)}</span>} iconType="plainline" />}
            {channels.map((c) => <Area key={c} dataKey={c} type="monotone" stroke={CHANNEL[c]} strokeWidth={2} fill={CHANNEL[c]} fillOpacity={channels.length > 1 ? 0 : 0.1} isAnimationActive={false} />)}
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="mt-2 text-sm text-soft">How many pixels have each brightness. The tall peak is the sky; stars and nebulae are the long tail on the right.</figcaption>
    </figure>
  );
}

export function SkyProfile({ horizontal, vertical }: { horizontal: number[]; vertical: number[] }) {
  const n = Math.max(horizontal.length, vertical.length);
  const at = (a: number[], i: number) => a[Math.min(a.length - 1, Math.round((i / (n - 1)) * (a.length - 1)))] * 100;
  const rows = Array.from({ length: n }, (_, i) => ({ place: (i / (n - 1)) * 100, h: at(horizontal, i), v: at(vertical, i) }));
  const label: Record<string, string> = { h: "Left to right", v: "Top to bottom" };
  return (
    <figure>
      <div className="h-60">
        <ResponsiveContainer>
          <LineChart data={rows} margin={{ top: 6, right: 8, left: 0, bottom: 4 }}>
            <CartesianGrid stroke="rgba(255,255,255,0.07)" vertical={false} />
            <XAxis dataKey="place" type="number" domain={[0, 100]} tickFormatter={(v) => `${v}%`} {...AXIS} />
            <YAxis domain={[0, "auto"]} tickFormatter={(v) => `${+Number(v).toFixed(1)}%`} width={48} {...AXIS} axisLine={false} />
            <Tooltip {...TIP} labelFormatter={(v) => `${Number(v).toFixed(0)}% across`} formatter={(v, k) => [`${Number(v).toFixed(2)}%`, label[String(k)]]} />
            <Legend formatter={(v) => <span style={{ color: "#a9b3c9" }}>{label[v]}</span>} iconType="plainline" />
            <Line dataKey="h" stroke="#3170ff" strokeWidth={2} dot={false} isAnimationActive={false} />
            <Line dataKey="v" stroke="#6f7a93" strokeWidth={2} dot={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="mt-2 text-sm text-soft">Sky brightness across the photo. An even sky gives two flat lines; a slope is glow.</figcaption>
    </figure>
  );
}

export function Bars({ data, unit }: { data: { name: string; value: number }[]; unit: string }) {
  return (
    <div style={{ height: data.length * 36 + 8 }}>
      <ResponsiveContainer>
        <BarChart data={data} layout="vertical" margin={{ left: 0, right: 40, top: 0, bottom: 0 }} barCategoryGap={8}>
          <XAxis type="number" hide domain={[0, "dataMax"]} />
          <YAxis type="category" dataKey="name" width={126} tick={{ fill: "#a9b3c9", fontSize: 14 }} axisLine={false} tickLine={false} />
          <Tooltip {...TIP} cursor={{ fill: "rgba(255,255,255,0.05)" }} formatter={(v) => [`${v} ${unit}`, ""]} separator="" />
          <Bar dataKey="value" fill="#3170ff" radius={[0, 4, 4, 0]} barSize={14} isAnimationActive={false}>
            <LabelList dataKey="value" position="right" fill="#f4f6fb" fontSize={13} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
