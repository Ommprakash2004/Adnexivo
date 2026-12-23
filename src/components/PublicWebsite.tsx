import React, { useRef, useState } from "react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Hexagon,
  Menu,
  X,
  Megaphone,
  Users,
  ShieldCheck,
  Workflow,
  DollarSign,
  Layers,
  CheckCircle2,
  Sparkles,
  LogIn,
  LogOut,
  Loader2,
  AlertCircle,
} from "lucide-react";
import { ASSETS } from "../data/demoData";
import { validateEnquiryForm } from "../utils/agencyMetrics";

export interface EnquirySubmissionResult {
  ok: boolean;
  message?: string;
  error?: string;
}

interface PublicWebsiteProps {
  onOpenAdmin: () => void;
  onOpenPortal: () => void;
  onSignIn?: () => void;
  onSignOut?: () => void;
  authUserEmail?: string | null;
  authRole?: "admin" | "client" | null;
  n8nWebhookConfigured?: boolean;
  onSubmitEnquiry: (enquiry: {
    name: string;
    company: string;
    email: string;
    phone: string;
    industry: string;
    budget: string;
    message: string;
    website_url?: string;
    form_started_at?: number;
  }) => Promise<EnquirySubmissionResult>;
}

const PREVIEW_ACTIVITY = [
  { month: "Jul", retainer: 21000, performance: 4200 },
  { month: "Aug", retainer: 24800, performance: 5100 },
  { month: "Sep", retainer: 26200, performance: 4900 },
  { month: "Oct", retainer: 27900, performance: 6400 },
  { month: "Nov", retainer: 29800, performance: 7300 },
  { month: "Dec", retainer: 32400, performance: 8200 },
];

const WORKFLOW_HIGHLIGHTS = [
  {
    title: "Human approval on ad budgets",
    meta: "Campaigns · Review Gate",
    tag: "High",
    tone: "bg-rose-500/15 text-rose-300",
  },
  {
    title: "Auto-route enquiries into CRM",
    meta: "Pipeline · Stage: New",
    tag: "Live",
    tone: "bg-emerald-500/15 text-emerald-300",
  },
  {
    title: "Isolate client portal views",
    meta: "Security · RLS Schema",
    tag: "Core",
    tone: "bg-indigo-500/15 text-indigo-300",
  },
  {
    title: "AI sales drafts held for review",
    meta: "Outreach · Gemini Proxy",
    tag: "Safe",
    tone: "bg-blue-500/15 text-blue-300",
  },
];

const SERVICES = [
  {
    num: "01",
    title: "Paid Acquisition & Creative Testing",
    description:
      "Structured Meta, Google, LinkedIn, and TikTok campaigns tied directly to qualified pipeline and cost-per-lead benchmarks. Every budget change passes human approval before going live.",
    outcome: "Average 26% CPL reduction across demo client benchmarks",
    icon: Megaphone,
    iconTone: "bg-blue-500/15 border-blue-400/20 text-blue-400",
    barColor: "bg-blue-500",
    barPct: "86%",
    wide: true,
  },
  {
    num: "02",
    title: "CRM & Lead Follow-Up Systems",
    description:
      "Unified lead pipelines from website forms, paid lead ads, and Telegram intake bots with structured stages from New through Won.",
    outcome: "Sub-2-hour first response discipline",
    icon: Users,
    iconTone: "bg-indigo-500/15 border-indigo-400/20 text-indigo-400",
    barColor: "bg-indigo-400",
    barPct: "92%",
    wide: false,
  },
  {
    num: "03",
    title: "Client Reporting Portals",
    description:
      "Dedicated client views scoped strictly to each client's own campaigns, monthly reports, invoices, and service requests.",
    outcome: "Supabase RLS-ready tenant isolation",
    icon: ShieldCheck,
    iconTone: "bg-violet-500/15 border-violet-400/20 text-violet-400",
    barColor: "bg-violet-400",
    barPct: "100%",
    wide: false,
  },
  {
    num: "04",
    title: "Human-in-the-Loop Automation",
    description:
      "n8n webhook workflows and AI-assisted outreach drafts built with review gates so nothing sends or spends without explicit sign-off.",
    outcome: "Zero unapproved outbound blasts",
    icon: Workflow,
    iconTone: "bg-emerald-500/15 border-emerald-400/20 text-emerald-400",
    barColor: "bg-cyan-400",
    barPct: "94%",
    wide: true,
  },
];

const PRICING_PLANS = [
  {
    id: "foundation",
    name: "Foundation",
    audience: "For local & early-stage teams",
    monthly: 3200,
    annual: 2700,
    limits: "Up to $15k/mo ad spend · 1 active channel · Bi-weekly reporting",
    deliverables: [
      "Campaign setup & weekly optimization",
      "CRM pipeline tracking & enquiry routing",
      "Dedicated Client Portal access",
      "Human-approved creative & budget reviews",
    ],
  },
  {
    id: "growth",
    name: "Growth Partner",
    audience: "For scaling multi-channel brands",
    monthly: 5800,
    annual: 4900,
    limits: "Up to $50k/mo ad spend · 3 active channels · Weekly calls",
    deliverables: [
      "Meta, Google & LinkedIn campaign management",
      "Landing page conversion audits & testing",
      "AI-drafted sales follow-ups with review queue",
      "Automated invoice, proposal & request workflows",
    ],
    featured: true,
  },
  {
    id: "operator",
    name: "Full-Stack Operator",
    audience: "For B2B & multi-location groups",
    monthly: 9500,
    annual: 8100,
    limits: "Unlimited ad spend tiers · All channels · Custom n8n pipelines",
    deliverables: [
      "Dedicated strategist & creative director",
      "Custom Telegram intake & webhook integrations",
      "Multi-location attribution & executive reports",
      "Priority SLA on creative refreshes & audits",
    ],
  },
];

const inputClass =
  "w-full rounded-xl bg-[#0B0D12] border border-white/[0.08] px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500 transition-colors";

const whiteBtnClass =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-white hover:bg-slate-100 text-[#0B0D12] px-4 py-2.5 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap";

const glassBtnClass =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.12] text-white px-4 py-2.5 text-sm font-medium transition-colors cursor-pointer backdrop-blur-sm whitespace-nowrap";

function MiniSparkline({ points, color }: { points: number[]; color: string }) {
  const w = 54;
  const h = 26;
  const max = Math.max(...points);
  const min = Math.min(...points);
  const span = max - min || 1;
  const coords = points
    .map((p, i) => {
      const x = (i / (points.length - 1)) * w;
      const y = h - 3 - ((p - min) / span) * (h - 6);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <svg
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      fill="none"
      aria-hidden="true"
      className="shrink-0 overflow-visible self-end"
    >
      <polyline
        points={coords}
        stroke={color}
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function PublicWebsite({
  onOpenAdmin,
  onOpenPortal,
  onSignIn,
  onSignOut,
  authUserEmail,
  authRole,
  n8nWebhookConfigured = false,
  onSubmitEnquiry,
}: PublicWebsiteProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [billing, setBilling] = useState<"monthly" | "annual">("monthly");
  const [form, setForm] = useState({
    name: "",
    company: "",
    email: "",
    phone: "",
    industry: "",
    budget: "$5,000 – $15,000 / mo",
    message: "",
  });
  const [errors, setErrors] = useState<
    Partial<Record<"name" | "company" | "email" | "industry" | "message", string>>
  >({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [honeypot, setHoneypot] = useState("");
  const formStartedAtRef = useRef<number>(Date.now());
  const submittingRef = useRef(false);

  const handleEnquirySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;

    setSubmitSuccess(null);
    setSubmitError(null);

    const result = validateEnquiryForm(form);
    if (!result.valid) {
      setErrors(result.errors);
      return;
    }

    setErrors({});
    submittingRef.current = true;
    setIsSubmitting(true);

    try {
      const outcome = await onSubmitEnquiry({
        name: form.name.trim(),
        company: form.company.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        industry: form.industry.trim(),
        budget: form.budget,
        message: form.message.trim(),
        website_url: honeypot,
        form_started_at: formStartedAtRef.current,
      });

      if (outcome.ok) {
        setSubmitSuccess(
          outcome.message ??
            "Enquiry submitted to the n8n lead webhook. Confirm the saved record in Supabase."
        );
        setForm({
          name: "",
          company: "",
          email: "",
          phone: "",
          industry: "",
          budget: "$5,000 – $15,000 / mo",
          message: "",
        });
        setHoneypot("");
        formStartedAtRef.current = Date.now();
      } else {
        setSubmitError(outcome.error ?? "Unable to submit enquiry. Please try again.");
      }
    } catch (err: unknown) {
      setSubmitError(
        err instanceof Error ? err.message : "Unexpected error while submitting enquiry."
      );
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0B0D12] text-slate-100">
      {/* Floating Rounded Top Bar matching reference */}
      <div className="sticky top-0 z-40 px-3 sm:px-5 pt-3">
        <header className="mx-auto max-w-6xl rounded-2xl bg-[#13161E]/90 backdrop-blur-md border border-white/[0.075] px-4 sm:px-6 h-16 flex items-center justify-between gap-6 shadow-xl shadow-black/25">
          <a
            href="#home"
            className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-white font-display whitespace-nowrap shrink-0"
          >
            <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-blue-500/25">
              <Hexagon className="w-4 h-4 text-white fill-white/20" />
            </span>
            AdNexivo
          </a>

          <nav
            className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300"
            aria-label="Primary"
          >
            <a
              href="#services"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Services
            </a>
            <a
              href="#pricing"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Pricing
            </a>
            <a
              href="#about"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              About
            </a>
            <a
              href="#contact"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Contact
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {authUserEmail ? (
              <>
                <span className="hidden lg:inline-flex items-center rounded-lg bg-blue-500/10 border border-blue-400/20 px-2.5 py-1.5 text-[11px] font-medium text-blue-200 max-w-[170px] truncate">
                  {authRole === "admin" ? "Admin" : "Client"} · {authUserEmail}
                </span>
                <button
                  type="button"
                  onClick={authRole === "admin" ? onOpenAdmin : onOpenPortal}
                  className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-white hover:bg-slate-100 text-[#0B0D12] px-4 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  {authRole === "admin" ? "Admin Dashboard" : "Client Portal"}
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                {onSignOut && (
                  <button
                    type="button"
                    onClick={onSignOut}
                    aria-label="Sign Out"
                    className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] px-3 py-2 text-xs font-medium text-slate-200 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign Out
                  </button>
                )}
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onSignIn ?? onOpenAdmin}
                  className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] px-3.5 py-2 text-xs font-medium text-slate-100 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <LogIn className="w-3.5 h-3.5 text-blue-400" />
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={onOpenAdmin}
                  className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-white hover:bg-slate-100 text-[#0B0D12] px-4 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  Open Workspace
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              aria-expanded={mobileMenuOpen}
              className="md:hidden p-2 rounded-xl text-slate-300 hover:bg-white/[0.06]"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </header>

        {mobileMenuOpen && (
          <div className="md:hidden mx-auto max-w-6xl mt-2 rounded-2xl border border-white/[0.08] bg-[#13161E] px-5 py-4 space-y-3 shadow-2xl">
            <div className="flex flex-col gap-2 text-sm text-slate-200">
              <a
                href="#services"
                onClick={() => setMobileMenuOpen(false)}
                className="py-1.5 hover:text-blue-400"
              >
                Services
              </a>
              <a
                href="#pricing"
                onClick={() => setMobileMenuOpen(false)}
                className="py-1.5 hover:text-blue-400"
              >
                Pricing
              </a>
              <a
                href="#about"
                onClick={() => setMobileMenuOpen(false)}
                className="py-1.5 hover:text-blue-400"
              >
                About
              </a>
              <a
                href="#contact"
                onClick={() => setMobileMenuOpen(false)}
                className="py-1.5 hover:text-blue-400"
              >
                Contact
              </a>
            </div>
            <div className="pt-3 flex flex-col gap-2 border-t border-white/[0.06]">
              {authUserEmail ? (
                <>
                  <p className="text-xs text-slate-400 truncate">
                    Signed in as <span className="text-slate-200">{authUserEmail}</span> ({authRole})
                  </p>
                  <button
                    type="button"
                    onClick={authRole === "admin" ? onOpenAdmin : onOpenPortal}
                    className={whiteBtnClass}
                  >
                    {authRole === "admin" ? "Admin Dashboard" : "Client Portal"}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  {onSignOut && (
                    <button type="button" onClick={onSignOut} className={glassBtnClass}>
                      <LogOut className="w-4 h-4" />
                      Sign Out
                    </button>
                  )}
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={onSignIn ?? onOpenAdmin}
                    className={whiteBtnClass}
                  >
                    <LogIn className="w-4 h-4" />
                    Sign In
                  </button>
                  <button type="button" onClick={onOpenPortal} className={glassBtnClass}>
                    Client Portal
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      <main className="px-3 sm:px-5 pt-4 pb-16">
        {/* Hero Banner + KPI Sparkline Cards + Live Activity Preview */}
        <section id="home" className="mx-auto max-w-6xl space-y-4">
          {/* Glowing Glass Prism Hero Banner matching reference */}
          <div className="relative rounded-2xl overflow-hidden border border-white/[0.08] bg-gradient-to-r from-[#13192A] via-[#1B2242] to-[#1E1C3C] px-6 sm:px-10 py-12 sm:py-16 lg:py-20">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-0 w-full lg:w-[62%]"
            >
              <img
                src={ASSETS.analyticsSculpture}
                alt=""
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover object-center opacity-45 lg:opacity-80 mix-blend-screen"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-[#13192A] via-[#161E36]/75 to-[#1E1C3C]/35 lg:from-[#13192A] lg:via-[#161D36]/45 lg:to-transparent" />
            </div>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 left-1/3 w-96 h-96 rounded-full bg-indigo-500/20 blur-3xl"
            />

            <div className="relative z-10 flex flex-col lg:flex-row lg:items-end justify-between gap-10">
              <div className="max-w-xl">
                <p className="text-xs font-medium text-blue-200/85 mb-3">
                  AdNexivo OS · Agency Operations Platform
                </p>
                <h1 className="text-[clamp(2rem,4vw,3.15rem)] leading-[1.1] font-bold tracking-tight text-white font-display">
                  Run every client, campaign, and approval from one workspace.
                </h1>
                <p className="mt-4 text-sm sm:text-base leading-relaxed text-slate-200/90 max-w-lg">
                  Disciplined paid acquisition paired with a unified operating system for CRM, isolated client portals, invoicing, and human-approved automation.
                </p>
                <div className="mt-7 flex flex-wrap items-center gap-3">
                  <button type="button" onClick={onOpenAdmin} className={whiteBtnClass}>
                    Launch Agency OS
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button type="button" onClick={onOpenPortal} className={glassBtnClass}>
                    Client Portal
                  </button>
                </div>
                <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-blue-100/70">
                  <span className="whitespace-nowrap">Demo data included</span>
                  <span aria-hidden="true" className="text-white/30">
                    ·
                  </span>
                  <span className="whitespace-nowrap">Human approval gates</span>
                  <span aria-hidden="true" className="text-white/30">
                    ·
                  </span>
                  <span className="whitespace-nowrap">Supabase RLS schema</span>
                </div>
              </div>

              <div className="hidden lg:flex flex-col items-end gap-3 shrink-0 max-w-[230px]">
                <blockquote className="text-sm text-slate-200/90 italic text-right leading-relaxed">
                  &ldquo;Progress turns ideas into reality.&rdquo;
                </blockquote>
                <span className="h-px w-10 bg-white/40" aria-hidden="true" />
                <p className="text-[11px] text-blue-200/70 text-right">
                  Sample Workspace · Ready to explore
                </p>
              </div>
            </div>
          </div>

          {/* 4-Column KPI Row with Sparklines matching reference */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="rounded-2xl bg-[#13161E] border border-white/[0.065] p-4 flex flex-col justify-between gap-2">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-blue-500/15 border border-blue-400/20 flex items-center justify-center shrink-0">
                  <DollarSign className="w-4 h-4 text-blue-400" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-slate-400 whitespace-nowrap">Ad Spend Tracked</p>
                  <p className="text-xl xl:text-[22px] font-bold font-mono tabular-nums text-white mt-0.5 leading-tight">
                    $74k/mo
                  </p>
                </div>
              </div>
              <div className="flex items-end justify-between gap-2 pl-12">
                <p className="text-[11px] text-emerald-400 flex items-center gap-0.5 whitespace-nowrap">
                  <ArrowUpRight className="w-3 h-3 shrink-0" />
                  Demo portfolio
                </p>
                <MiniSparkline points={[42, 48, 46, 58, 66, 74]} color="#4B8BFF" />
              </div>
            </div>

            <div className="rounded-2xl bg-[#13161E] border border-white/[0.065] p-4 flex flex-col justify-between gap-2">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-indigo-500/15 border border-indigo-400/20 flex items-center justify-center shrink-0">
                  <Users className="w-4 h-4 text-indigo-400" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-slate-400 whitespace-nowrap">Qualified Leads</p>
                  <p className="text-xl xl:text-[22px] font-bold font-mono tabular-nums text-white mt-0.5 leading-tight">
                    963
                  </p>
                </div>
              </div>
              <div className="flex items-end justify-between gap-2 pl-12">
                <p className="text-[11px] text-emerald-400 flex items-center gap-0.5 whitespace-nowrap">
                  <ArrowUpRight className="w-3 h-3 shrink-0" />
                  4 ad platforms
                </p>
                <MiniSparkline points={[520, 610, 590, 740, 860, 963]} color="#8B7CFF" />
              </div>
            </div>

            <div className="rounded-2xl bg-[#13161E] border border-white/[0.065] p-4 flex flex-col justify-between gap-2">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-violet-500/15 border border-violet-400/20 flex items-center justify-center shrink-0">
                  <Layers className="w-4 h-4 text-violet-400" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-slate-400 whitespace-nowrap">Core Modules</p>
                  <p className="text-xl xl:text-[22px] font-bold font-mono tabular-nums text-white mt-0.5 leading-tight">
                    12
                  </p>
                </div>
              </div>
              <div className="flex items-end justify-between gap-2 pl-12">
                <p className="text-[11px] text-emerald-400 flex items-center gap-0.5 whitespace-nowrap">
                  <ArrowUpRight className="w-3 h-3 shrink-0" />
                  CRM, Billing &amp; AI
                </p>
                <MiniSparkline points={[4, 6, 7, 9, 10, 12]} color="#A78BFA" />
              </div>
            </div>

            <div className="rounded-2xl bg-[#13161E] border border-white/[0.065] p-4 flex flex-col justify-between gap-2">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-400/20 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-slate-400 whitespace-nowrap">Approval Gated</p>
                  <p className="text-xl xl:text-[22px] font-bold font-mono tabular-nums text-white mt-0.5 leading-tight">
                    100%
                  </p>
                </div>
              </div>
              <div className="flex items-end justify-between gap-2 pl-12">
                <p className="text-[11px] text-emerald-400 flex items-center gap-0.5 whitespace-nowrap">
                  <ArrowUpRight className="w-3 h-3 shrink-0" />
                  Zero blind sends
                </p>
                <MiniSparkline points={[80, 88, 92, 95, 98, 100]} color="#22D3EE" />
              </div>
            </div>
          </div>

          {/* Live Platform Preview Split matching reference middle row */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            <div className="lg:col-span-8 rounded-2xl bg-[#13161E] border border-white/[0.065] p-5 flex flex-col">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                <div>
                  <h2 className="text-base font-semibold text-white font-display">
                    Agency Activity Preview
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Retainer vs. performance revenue inside AdNexivo OS (Demo data)
                  </p>
                </div>
                <div className="flex items-center gap-4 text-xs text-slate-400">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-indigo-400" aria-hidden="true" />
                    Performance
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-blue-400" aria-hidden="true" />
                    Retainer
                  </span>
                </div>
              </div>

              <div className="h-[220px] min-h-[220px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={PREVIEW_ACTIVITY}
                    margin={{ top: 10, right: 10, left: -12, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="pubBlueFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#4B8BFF" stopOpacity={0.28} />
                        <stop offset="100%" stopColor="#4B8BFF" stopOpacity={0.01} />
                      </linearGradient>
                      <linearGradient id="pubVioletFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#8B7CFF" stopOpacity={0.25} />
                        <stop offset="100%" stopColor="#8B7CFF" stopOpacity={0.01} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="rgba(255,255,255,0.05)"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="month"
                      stroke="#64748B"
                      fontSize={12}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      stroke="#64748B"
                      fontSize={12}
                      tickLine={false}
                      axisLine={false}
                      domain={[0, 40000]}
                      ticks={[0, 10000, 20000, 30000, 40000]}
                      tickFormatter={(v) => `$${Math.round(v / 1000)}k`}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#181C26",
                        borderColor: "rgba(255,255,255,0.1)",
                        borderRadius: "12px",
                        fontSize: "12px",
                        color: "#F3F4F6",
                        boxShadow: "0 12px 28px rgba(0,0,0,0.45)",
                      }}
                      formatter={(value: unknown) =>
                        `$${Number(value ?? 0).toLocaleString()}`
                      }
                    />
                    <Area
                      type="monotone"
                      dataKey="retainer"
                      name="Retainer"
                      stroke="#4B8BFF"
                      strokeWidth={2.4}
                      fill="url(#pubBlueFill)"
                      activeDot={{ r: 5, stroke: "#4B8BFF", strokeWidth: 2, fill: "#0B0D12" }}
                    />
                    <Area
                      type="monotone"
                      dataKey="performance"
                      name="Performance"
                      stroke="#8B7CFF"
                      strokeWidth={2.2}
                      fill="url(#pubVioletFill)"
                      activeDot={{ r: 5, stroke: "#8B7CFF", strokeWidth: 2, fill: "#0B0D12" }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-4 rounded-2xl bg-[#13161E] border border-white/[0.065] p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-sm font-semibold text-white font-display">
                    Control Safeguards
                  </h2>
                  <button
                    type="button"
                    onClick={onOpenAdmin}
                    className="text-xs text-slate-400 hover:text-blue-400 transition-colors cursor-pointer"
                  >
                    Open OS →
                  </button>
                </div>
                <ul className="divide-y divide-white/[0.05]">
                  {WORKFLOW_HIGHLIGHTS.map((item) => (
                    <li key={item.title} className="py-3 first:pt-0 last:pb-0 flex items-start gap-3">
                      <CheckCircle2 className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium text-slate-100 leading-snug">
                          {item.title}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5">{item.meta}</p>
                      </div>
                      <span
                        className={`text-[10px] font-medium px-2 py-0.5 rounded-md whitespace-nowrap shrink-0 ${item.tone}`}
                      >
                        {item.tag}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                onClick={onOpenAdmin}
                className="w-full rounded-xl bg-gradient-to-r from-blue-500/20 to-indigo-500/15 hover:from-blue-500/30 hover:to-indigo-500/25 border border-blue-400/25 py-2.5 text-xs font-medium text-white transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5 text-blue-400" />
                Explore Full 12-Module Workspace
              </button>
            </div>
          </div>
        </section>

        {/* Services — Floating Obsidian Bento Cards */}
        <section id="services" className="mx-auto max-w-6xl pt-20 sm:pt-24">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
            <div className="max-w-2xl">
              <p className="text-xs font-medium text-blue-400 mb-2">Services</p>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white font-display">
                Execution built around measurable acquisition, not vanity dashboards.
              </h2>
            </div>
            <p className="text-xs text-slate-400 max-w-xs">
              Every engagement runs inside your dedicated AdNexivo Client Portal with transparent milestones.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {SERVICES.map((svc) => {
              const Icon = svc.icon;
              return (
                <article
                  key={svc.num}
                  className={`${
                    svc.wide ? "md:col-span-2" : "md:col-span-1"
                  } rounded-2xl border border-white/[0.065] bg-[#13161E] hover:bg-[#171B25] hover:border-white/[0.11] p-6 sm:p-7 flex flex-col justify-between min-h-[220px] transition-colors`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-3 mb-5">
                      <div
                        className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${svc.iconTone}`}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <span className="font-mono text-xs text-slate-500 tabular-nums">
                        {svc.num}
                      </span>
                    </div>
                    <h3 className="text-lg font-semibold text-white font-display">
                      {svc.title}
                    </h3>
                    <p className="mt-2.5 text-sm leading-relaxed text-slate-400 max-w-xl">
                      {svc.description}
                    </p>
                  </div>

                  <div className="mt-6 pt-4 border-t border-white/[0.05] space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-slate-300">{svc.outcome}</span>
                      <span className="font-mono text-slate-500 tabular-nums shrink-0">
                        {svc.barPct}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${svc.barColor}`}
                        style={{ width: svc.barPct }}
                      />
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className="mx-auto max-w-6xl pt-20 sm:pt-24">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
            <div className="max-w-xl">
              <p className="text-xs font-medium text-blue-400 mb-2">Pricing</p>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white font-display">
                Transparent monthly retainers scoped by ad spend and channel mix.
              </h2>
            </div>

            <div className="inline-flex items-center p-1 rounded-xl bg-[#13161E] border border-white/[0.075] self-start">
              <button
                type="button"
                onClick={() => setBilling("monthly")}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  billing === "monthly"
                    ? "bg-gradient-to-r from-blue-500/30 to-indigo-500/20 border border-blue-400/25 text-white"
                    : "border border-transparent text-slate-400 hover:text-white"
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setBilling("annual")}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  billing === "annual"
                    ? "bg-gradient-to-r from-blue-500/30 to-indigo-500/20 border border-blue-400/25 text-white"
                    : "border border-transparent text-slate-400 hover:text-white"
                }`}
              >
                Annual (Save 15%)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {PRICING_PLANS.map((plan) => {
              const price = billing === "monthly" ? plan.monthly : plan.annual;
              return (
                <div
                  key={plan.id}
                  className={`rounded-2xl p-6 sm:p-7 flex flex-col justify-between border ${
                    plan.featured
                      ? "bg-gradient-to-b from-[#1D2436] to-[#13161E] border-blue-400/35 shadow-xl shadow-blue-950/30"
                      : "bg-[#13161E] border-white/[0.065]"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-lg font-semibold text-white font-display">
                        {plan.name}
                      </h3>
                      {plan.featured && (
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-blue-500/20 text-blue-300 border border-blue-400/20">
                          Recommended
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-slate-400">{plan.audience}</p>

                    <div className="mt-6 flex items-baseline gap-1.5">
                      <span className="text-3xl font-bold font-mono tabular-nums text-white">
                        ${price.toLocaleString()}
                      </span>
                      <span className="text-xs text-slate-400">/ month</span>
                    </div>
                    <p className="mt-2 text-xs text-slate-400 pb-5 border-b border-white/[0.06]">
                      {plan.limits}
                    </p>

                    <ul className="mt-5 space-y-3 text-sm text-slate-300">
                      {plan.deliverables.map((item) => (
                        <li key={item} className="flex items-start gap-2.5">
                          <Check
                            className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5"
                            aria-hidden="true"
                          />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <a
                    href="#contact"
                    className={`mt-8 w-full ${plan.featured ? whiteBtnClass : glassBtnClass}`}
                  >
                    Request {plan.name} Proposal
                  </a>
                </div>
              );
            })}
          </div>
        </section>

        {/* About */}
        <section id="about" className="mx-auto max-w-6xl pt-20 sm:pt-24">
          <div className="rounded-2xl bg-[#13161E] border border-white/[0.065] p-6 sm:p-10">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
              <div className="lg:col-span-6">
                <div className="h-full min-h-[260px] rounded-2xl overflow-hidden border border-white/[0.08] bg-[#0B0D12]">
                  <img
                    src={ASSETS.strategyRoom}
                    alt="AdNexivo strategy team reviewing campaign curves"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>
              <div className="lg:col-span-6 flex flex-col justify-center">
                <p className="text-xs font-medium text-blue-400 mb-2">About AdNexivo</p>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white font-display">
                  Built by performance operators who keep humans in the driver&apos;s seat.
                </h2>
                <p className="mt-4 text-sm leading-relaxed text-slate-300">
                  Most agencies stitch together six disconnected spreadsheets, ad dashboards, and chat threads. AdNexivo OS replaces that friction with a single transparent ledger for pipeline, active ad spend, proposals, invoices, and client requests.
                </p>
                <p className="mt-3 text-sm leading-relaxed text-slate-400">
                  We design every workflow to be honest about connection state and strict on approvals: AI drafts messages and surfaces risks, while account directors approve every outbound send, campaign launch, and budget edit.
                </p>
                <div className="mt-7 flex items-center gap-4 pt-6 border-t border-white/[0.06]">
                  <img
                    src={ASSETS.directorAvatar}
                    alt="Rohan Mehta, Managing Director"
                    referrerPolicy="no-referrer"
                    className="w-11 h-11 rounded-full object-cover border border-blue-400/30"
                  />
                  <div>
                    <div className="text-sm font-semibold text-white">Rohan Mehta</div>
                    <div className="text-xs text-slate-400">
                      Managing Director · AdNexivo Growth Studio (Demo Profile)
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Contact & Enquiry Form (live wired to CRM) */}
        <section id="contact" className="mx-auto max-w-6xl pt-20 sm:pt-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 space-y-5">
              <div>
                <p className="text-xs font-medium text-blue-400 mb-2">Contact &amp; Enquiry</p>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white font-display">
                  Tell us about your growth targets.
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-slate-400">
                  Submitting this form validates your details and adds a new lead directly into the AdNexivo CRM pipeline under the <strong className="text-slate-100">New</strong> stage so you can test the end-to-end flow right away.
                </p>
              </div>

              <div className="rounded-2xl overflow-hidden border border-white/[0.075] bg-gradient-to-br from-[#13192A] to-[#1E1C3C] relative h-48">
                <img
                  src={ASSETS.analyticsSculpture}
                  alt="Layered glass prism illustrating structured marketing attribution"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover opacity-80 mix-blend-screen"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0B0D12]/80 via-transparent to-transparent" />
                <div className="absolute bottom-4 left-5 right-5 flex items-center justify-between text-xs text-blue-100/90">
                  <span>n8n Lead Webhook</span>
                  <span
                    className={`font-mono ${
                      n8nWebhookConfigured ? "text-emerald-400" : "text-amber-300"
                    }`}
                  >
                    {n8nWebhookConfigured ? "URL Configured" : "Not Configured"}
                  </span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7">
              <form
                onSubmit={handleEnquirySubmit}
                noValidate
                aria-busy={isSubmitting}
                className="rounded-2xl border border-white/[0.065] bg-[#13161E] p-6 sm:p-8 space-y-5"
              >
                {submitSuccess && (
                  <div
                    role="status"
                    className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <span className="flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      <span>{submitSuccess}</span>
                    </span>
                    <button
                      type="button"
                      onClick={onOpenAdmin}
                      className="text-xs font-semibold text-white hover:text-blue-300 whitespace-nowrap cursor-pointer"
                    >
                      View in CRM →
                    </button>
                  </div>
                )}

                {submitError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200 flex items-start gap-2"
                  >
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <span>{submitError}</span>
                  </div>
                )}

                {/* Hidden honeypot field to trap automated spam bots */}
                <div className="hidden" aria-hidden="true">
                  <label htmlFor="enq-website-url">Website</label>
                  <input
                    id="enq-website-url"
                    name="website_url"
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    value={honeypot}
                    onChange={(e) => setHoneypot(e.target.value)}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label htmlFor="enq-name" className="text-xs font-medium text-slate-300">
                      Full Name
                    </label>
                    <input
                      id="enq-name"
                      type="text"
                      disabled={isSubmitting}
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      placeholder="Maya Patel"
                      className={inputClass}
                    />
                    {errors.name && <p className="text-xs text-rose-400">{errors.name}</p>}
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="enq-company" className="text-xs font-medium text-slate-300">
                      Company Name
                    </label>
                    <input
                      id="enq-company"
                      type="text"
                      disabled={isSubmitting}
                      value={form.company}
                      onChange={(e) => setForm({ ...form, company: e.target.value })}
                      placeholder="Harborview Dental"
                      className={inputClass}
                    />
                    {errors.company && <p className="text-xs text-rose-400">{errors.company}</p>}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label htmlFor="enq-email" className="text-xs font-medium text-slate-300">
                      Work Email
                    </label>
                    <input
                      id="enq-email"
                      type="email"
                      disabled={isSubmitting}
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      placeholder="maya@company.com"
                      className={inputClass}
                    />
                    {errors.email && <p className="text-xs text-rose-400">{errors.email}</p>}
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="enq-phone" className="text-xs font-medium text-slate-300">
                      Phone (Optional)
                    </label>
                    <input
                      id="enq-phone"
                      type="tel"
                      disabled={isSubmitting}
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      placeholder="+1 (415) 555-0199"
                      className={inputClass}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label htmlFor="enq-industry" className="text-xs font-medium text-slate-300">
                      Industry
                    </label>
                    <input
                      id="enq-industry"
                      type="text"
                      disabled={isSubmitting}
                      value={form.industry}
                      onChange={(e) => setForm({ ...form, industry: e.target.value })}
                      placeholder="Healthcare, SaaS, Ecommerce..."
                      className={inputClass}
                    />
                    {errors.industry && <p className="text-xs text-rose-400">{errors.industry}</p>}
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="enq-budget" className="text-xs font-medium text-slate-300">
                      Estimated Monthly Ad Spend
                    </label>
                    <select
                      id="enq-budget"
                      disabled={isSubmitting}
                      value={form.budget}
                      onChange={(e) => setForm({ ...form, budget: e.target.value })}
                      className={inputClass}
                    >
                      <option>$2,500 – $5,000 / mo</option>
                      <option>$5,000 – $15,000 / mo</option>
                      <option>$15,000 – $40,000 / mo</option>
                      <option>$40,000+ / mo</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="enq-message" className="text-xs font-medium text-slate-300">
                    Project Goals
                  </label>
                  <textarea
                    id="enq-message"
                    rows={4}
                    disabled={isSubmitting}
                    value={form.message}
                    onChange={(e) => setForm({ ...form, message: e.target.value })}
                    placeholder="Describe your current channels, target CPL, and monthly lead goals."
                    className={inputClass}
                  />
                  {errors.message && <p className="text-xs text-rose-400">{errors.message}</p>}
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                  <span className="text-xs text-slate-500">
                    {n8nWebhookConfigured
                      ? "Submits directly to your configured n8n lead webhook."
                      : "Set VITE_N8N_LEAD_WEBHOOK_URL in .env to enable live webhook submission."}
                  </span>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className={`${whiteBtnClass} disabled:opacity-60 disabled:cursor-not-allowed`}
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Sending...
                      </>
                    ) : (
                      <>
                        Submit Enquiry
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-white/[0.06] bg-[#0B0D12] px-3 sm:px-5">
        <div className="mx-auto max-w-6xl py-9 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-400">
          <div className="flex items-center gap-3">
            <span className="w-6 h-6 rounded-md bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center">
              <Hexagon className="w-3.5 h-3.5 text-white fill-white/20" />
            </span>
            <span className="text-sm font-semibold text-white font-display">AdNexivo</span>
            <span className="text-slate-500">© 2026 AdNexivo OS · Demo Workspace</span>
          </div>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={onOpenAdmin}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Agency Workspace
            </button>
            <button
              type="button"
              onClick={onOpenPortal}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Client Portal
            </button>
            <a href="#contact" className="hover:text-white transition-colors">
              Contact
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
