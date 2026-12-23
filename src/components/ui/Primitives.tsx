import React, { useEffect } from "react";
import { X, Info, ShieldAlert } from "lucide-react";

export function SectionHeading({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between mb-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-50 font-display">{title}</h1>
        {description && <p className="mt-1 text-sm text-slate-400 max-w-2xl">{description}</p>}
      </div>
      {action && <div className="flex items-center gap-2 shrink-0">{action}</div>}
    </div>
  );
}

export function MetricTile({
  label,
  value,
  meta,
  accent,
}: {
  label: string;
  value: string;
  meta?: string;
  accent?: "blue" | "cyan" | "emerald" | "amber" | "rose";
}) {
  const accentText =
    accent === "cyan"
      ? "text-cyan-400"
      : accent === "emerald"
      ? "text-emerald-400"
      : accent === "amber"
      ? "text-amber-400"
      : accent === "rose"
      ? "text-rose-400"
      : accent === "blue"
      ? "text-blue-400"
      : "text-slate-100";

  return (
    <div className="rounded-2xl bg-[#13161E] border border-white/[0.065] p-5 flex flex-col justify-between min-h-[112px]">
      <span className="text-xs font-medium text-slate-400">{label}</span>
      <div className={`mt-3 text-2xl font-semibold tracking-tight tabular-nums font-mono ${accentText}`}>
        {value}
      </div>
      {meta && <span className="mt-1.5 text-xs text-slate-400">{meta}</span>}
    </div>
  );
}

export function StatusText({
  status,
}: {
  status: string;
}) {
  const s = status.toLowerCase();
  const color =
    s === "active" || s === "paid" || s === "won" || s === "accepted" || s === "approved" || s === "completed" || s === "succeeded" || s === "configured"
      ? "text-emerald-400"
      : s === "overdue" || s === "lost" || s === "declined" || s === "rejected" || s === "at risk" || s === "high" || s === "discarded"
      ? "text-rose-400"
      : s === "pending" || s === "pending approval" || s === "waiting approval" || s === "onboarding" || s === "medium" || s === "in progress" || s === "sent"
      ? "text-amber-400"
      : s === "not_connected" || s === "not connected" || s === "not_configured" || s === "not configured"
      ? "text-slate-400"
      : "text-blue-400";

  const label =
    s === "not_connected"
      ? "Not Connected"
      : s === "not_configured"
      ? "Not Configured"
      : s === "credentials_present"
      ? "Credentials Present"
      : status;

  return <span className={`text-xs font-medium whitespace-nowrap ${color}`}>{label}</span>;
}

export function DemoDataNote({ text }: { text?: string }) {
  return (
    <div className="flex items-start gap-2.5 text-xs text-slate-400 bg-[#13161E] border border-white/[0.06] rounded-xl px-4 py-2.5 mb-5">
      <Info className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" aria-hidden="true" />
      <span>
        {text ??
          "Demo data active — changes are saved locally in your browser. Meta Ads, Telegram, and n8n remain disconnected until backend credentials are configured."}
      </span>
    </div>
  );
}

export function ApprovalNotice({ text }: { text: string }) {
  return (
    <div className="flex items-start gap-2.5 text-xs text-amber-200/90 bg-amber-950/30 border border-amber-500/25 rounded-xl px-3.5 py-2.5">
      <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
      <span>{text}</span>
    </div>
  );
}

export function ModalShell({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidth = "max-w-lg",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full ${maxWidth} max-h-[90vh] overflow-y-auto rounded-2xl bg-[#13161E] border border-white/[0.1] shadow-2xl`}
      >
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-white/[0.065]">
          <div>
            <h2 className="text-base font-semibold text-white font-display">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-slate-400">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-6 py-5">{children}</div>
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-white/[0.1] bg-[#13161E] px-6 py-12 text-center">
      <h3 className="text-sm font-semibold text-slate-200">{title}</h3>
      <p className="mt-1.5 text-xs text-slate-400 max-w-md mx-auto">{description}</p>
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function InputField({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs font-medium text-slate-300">{label}</span>
      {children}
      {error && <span className="block text-xs text-rose-400">{error}</span>}
    </label>
  );
}

export const fieldClass =
  "w-full rounded-xl bg-[#0B0D12] border border-white/[0.08] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/40 transition-colors";

export const primaryBtnClass =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-500 px-4 py-2 text-sm font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400";

export const secondaryBtnClass =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-[#181C26] hover:bg-[#1E2330] border border-white/[0.08] px-4 py-2 text-sm font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400";

export const ghostBtnClass =
  "inline-flex items-center justify-center gap-1.5 rounded-lg hover:bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer";
