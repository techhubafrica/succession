"use client";

import { AlertTriangle, ShieldCheck, Star, Users, X, type LucideIcon } from "lucide-react";
import { motion } from "framer-motion";
import { useEffect, useId, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useOptionalTx } from "@/components/workspace/state";

const PORTRAITS: Record<string, string> = {
  "selorm adepa": "/portraits/selorm.jpg",
  "akosua mensah": "/portraits/akosua.jpg",
  "kwame boateng": "/portraits/kwame.jpg",
  "efua sarpong": "/portraits/efua.jpg",
  "nana adjei": "/portraits/nana.jpg",
  "ama darko": "/portraits/ama.jpg",
  "abena owusu": "/portraits/abena.jpg",
  "kofi asante": "/portraits/kofi.jpg",
  "yaw mensah": "/portraits/yaw.jpg",
};

export const ORG_MARK = "/brand/meridian-mark.jpg";
export const ORG_COVER = "/brand/meridian-hq.jpg";

export function portraitFor(name: string) {
  return PORTRAITS[name.trim().toLowerCase()];
}

const COLORS = ["#2563EB", "#0EA5E9", "#16A34A", "#D97706", "#7C3AED", "#DB2777"];
const SKIN = ["#F3D3BF", "#E7B48A", "#C98960", "#8D5A3C", "#5C3A2E"];
const HAIR = ["#1C1917", "#3F2E22", "#6B4423", "#A68456", "#2A2A2A"];
const SHIRT = ["#1D4ED8", "#0F766E", "#6D28D9", "#B45309", "#BE123C", "#0369A1"];
const TONE_ICON: Record<string, LucideIcon> = { blue: Users, green: ShieldCheck, amber: Star, red: AlertTriangle };

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "•";
}

export function faceColor(name: string) {
  let n = 0;
  for (const ch of name) n = (n + ch.charCodeAt(0)) % COLORS.length;
  return COLORS[n];
}

export function ago(iso: string) {
  const then = new Date(iso.includes("T") ? iso : `${iso.slice(0, 10)}T09:00:00`).getTime();
  if (Number.isNaN(then)) return iso.slice(0, 10);
  const mins = Math.round((Date.now() - then) / 60000);
  if (mins < 0) {
    const ahead = Math.round(-mins / 1440);
    if (ahead < 1) return "Later today";
    if (ahead < 21) return `In ${ahead}d`;
    return iso.slice(0, 10);
  }
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 36) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 21) return `${days}d ago`;
  return iso.slice(0, 10);
}

function seed(name: string) {
  let n = 2166136261;
  for (const ch of name || "A") n = Math.imul(n ^ ch.charCodeAt(0), 16777619);
  return n >>> 0;
}

export function Face({ name, src, size = 36, mark = "person" }: { name: string; src?: string; size?: number; mark?: "person" | "place" }) {
  const photo = src || (mark === "person" ? portraitFor(name) : undefined);
  if (photo) return <img src={photo} alt="" className="face" style={{ width: size, height: size }} />;
  if (mark === "place") {
    return (
      <span className="face place" style={{ width: size, height: size, background: faceColor(name), fontSize: Math.max(10, size * 0.32) }}>
        {initials(name)}
      </span>
    );
  }
  const n = seed(name);
  const skin = SKIN[n % SKIN.length];
  const hair = HAIR[(n >> 3) % HAIR.length];
  const shirt = SHIRT[(n >> 6) % SHIRT.length];
  const style = (n >> 9) % 4;
  const glasses = (n >> 12) % 5 === 0;
  const beard = (n >> 14) % 4 === 0;
  return (
    <svg className="face" viewBox="0 0 64 64" width={size} height={size} role="img" aria-label={name}>
      <circle cx="32" cy="32" r="32" fill="#E8EEF6" />
      <path d="M4 66c7-18 16-26 28-26s21 8 28 26" fill={shirt} />
      <path d="M24 42c2 8 5 12 8 12s6-4 8-12" fill={skin} />
      <circle cx="32" cy="27" r="14.5" fill={skin} />
      {style === 0 && <path d="M17 26c1-14 9-19 15-19s14 5 15 19c-3-6-8-8-15-8s-12 2-15 8Z" fill={hair} />}
      {style === 1 && <path d="M16 30c2-18 10-23 16-23 8 0 15 6 17 16-6-4-10-2-14 4-4-8-12-9-19 3Z" fill={hair} />}
      {style === 2 && <path d="M17 24c2-14 10-18 15-18s14 5 16 18c0 9-2 16-5 18-2-7-6-9-11-9s-9 2-11 9c-3-2-4-9-4-18Z" fill={hair} />}
      {style === 3 && <path d="M18 28c0-15 7-20 14-20s14 5 14 18c-4-3-8-4-14-4s-10 1-14 6Z" fill={hair} />}
      <path d="M25 25.2h4.2M35 25.2h4.2" stroke={hair} strokeWidth="1.1" strokeLinecap="round" />
      <ellipse cx="26.6" cy="28.4" rx="1.35" ry="1.55" fill="#241C18" />
      <ellipse cx="37.4" cy="28.4" rx="1.35" ry="1.55" fill="#241C18" />
      <circle cx="26.15" cy="27.9" r="0.4" fill="#fff" />
      <circle cx="36.95" cy="27.9" r="0.4" fill="#fff" />
      <path d="M31.2 30.4c.5 1.3 1.6 1.3 2.1 0" fill="none" stroke="#A56B55" strokeWidth="0.9" strokeLinecap="round" />
      <path d="M27.6 34.6c1.6 1.7 7.2 1.7 8.8 0" fill="none" stroke="#8C5342" strokeWidth="1.2" strokeLinecap="round" />
      {beard && <path d="M22 34c1.5 9 5.5 13 10 13s8.5-4 10-13c-3 3-6 4-10 4s-7-1-10-4Z" fill={hair} opacity="0.9" />}
      {glasses && <path d="M21 27.2h9.2v4.2a4.2 4.2 0 0 1-8.4 0v-.6M33.8 27.2H43v3.6a4.2 4.2 0 0 1-8.4 0v-.6M30.2 29h3.6" fill="none" stroke="#1E293B" strokeWidth="1.15" />}
    </svg>
  );
}

export function Modal({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const tx = useOptionalTx();
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return createPortal(
    <div className={wide ? "sheet-scrim is-center" : "sheet-scrim"} onClick={onClose}>
      <div className={wide ? "modal-card is-wide" : "modal-card"} role="dialog" aria-modal="true" aria-label={tx(title)} onClick={(event) => event.stopPropagation()}>
        <header>
          <h2>{tx(title)}</h2>
          <button type="button" className="icon-btn grid" aria-label={tx("Close")} onClick={onClose}><X size={16} /></button>
        </header>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function PageHead({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  const tx = useOptionalTx();
  return (
    <motion.header
      className="page-head"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: "easeOut" }}
    >
      <div className="min-w-0">
        <h1>{tx(title)}</h1>
        {subtitle && <p>{tx(subtitle)}</p>}
      </div>
      {actions && <div className="page-head-actions">{actions}</div>}
    </motion.header>
  );
}

export function StatTiles({ items }: { items: { label: string; value: string; note?: string; tone?: "blue" | "green" | "amber" | "red" }[] }) {
  const tx = useOptionalTx();
  return (
    <div className="stat-tiles">
      {items.map((item, index) => {
        const Icon = TONE_ICON[item.tone ?? "blue"] ?? Users;
        return (
          <motion.article
            key={item.label}
            initial={{ opacity: 0, y: 14, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.32, delay: index * 0.055, ease: "easeOut" }}
            whileHover={{ y: -3, transition: { duration: 0.18 } }}
            className={`stat-tile tone-${item.tone ?? "blue"}`}
          >
            <span className="stat-ico" aria-hidden><Icon size={16} /></span>
            <p>{tx(item.label)}</p>
            <strong>{item.value}</strong>
            {item.note && <small>{tx(item.note)}</small>}
          </motion.article>
        );
      })}
    </div>
  );
}

export function Panel({ title, extra, children, className = "" }: { title?: string; extra?: ReactNode; children: ReactNode; className?: string }) {
  const tx = useOptionalTx();
  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: "easeOut" }}
      className={`panel ${className}`}
    >
      {(title || extra) && (
        <header className="panel-head">
          {title && <h2>{tx(title)}</h2>}
          {extra}
        </header>
      )}
      {children}
    </motion.section>
  );
}

export function LineTabs({ tabs, value, onChange }: { tabs: { id: string; label: string }[]; value: string; onChange: (id: string) => void }) {
  const groupId = useId();
  const tx = useOptionalTx();
  return (
    <div className="line-tabs" role="tablist">
      {tabs.map((tab) => {
        const active = value === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            className={active ? "on has-pill" : "has-pill"}
            onClick={() => onChange(tab.id)}
          >
            {active && (
              <motion.span
                layoutId={`tab-pill-${groupId}`}
                className="line-tab-pill"
                transition={{ type: "spring", stiffness: 420, damping: 32 }}
              />
            )}
            {tx(tab.label)}
          </button>
        );
      })}
    </div>
  );
}

export function SparkRing({
  value,
  size = 44,
  color = "#2563EB",
  label,
}: {
  value: number;
  size?: number;
  color?: string;
  label?: string;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(value)));
  const r = (size - 8) / 2;
  const c = 2 * Math.PI * r;
  const offset = c - (clamped / 100) * c;
  return (
    <span className="inline-flex items-center gap-2" title={label ? `${label}: ${clamped}%` : `${clamped}%`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="color-mix(in oklab, var(--line) 90%, transparent)" strokeWidth="4.5" />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: offset }}
          transition={{ duration: 0.65, ease: "easeOut" }}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
        <text x={size / 2} y={size / 2 + 3.5} textAnchor="middle" fontSize={size * 0.25} fontWeight="700" fill="currentColor">
          {clamped}%
        </text>
      </svg>
    </span>
  );
}

export function ProgressBar({
  value,
  color,
  height = 7,
}: {
  value: number;
  color?: string;
  height?: number;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <span
      className="block w-full overflow-hidden rounded-full"
      style={{ height, background: "color-mix(in oklab, var(--line) 85%, transparent)" }}
    >
      <motion.span
        className="block h-full rounded-full"
        initial={{ width: "0%" }}
        animate={{ width: `${clamped}%` }}
        transition={{ duration: 0.6, ease: "easeOut" }}
        style={{ background: color ?? "linear-gradient(90deg, #2563EB, #38BDF8)" }}
      />
    </span>
  );
}

export function Donut({ center, caption, parts }: { center: string; caption?: string; parts: { name: string; value: number; color: string }[] }) {
  const tx = useOptionalTx();
  const [hovered, setHovered] = useState<string | null>(null);
  const total = parts.reduce((sum, part) => sum + part.value, 0) || 1;
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  const active = hovered ? parts.find((p) => p.name === hovered) : undefined;
  const displayCenter = active ? `${Math.round((active.value / total) * 100)}%` : center;
  const displayCaption = active ? `${tx(active.name)} (${active.value})` : caption ? tx(caption) : undefined;
  return (
    <div className="donut">
      <svg viewBox="0 0 150 150" role="img" aria-label={caption ?? center}>
        <circle cx="75" cy="75" r={radius} fill="none" stroke="color-mix(in oklab, var(--line) 85%, transparent)" strokeWidth="16" />
        {parts.map((part, index) => {
          const length = (part.value / total) * circumference;
          const currentOffset = offset;
          offset += length;
          const isHot = hovered === part.name;
          const dimmed = hovered !== null && !isHot;
          return (
            <motion.circle
              key={part.name}
              cx="75"
              cy="75"
              r={radius}
              fill="none"
              stroke={part.color}
              strokeWidth={isHot ? 19 : 16}
              strokeDasharray={`${length} ${circumference - length}`}
              initial={{ strokeDashoffset: circumference, opacity: 0.4 }}
              animate={{ strokeDashoffset: -currentOffset, opacity: dimmed ? 0.35 : 1 }}
              transition={{ duration: 0.65, delay: index * 0.08, ease: "easeOut" }}
              transform="rotate(-90 75 75)"
              style={{ cursor: "pointer", transition: "stroke-width 0.18s ease" }}
              onMouseEnter={() => setHovered(part.name)}
              onMouseLeave={() => setHovered(null)}
            />
          );
        })}
        <text x="75" y="72" textAnchor="middle" fontSize="22" fontWeight="700" fill="currentColor">{displayCenter}</text>
        {displayCaption && <text x="75" y="90" textAnchor="middle" fontSize="10" fill="var(--muted, #64748B)">{displayCaption}</text>}
      </svg>
      <ul>
        {parts.map((part) => {
          const isHot = hovered === part.name;
          return (
            <li
              key={part.name}
              onMouseEnter={() => setHovered(part.name)}
              onMouseLeave={() => setHovered(null)}
              style={{
                cursor: "pointer",
                opacity: hovered && !isHot ? 0.5 : 1,
                transform: isHot ? "translateX(3px)" : undefined,
                transition: "opacity 0.18s ease, transform 0.18s ease",
              }}
            >
              <i style={{ background: part.color }} />
              <span>{tx(part.name)}</span>
              <b>{Math.round((part.value / total) * 100)}%</b>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function Bars({ rows }: { rows: { label: string; value: number; color?: string }[] }) {
  const [hovered, setHovered] = useState<string | null>(null);
  const max = Math.max(1, ...rows.map((row) => row.value));
  return (
    <div className="vbars" aria-hidden={rows.length === 0}>
      {rows.map((row, index) => {
        const pct = Math.max(6, (row.value / max) * 100);
        const isHot = hovered === row.label;
        return (
          <div
            key={row.label}
            className="vbar"
            onMouseEnter={() => setHovered(row.label)}
            onMouseLeave={() => setHovered(null)}
            style={{ cursor: "pointer" }}
          >
            <span className="vbar-value" style={{ fontWeight: isHot ? 700 : undefined }}>{row.value}</span>
            <span className="vbar-track">
              <motion.span
                initial={{ height: "0%" }}
                animate={{ height: `${pct}%`, opacity: hovered && !isHot ? 0.55 : 1 }}
                transition={{ duration: 0.55, delay: index * 0.06, ease: "easeOut" }}
                style={{ background: row.color ?? "#3B82F6", filter: isHot ? "brightness(1.1)" : undefined }}
              />
            </span>
            <span className="vbar-label">{row.label}</span>
          </div>
        );
      })}
    </div>
  );
}

export function HBars({ rows }: { rows: { label: string; value: number }[] }) {
  return (
    <ul className="hbars">
      {rows.map((row, index) => (
        <li key={row.label}>
          <span>{row.label}</span>
          <span className="hbar">
            <motion.i
              initial={{ width: "0%" }}
              animate={{ width: `${Math.max(0, Math.min(100, row.value))}%` }}
              transition={{ duration: 0.55, delay: index * 0.05, ease: "easeOut" }}
            />
          </span>
          <b>{row.value}%</b>
        </li>
      ))}
    </ul>
  );
}

export function HqArt({ label = "Headquarters" }: { label?: string }) {
  const id = useId().replace(/:/g, "");
  const windows = [];
  for (let col = 0; col < 7; col += 1) {
    for (let row = 0; row < 9; row += 1) {
      const lit = (col * 3 + row) % 5 === 0;
      windows.push(<rect key={`${col}-${row}`} x={214 + col * 18} y={58 + row * 16} width="10" height="8" rx="1" fill={lit ? "#FDE68A" : "#F8FBFF"} opacity={lit ? 0.95 : 0.55} />);
    }
  }
  return (
    <svg className="hq-art" viewBox="0 0 640 280" role="img" aria-label={label}>
      <defs>
        <linearGradient id={`${id}-sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#7EB6FF" />
          <stop offset="55%" stopColor="#D7E9FF" />
          <stop offset="100%" stopColor="#F4F8FF" />
        </linearGradient>
        <linearGradient id={`${id}-glass`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#9EC4FF" />
          <stop offset="45%" stopColor="#3B6FE0" />
          <stop offset="100%" stopColor="#16356B" />
        </linearGradient>
        <linearGradient id={`${id}-wing`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#D5E4F7" />
          <stop offset="100%" stopColor="#8AA4C4" />
        </linearGradient>
      </defs>
      <rect width="640" height="280" fill={`url(#${id}-sky)`} />
      <ellipse cx="120" cy="48" rx="54" ry="16" fill="#fff" opacity="0.55" />
      <ellipse cx="500" cy="36" rx="70" ry="18" fill="#fff" opacity="0.4" />
      <path d="M0 196c80-28 140-18 220-36 90-20 150 8 230-8 70-14 130-6 190 10v118H0Z" fill="#C9D8C2" />
      <rect x="40" y="168" width="70" height="52" fill={`url(#${id}-wing)`} />
      <rect x="520" y="150" width="78" height="70" fill={`url(#${id}-wing)`} />
      <rect x="196" y="46" width="150" height="174" rx="2" fill={`url(#${id}-glass)`} />
      <rect x="346" y="86" width="92" height="134" fill="#6E97D6" />
      {windows}
      <rect x="0" y="214" width="640" height="66" fill="#B7C99A" />
      <path d="M0 228h640" stroke="#8FA872" strokeWidth="10" />
      <ellipse cx="96" cy="214" rx="28" ry="34" fill="#3E7A45" />
      <ellipse cx="150" cy="220" rx="18" ry="24" fill="#2F6A3C" />
      <ellipse cx="560" cy="208" rx="26" ry="32" fill="#3E7A45" />
      <rect x="250" y="206" width="86" height="8" rx="2" fill="#E2E8F0" opacity="0.7" />
    </svg>
  );
}
