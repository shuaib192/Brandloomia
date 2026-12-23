import type { ReactNode } from "react";
import { TrendingDown, TrendingUp } from "lucide-react";
import { cn } from "@/lib/utils";

const tints = [
  "linear-gradient(135deg,#d95a30,#e9993f)",
  "linear-gradient(135deg,#8faa68,#4d5f3a)",
  "linear-gradient(135deg,#e9b45a,#b45309)",
  "linear-gradient(135deg,#b6472a,#7a2e18)",
];

export function PageHeader({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-fg">{title}</h1>
        {description ? <p className="mt-1 text-sm text-muted">{description}</p> : null}
      </div>
      {children ? <div className="flex items-center gap-2">{children}</div> : null}
    </div>
  );
}

export function Delta({ value, up }: { value: string; up?: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold",
        up ? "bg-lime/15 text-lime" : "bg-brand/15 text-brand",
      )}
    >
      {up ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
      {value}
    </span>
  );
}

export function StatCard({
  label,
  value,
  delta,
  up,
  hint,
}: {
  label: string;
  value: string;
  delta?: string;
  up?: boolean;
  hint?: string;
}) {
  return (
    <div className="rounded-2xl border border-white/[0.08] bg-surface/60 p-4 transition-colors hover:border-white/15">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs text-faint">{label}</p>
        {delta ? <Delta value={delta} up={up} /> : null}
      </div>
      <p className={`mt-2 break-words font-semibold tracking-tight text-fg ${String(value).length > 14 ? "text-base" : "text-2xl"}`}>{value}</p>
      {hint ? <p className="mt-1 text-[11px] text-faint">{hint}</p> : null}
    </div>
  );
}

export function Panel({
  title,
  description,
  action,
  children,
  className,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("rounded-2xl border border-white/[0.08] bg-surface/60", className)}>
      <header className="flex items-center justify-between gap-3 border-b border-white/[0.06] px-5 py-4">
        <div>
          <h3 className="text-sm font-semibold tracking-tight text-fg">{title}</h3>
          {description ? <p className="mt-0.5 text-xs text-faint">{description}</p> : null}
        </div>
        {action}
      </header>
      <div className="p-5">{children}</div>
    </section>
  );
}

const statusStyles: Record<string, string> = {
  paid: "bg-lime/15 text-lime",
  live: "bg-lime/15 text-lime",
  published: "bg-lime/15 text-lime",
  active: "bg-lime/15 text-lime",
  pending: "bg-amber/15 text-amber",
  draft: "bg-white/10 text-muted",
  unpublished: "bg-amber/15 text-amber",
  refunded: "bg-brand/15 text-brand",
  failed: "bg-red-500/15 text-red-300",
  archived: "bg-white/10 text-muted",
};

export function StatusPill({ status }: { status: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium capitalize",
        statusStyles[status] ?? "bg-white/10 text-muted",
      )}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80" />
      {status}
    </span>
  );
}

export function Avatar({ name, className }: { name: string; className?: string }) {
  const initials = name
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const idx = name.charCodeAt(0) % tints.length;
  return (
    <span
      className={cn(
        "grid h-9 w-9 shrink-0 place-items-center rounded-full text-xs font-semibold text-white",
        className,
      )}
      style={{ background: tints[idx] }}
    >
      {initials}
    </span>
  );
}

export function AreaChart({
  data,
  labels,
  id = "area",
  className,
}: {
  data: number[];
  labels?: string[];
  id?: string;
  className?: string;
}) {
  const W = 640;
  const H = 220;
  const pad = 10;
  const max = Math.max(...data);
  const min = Math.min(...data);
  const range = max - min || 1;
  const pts = data.map((v, i) => {
    const x = (i / (data.length - 1)) * W;
    const y = H - pad - ((v - min) / range) * (H - pad * 2);
    return [x, y] as const;
  });
  const line = pts.map(([x, y], i) => (i === 0 ? `M${x},${y}` : `L${x},${y}`)).join(" ");
  const area = `M0,${H} L${pts.map(([x, y]) => `${x},${y}`).join(" L")} L${W},${H} Z`;

  return (
    <div className={cn("w-full", className)}>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-56 w-full" preserveAspectRatio="none">
        <defs>
          <linearGradient id={`${id}-fill`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#d95a30" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#d95a30" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75].map((p) => (
          <line
            key={p}
            x1="0"
            x2={W}
            y1={H * p}
            y2={H * p}
            stroke="rgba(255,240,225,0.06)"
            strokeWidth="1"
          />
        ))}
        <path d={area} fill={`url(#${id}-fill)`} />
        <path
          d={line}
          fill="none"
          stroke="#e9993f"
          strokeWidth="2.5"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r="4" fill="#e9993f" stroke="#0c0907" strokeWidth="2" />
      </svg>
      {labels ? (
        <div className="mt-2 flex justify-between text-[10px] text-faint">
          {labels.map((l) => (
            <span key={l}>{l}</span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function Bars({ data, labels }: { data: number[]; labels?: string[] }) {
  const max = Math.max(...data);
  return (
    <div className="flex h-40 items-end gap-2">
      {data.map((v, i) => (
        <div key={i} className="flex flex-1 flex-col items-center gap-1.5">
          <div
            className="w-full rounded-t-md bg-[linear-gradient(180deg,#e9993f,rgba(217,90,48,0.35))]"
            style={{ height: `${Math.max((v / max) * 100, 4)}%` }}
          />
          {labels?.[i] ? <span className="text-[9px] text-faint">{labels[i]}</span> : null}
        </div>
      ))}
    </div>
  );
}

export function Progress({ value, className }: { value: number; className?: string }) {
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]", className)}>
      <div
        className="h-full rounded-full bg-[linear-gradient(90deg,#e9993f,#d95a30)]"
        style={{ width: `${value}%` }}
      />
    </div>
  );
}
