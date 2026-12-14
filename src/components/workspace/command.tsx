"use client";

import { useId, useState, type CSSProperties, type ReactNode } from "react";
import { motion } from "framer-motion";
import type { Pulse } from "@/lib/cascade";
import { formatScore } from "@/lib/performance-engine";
import { AlertTriangle, BarChart3, ShieldCheck, TrendingUp } from "lucide-react";
import { CountUp, Sparkline } from "@/components/workspace/console";
import { useOptionalTx } from "@/components/workspace/state";

const METRIC_TONE: Record<"amber" | "teal" | "rose" | "ink", { pill: string; color: string; spark: number[]; Icon: typeof BarChart3 }> = {
  ink: { pill: "blue", color: "#2563EB", spark: [4, 6, 5, 8, 9, 11], Icon: BarChart3 },
  teal: { pill: "green", color: "#16A34A", spark: [5, 6, 7, 8, 9, 10], Icon: ShieldCheck },
  amber: { pill: "amber", color: "#F59E0B", spark: [3, 5, 4, 6, 5, 7], Icon: TrendingUp },
  rose: { pill: "red", color: "#EF4444", spark: [6, 5, 4, 5, 3, 4], Icon: AlertTriangle },
};

export function Metrics({ items }: { items: { label: string; value: string; note?: string; tone: "amber" | "teal" | "rose" | "ink" }[] }) {
  const tx = useOptionalTx();
  return (
    <div className="stat-tiles is-accent-bar">
      {items.map((item, index) => {
        const meta = METRIC_TONE[item.tone];
        const Icon = meta.Icon;
        return (
          <motion.article
            key={item.label}
            className={`stat-tile tone-${meta.pill} is-accent-bar`}
            initial={{ opacity: 0, y: 14, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.34, delay: index * 0.055, ease: [0.22, 1, 0.36, 1] }}
            whileHover={{ y: -3, transition: { duration: 0.18 } }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className={`accent-pill tone-${meta.pill}`} aria-hidden />
              <span className="stat-mini-ico" aria-hidden><Icon size={14} /></span>
            </div>
            <div className="mt-3 flex items-end justify-between gap-2">
              <div className="min-w-0">
                <strong className="accent-value"><CountUp value={item.value} /></strong>
                <p className="accent-label">{tx(item.label)}</p>
                {item.note && <small className="accent-note">{tx(item.note)}</small>}
              </div>
              <Sparkline points={meta.spark} color={meta.color} width={76} height={28} />
            </div>
          </motion.article>
        );
      })}
    </div>
  );
}

export function Ring({
  value,
  label,
  parts,
}: {
  value: string;
  label: string;
  parts: { name: string; value: number; color: string }[];
}) {
  const radius = 46;
  const circumference = 2 * Math.PI * radius;
  const total = parts.reduce((sum, part) => sum + part.value, 0) || 1;
  let offset = 0;
  const slices = parts.map((part) => {
    const length = (part.value / total) * circumference;
    const slice = { ...part, length, offset };
    offset += length;
    return slice;
  });
  return (
    <article className="glass ring-card">
      <div>
        <p className="kicker">{label}</p>
        <ul className="mt-4 space-y-2 text-sm">
          {parts.map((part) => (
            <li key={part.name} className="flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-2"><i className="swatch" style={{ background: part.color }} />{part.name}</span>
              <span className="font-semibold">{part.value}</span>
            </li>
          ))}
        </ul>
      </div>
      <svg viewBox="0 0 140 140" className="ring-svg" role="img" aria-label={label}>
        <circle cx="70" cy="70" r={radius} fill="none" stroke="currentColor" strokeOpacity="0.12" strokeWidth="12" />
        {slices.map((slice) => (
          <circle
            key={slice.name}
            cx="70"
            cy="70"
            r={radius}
            fill="none"
            stroke={slice.color}
            strokeWidth="12"
            strokeLinecap="butt"
            strokeDasharray={`${slice.length} ${circumference - slice.length}`}
            strokeDashoffset={-slice.offset}
            transform="rotate(-90 70 70)"
            className="ring-arc"
          />
        ))}
        <text x="70" y="76" textAnchor="middle" fontSize="22" fill="currentColor">{value}</text>
      </svg>
    </article>
  );
}

export function Cascade({ pulses, empty }: { pulses: Pulse[]; empty?: ReactNode }) {
  if (!pulses.length) return <p className="text-sm text-[var(--muted)]">{empty ?? "Nothing in this tree."}</p>;
  return (
    <div className="cascade">
      {pulses.map((pulse, index) => (
        <article key={pulse.id} className="pulse" style={{ marginLeft: Math.min(pulse.depth, 4) * 14, animationDelay: `${index * 45}ms` }}>
          <div>
            <p className="text-[0.68rem] uppercase tracking-[0.14em] text-[var(--muted)]">{pulse.kind}</p>
            <p className="font-semibold">{pulse.name}</p>
            <p className="text-xs text-[var(--primary)]">{pulse.head}</p>
          </div>
          <p><strong>{pulse.people}</strong><span>people</span></p>
          <p><strong>{pulse.openLeave}</strong><span>leave</span></p>
          <p><strong>{pulse.score === null ? "—" : pulse.score.toFixed(2)}</strong><span>score</span></p>
          <p><strong>{pulse.chairs ? `${pulse.coverage}%` : "—"}</strong><span>{pulse.gaps ? `${pulse.gaps} gap` : "ready"}</span></p>
        </article>
      ))}
    </div>
  );
}

export function OrgMap({ pulses }: { pulses: Pulse[] }) {
  if (!pulses.length) return <p className="text-sm text-[var(--muted)]">No units in this view.</p>;
  return (
    <div className="org-map">
      {pulses.map((pulse, index) => {
        const tone = !pulse.chairs ? "quiet" : pulse.gaps ? "hot" : "calm";
        return (
          <article
            key={pulse.id}
            className={`org-node ${tone}${pulse.depth === 0 ? " root" : ""}`}
            style={{ "--depth": Math.min(pulse.depth, 6), animationDelay: `${index * 45}ms` } as CSSProperties}
          >
            <div className="org-node-top">
              <span className="org-who">
                <i>{pulse.head === "No lead" ? "–" : pulse.head.split(" ").map((part) => part[0]).slice(0, 2).join("")}</i>
                {pulse.kind}
              </span>
              <strong>{pulse.chairs ? `${pulse.coverage}%` : "—"}</strong>
            </div>
            <h3>{pulse.name}</h3>
            <p className="org-head">{pulse.head}</p>
            <p className="org-meta">{pulse.people} {pulse.people === 1 ? "person" : "people"} · {pulse.openLeave} leave · {formatScore(pulse.score)}</p>
            <div className="mini-track" aria-hidden="true"><i style={{ width: `${pulse.chairs ? pulse.coverage : 0}%` }} /></div>
          </article>
        );
      })}
    </div>
  );
}

export function Trend({ label, points }: { label: string; points: { name: string; value: number }[] }) {
  const gradientId = `trend-${useId().replace(/:/g, "")}`;
  const [hovered, setHovered] = useState<string | null>(null);
  const width = 640;
  const height = 168;
  const usable = points.length ? points : [{ name: "None", value: 0 }];
  const max = Math.max(1, ...usable.map((point) => point.value));
  const coords = usable.map((point, index) => {
    const x = usable.length === 1 ? width / 2 : 16 + (index / (usable.length - 1)) * (width - 32);
    const y = height - 22 - (point.value / max) * (height - 46);
    return { ...point, x, y };
  });
  const line = coords.map((point, index) => `${index === 0 ? "M" : "L"}${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(" ");
  const area = `${line} L${coords[coords.length - 1].x.toFixed(1)},${height - 10} L${coords[0].x.toFixed(1)},${height - 10} Z`;
  const active = hovered ? coords.find((p) => p.name === hovered) : undefined;
  return (
    <motion.article
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35 }}
      className="panel trend-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="kicker">{label}</p>
        {active ? (
          <span className="pill ok">{active.name}: {active.value}%</span>
        ) : (
          <span className="text-xs text-[var(--muted)]">Hover points to inspect</span>
        )}
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="trend-svg" role="img" aria-label={label}>
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.34" />
            <stop offset="100%" stopColor="var(--primary)" stopOpacity="0.01" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75].map((ratio) => {
          const gy = height - 22 - ratio * (height - 46);
          return <line key={ratio} x1="12" x2={width - 12} y1={gy} y2={gy} stroke="var(--line)" strokeDasharray="4 4" strokeWidth="1" />;
        })}
        <path d={area} fill={`url(#${gradientId})`} />
        <path d={line} fill="none" stroke="var(--primary)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" className="trend-line" />
        {coords.map((point) => {
          const isHot = hovered === point.name;
          return (
            <g
              key={point.name}
              style={{ cursor: "pointer" }}
              onMouseEnter={() => setHovered(point.name)}
              onMouseLeave={() => setHovered(null)}
            >
              {isHot && <circle cx={point.x} cy={point.y} r="11" fill="var(--primary)" opacity="0.16" />}
              <circle cx={point.x} cy={point.y} r={isHot ? "6" : "4.5"} fill="var(--surface)" stroke="var(--primary)" strokeWidth="2.5" />
            </g>
          );
        })}
      </svg>
      <div className="trend-labels">
        {usable.map((point) => (
          <span
            key={point.name}
            style={{ fontWeight: hovered === point.name ? 700 : undefined, color: hovered === point.name ? "var(--primary)" : undefined }}
          >
            {point.name}
          </span>
        ))}
      </div>
    </motion.article>
  );
}
