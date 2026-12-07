"use client";

import React from "react";
import { X, AlertCircle, CheckCircle2, Info, AlertTriangle } from "lucide-react";
import { STATUS_LABELS_TR } from "@/lib/security/rbac";

const TONE_CLASSES: Record<"green" | "blue" | "amber" | "red" | "slate", string> = {
  green: "bg-[#E6F7F0] text-[#007A4D] border-[#00A86B]/25",
  blue: "bg-[#EBF2FF] text-[#1749CC] border-[#1F5EFF]/25",
  amber: "bg-[#FEF3C7] text-[#B45309] border-[#D97706]/25",
  red: "bg-[#FEE2E2] text-[#B91C1C] border-[#DC2626]/25",
  slate: "bg-slate-100 text-slate-700 border-slate-300/70",
};

const DOT_CLASSES: Record<"green" | "blue" | "amber" | "red" | "slate", string> = {
  green: "bg-[#00A86B]",
  blue: "bg-[#1F5EFF]",
  amber: "bg-[#D97706]",
  red: "bg-[#DC2626]",
  slate: "bg-slate-500",
};

export function StatusBadge({
  status,
  label,
  tone,
  size = "sm",
}: {
  status?: string;
  label?: string;
  tone?: "green" | "blue" | "amber" | "red" | "slate";
  size?: "xs" | "sm";
}) {
  const mapped = status ? STATUS_LABELS_TR[status] : undefined;
  const finalLabel = label ?? mapped?.label ?? status ?? "—";
  const finalTone = tone ?? mapped?.tone ?? "slate";
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-semibold whitespace-nowrap ${
        TONE_CLASSES[finalTone]
      } ${size === "xs" ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-0.5 text-xs"}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${DOT_CLASSES[finalTone]}`} />
      {finalLabel}
    </span>
  );
}

export function PageHeader({
  title,
  subtitle,
  badge,
  actions,
}: {
  title: string;
  subtitle?: string;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-[22px] font-bold tracking-tight text-[#0B1F3A]">{title}</h1>
          {badge}
        </div>
        {subtitle && <p className="mt-1 text-sm text-[#526071] max-w-3xl">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}

export function KpiCard({
  label,
  value,
  subtext,
  icon,
  tone = "slate",
  href,
}: {
  label: string;
  value: React.ReactNode;
  subtext?: string;
  icon?: React.ReactNode;
  tone?: "navy" | "blue" | "green" | "amber" | "red" | "slate";
  href?: string;
}) {
  const iconTone = {
    navy: "bg-[#0B1F3A]/8 text-[#0B1F3A]",
    blue: "bg-[#1F5EFF]/10 text-[#1F5EFF]",
    green: "bg-[#00A86B]/12 text-[#00A86B]",
    amber: "bg-amber-50 text-amber-600",
    red: "bg-red-50 text-red-600",
    slate: "bg-slate-100 text-slate-600",
  }[tone];

  const inner = (
    <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(11,31,58,0.03)] transition-all hover:border-[#1F5EFF]/35 hover:shadow-[0_4px_12px_rgba(11,31,58,0.05)] h-full flex flex-col justify-between">
      <div className="flex items-start justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#526071] leading-snug">
          {label}
        </span>
        {icon && (
          <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${iconTone}`}>
            {icon}
          </div>
        )}
      </div>
      <div className="mt-2.5">
        <div className="text-[24px] font-bold tracking-tight text-[#0B1F3A] tabular-nums leading-none">
          {value}
        </div>
        {subtext && <p className="mt-1.5 text-xs text-[#526071] truncate">{subtext}</p>}
      </div>
    </div>
  );

  if (href) {
    return (
      <a href={href} className="block h-full">
        {inner}
      </a>
    );
  }
  return inner;
}

export function Card({
  title,
  subtitle,
  headerRight,
  children,
  className = "",
  noPad = false,
}: {
  title?: string;
  subtitle?: string;
  headerRight?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  noPad?: boolean;
}) {
  return (
    <section
      className={`rounded-xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(11,31,58,0.03)] overflow-hidden ${className}`}
    >
      {(title || headerRight) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
          <div className="min-w-0">
            {title && <h2 className="text-[15px] font-semibold text-[#0B1F3A]">{title}</h2>}
            {subtitle && <p className="text-xs text-[#526071] mt-0.5">{subtitle}</p>}
          </div>
          {headerRight && <div className="flex items-center gap-2 shrink-0">{headerRight}</div>}
        </div>
      )}
      <div className={noPad ? "" : "p-5"}>{children}</div>
    </section>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  wide = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1F3A]/55 p-4 backdrop-blur-[2px]">
      <div
        className={`relative w-full ${
          wide ? "max-w-3xl" : "max-w-xl"
        } max-h-[90vh] flex flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-4">
          <div>
            <h3 className="text-base font-bold text-[#0B1F3A]">{title}</h3>
            {subtitle && <p className="text-xs text-[#526071] mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Kapat"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="overflow-y-auto exm-scroll px-6 py-5">{children}</div>
      </div>
    </div>
  );
}

export function ToastBanner({
  toast,
  onClear,
}: {
  toast: { type: "success" | "error" | "info" | "warning"; text: string } | null;
  onClear: () => void;
}) {
  if (!toast) return null;
  const styles = {
    success: "border-[#00A86B]/30 bg-[#E6F7F0] text-[#006640]",
    error: "border-red-300 bg-red-50 text-red-800",
    info: "border-[#1F5EFF]/30 bg-[#EBF2FF] text-[#1749CC]",
    warning: "border-amber-300 bg-amber-50 text-amber-800",
  }[toast.type];
  const Icon = {
    success: CheckCircle2,
    error: AlertCircle,
    info: Info,
    warning: AlertTriangle,
  }[toast.type];

  return (
    <div
      className={`mb-4 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm font-medium ${styles}`}
    >
      <div className="flex items-center gap-2.5">
        <Icon className="h-4 w-4 shrink-0" />
        <span>{toast.text}</span>
      </div>
      <button type="button" onClick={onClear} className="opacity-70 hover:opacity-100">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

export function LoadingPanel({ text = "Veriler yükleniyor..." }: { text?: string }) {
  return (
    <div className="flex min-h-[260px] flex-col items-center justify-center rounded-xl border border-slate-200 bg-white p-10 text-center">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-[#1F5EFF]" />
      <p className="mt-3 text-sm font-medium text-[#526071]">{text}</p>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-6 py-10 text-center">
      <p className="text-sm font-semibold text-[#0B1F3A]">{title}</p>
      {description && <p className="mt-1 text-xs text-[#526071] max-w-md mx-auto">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

// Lightweight safe renderer for **bold**, _italic_, and `code` lines in Turkish AI replies
export function MarkdownLite({ text }: { text: string }) {
  const lines = text.split("\n");
  return (
    <div className="space-y-1.5 text-[13px] leading-relaxed">
      {lines.map((line, i) => {
        if (!line.trim()) return <div key={i} className="h-1" />;
        if (line.trim() === "---") return <hr key={i} className="border-slate-200 my-2" />;
        const segments = line.split(/(\*\*[^*]+\*\*|`[^`]+`|_[^_]+_)/g);
        return (
          <p key={i} className="break-words">
            {segments.map((seg, j) => {
              if (seg.startsWith("**") && seg.endsWith("**")) {
                return (
                  <strong key={j} className="font-semibold text-[#0B1F3A]">
                    {seg.slice(2, -2)}
                  </strong>
                );
              }
              if (seg.startsWith("`") && seg.endsWith("`")) {
                return (
                  <code
                    key={j}
                    className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-[#0B1F3A]"
                  >
                    {seg.slice(1, -1)}
                  </code>
                );
              }
              if (seg.startsWith("_") && seg.endsWith("_")) {
                return (
                  <em key={j} className="text-xs text-[#526071]">
                    {seg.slice(1, -1)}
                  </em>
                );
              }
              return <React.Fragment key={j}>{seg}</React.Fragment>;
            })}
          </p>
        );
      })}
    </div>
  );
}

export const INPUT_CLS =
  "w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-[#172033] placeholder:text-slate-400 focus:border-[#1F5EFF] focus:outline-none focus:ring-2 focus:ring-[#1F5EFF]/15 transition";
export const LABEL_CLS = "mb-1 block text-xs font-semibold text-[#172033]";
export const BTN_PRIMARY =
  "inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#1F5EFF] px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#1749CC] disabled:opacity-50 transition cursor-pointer";
export const BTN_SECONDARY =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#172033] hover:bg-slate-50 disabled:opacity-50 transition cursor-pointer";
export const BTN_NAVY =
  "inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0B1F3A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#132C4F] disabled:opacity-50 transition cursor-pointer";
