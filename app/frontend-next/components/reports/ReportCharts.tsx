"use client";

import { BarChart3 } from "lucide-react";
import { Alert, EmptyState, ErrorState, Skeleton } from "@/components/ui";
import {
  AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
} from "recharts";

const CHART_COLORS = ["#2563EB", "#0F4C81", "#03CCB5", "#84CC16", "#F97316", "#F6AB3B", "#CF3E54"];

export type ChartStyle = "bar" | "donut";

function wrapChartLabel(value: unknown, maxCharacters = 18) {
  const words = String(value ?? "").trim().split(/\s+/).filter(Boolean);
  const chunks = words.flatMap((word) => {
    if (word.length <= maxCharacters) return [word];
    return Array.from({ length: Math.ceil(word.length / maxCharacters) }, (_, index) =>
      word.slice(index * maxCharacters, (index + 1) * maxCharacters)
    );
  });
  const lines = chunks.reduce<string[]>((result, chunk) => {
    const current = result.at(-1);
    if (!current || current.length + chunk.length + 1 > maxCharacters) result.push(chunk);
    else result[result.length - 1] = `${current} ${chunk}`;
    return result;
  }, []);
  return lines.length > 0 ? lines : [""];
}

function categoryChartHeight(data: Array<Record<string, unknown>>, key: string) {
  const labelRows = data.reduce((total, item) => total + wrapChartLabel(item[key]).length, 0);
  return Math.max(240, labelRows * 16 + data.length * 18 + 48);
}

function WrappedYAxisTick({ x = 0, y = 0, payload }: { x?: number; y?: number; payload?: { value?: unknown } }) {
  const lines = wrapChartLabel(payload?.value);
  const firstLineOffset = -((lines.length - 1) * 0.55);
  return (
    <g transform={`translate(${x},${y})`} aria-hidden="true">
      <text textAnchor="end" fill="#7E8691" fontSize={10}>
        {lines.map((line, index) => (
          <tspan key={`${line}-${index}`} x={-8} dy={index === 0 ? `${firstLineOffset}em` : "1.1em"}>{line}</tspan>
        ))}
      </text>
    </g>
  );
}

export function VolumeChart({ data, loading, error, onRetry }: { data: Array<{ day: string; count: number }>; loading: boolean; error: boolean; onRetry: () => void }) {
  return (
    <div className="card-surface min-w-0 p-4 sm:p-5">
      <h2 className="mb-4 text-sm font-semibold text-ink-700">Ticket volume by day</h2>
      {loading ? <ChartSkeleton /> : error ? <SectionError onRetry={onRetry} /> : data.length > 0 ? (
        <><p className="sr-only">Daily ticket volume ranges from {Math.min(...data.map((item) => item.count))} to {Math.max(...data.map((item) => item.count))} tickets.</p><ResponsiveContainer width="100%" height={260}>
          <AreaChart data={data}>
            <defs><linearGradient id="volGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#2563EB" stopOpacity={0.3} /><stop offset="95%" stopColor="#2563EB" stopOpacity={0} /></linearGradient></defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#DDE2EA" vertical={false} />
            <XAxis dataKey="day" tick={{ fontSize: 10, fill: "#7E8691" }} interval="preserveStartEnd" />
            <YAxis tick={{ fontSize: 10, fill: "#7E8691" }} allowDecimals={false} />
            <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8, border: "1px solid #DDE2EA" }} />
            <Area type="monotone" dataKey="count" stroke="#2563EB" strokeWidth={2} fill="url(#volGrad)" isAnimationActive={false} />
          </AreaChart>
        </ResponsiveContainer></>
      ) : <EmptyChart />}
    </div>
  );
}

export function CategoryChart({ data, response, loading, error, onRetry }: { data: Array<{ name: string; value: number }>; response?: { total_categories: number; truncated: boolean }; loading: boolean; error: boolean; onRetry: () => void }) {
  return (
    <div className="card-surface min-w-0 p-4 sm:p-5">
      <h2 className="mb-4 text-sm font-semibold text-ink-700">Tickets by category</h2>
      {loading ? <ChartSkeleton /> : error ? <SectionError onRetry={onRetry} /> : data.length > 0 ? (
        <div className="space-y-4">
          {response?.truncated && <Alert variant="warning" title="Category view is limited" className="text-xs">Showing {data.length.toLocaleString()} of {response.total_categories.toLocaleString()} categories.</Alert>}
          <ResponsiveContainer width="100%" height={210}><PieChart><Pie data={data} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={78} innerRadius={40} isAnimationActive={false}>{data.map((_, index) => <Cell key={index} fill={CHART_COLORS[index % CHART_COLORS.length]} />)}</Pie><Tooltip contentStyle={{ fontSize: 12, borderRadius: 8 }} /></PieChart></ResponsiveContainer>
          <ChartLegend label="Ticket category legend" data={data} />
        </div>
      ) : <EmptyChart />}
    </div>
  );
}

export function BarSeriesCard({ title, data, loading, error, onRetry }: { title: string; data: Array<{ name: string; value: number }>; loading: boolean; error: boolean; onRetry: () => void }) {
  return (
    <div className="card-surface min-w-0 p-4 sm:p-5">
      <h2 className="mb-4 text-sm font-semibold text-ink-700">{title}</h2>
      {loading ? <ChartSkeleton /> : error ? <SectionError onRetry={onRetry} /> : data.length > 0 ? <HorizontalBarChart data={data} /> : <EmptyChart />}
    </div>
  );
}

export function CustomSeriesCard({ title, data, unit, truncated, totalGroups, style, loading, error, onRetry }: { title: string; data: Array<{ name: string; value: number; count: number }>; unit?: "tickets" | "hours" | "percent"; truncated: boolean; totalGroups: number; style: ChartStyle; loading: boolean; error: boolean; onRetry: () => void }) {
  return (
    <div className="card-surface min-w-0 p-4 sm:p-5">
      <div className="mb-4">
        <h2 className="text-sm font-semibold text-ink-700">{title}</h2>
        <p className="mt-1 text-xs text-ink-400">{unit === "hours" ? "Average hours; the sample count includes resolved tickets only." : unit === "percent" ? "Compliance percentage; the sample count includes active tickets with tracked SLA deadlines." : "Matching ticket count."}</p>
      </div>
      {truncated && <Alert variant="warning" title="Grouped view is limited" className="mb-4 text-xs">Showing the first {data.length.toLocaleString()} of {totalGroups.toLocaleString()} groups.</Alert>}
      {loading ? <ChartSkeleton /> : error ? <SectionError onRetry={onRetry} /> : data.length > 0 ? style === "donut" ? (
        <div className="space-y-4">
          <ResponsiveContainer width="100%" height={280}><PieChart><Pie data={data} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={105} innerRadius={58} isAnimationActive={false}>{data.map((_, index) => <Cell key={index} fill={CHART_COLORS[index % CHART_COLORS.length]} />)}</Pie><Tooltip contentStyle={{ fontSize: 12, borderRadius: 8 }} /></PieChart></ResponsiveContainer>
          <ChartLegend label="Custom report legend" data={data} suffix={unit === "percent" ? "%" : unit === "hours" ? "h" : ""} />
        </div>
      ) : <div className="space-y-4">
        <HorizontalBarChart data={data} suffix={unit === "percent" ? "%" : unit === "hours" ? "h" : ""} />
        {unit !== "tickets" && <ul className="grid gap-2 text-xs text-ink-500 sm:grid-cols-2" aria-label="Report sample sizes">
          {data.map((item) => <li key={item.name} className="flex min-w-0 justify-between gap-3 rounded-lg bg-linen-100 px-3 py-2"><span className="min-w-0 break-words [overflow-wrap:anywhere]">{item.name}</span><span className="shrink-0 font-semibold tabular-nums text-ink-700">{item.count.toLocaleString()} ticket{item.count === 1 ? "" : "s"}</span></li>)}
        </ul>}
      </div> : <EmptyChart />}
    </div>
  );
}

function HorizontalBarChart({ data, suffix = "" }: { data: Array<{ name: string; value: number }>; suffix?: string }) {
  return (
    <ResponsiveContainer width="100%" height={categoryChartHeight(data, "name")}>
      <BarChart data={data} layout="vertical" margin={{ left: 8, right: 24 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#DDE2EA" horizontal={false} />
        <XAxis type="number" tick={{ fontSize: 10, fill: "#7E8691" }} allowDecimals={suffix !== ""} unit={suffix} />
        <YAxis type="category" dataKey="name" tick={<WrappedYAxisTick />} width={140} interval={0} />
        <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8, border: "1px solid #DDE2EA" }} formatter={(value) => `${String(value)}${suffix}`} />
        <Bar dataKey="value" radius={[0, 4, 4, 0]} isAnimationActive={false}>{data.map((_, index) => <Cell key={index} fill={CHART_COLORS[index % CHART_COLORS.length]} />)}</Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

function ChartLegend({ label, data, suffix = "" }: { label: string; data: Array<{ name: string; value: number }>; suffix?: string }) {
  return (
    <ul className="grid min-w-0 gap-2 sm:grid-cols-2" aria-label={label}>
      {data.map((item, index) => (
        <li key={`${item.name}-${index}`} className="flex min-w-0 items-start gap-2 rounded-lg bg-linen-100 px-3 py-2 text-xs">
          <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: CHART_COLORS[index % CHART_COLORS.length] }} aria-hidden="true" />
          <span className="min-w-0 flex-1 whitespace-normal break-words leading-5 text-ink-600 [overflow-wrap:anywhere]">{item.name}</span>
          <span className="shrink-0 font-semibold tabular-nums text-ink-700">{item.value.toLocaleString()}{suffix}</span>
        </li>
      ))}
    </ul>
  );
}

function EmptyChart() {
  return <EmptyState className="min-h-[200px] border-0 bg-transparent" icon={<BarChart3 className="h-5 w-5" />} title="No data available" description="This report will populate when matching ticket activity exists." />;
}

function ChartSkeleton() { return <div className="space-y-4 py-3" aria-label="Loading report"><Skeleton className="h-44 w-full" /><Skeleton className="h-3 w-2/3" /></div>; }
function SectionError({ onRetry }: { onRetry: () => void }) { return <ErrorState className="min-h-[200px]" title="Report unavailable" description="This section could not be loaded." onRetry={() => onRetry()} />; }
