import React, { useMemo, useState } from "react";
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
  Check,
  X,
  FolderKanban,
  CheckSquare,
  Users,
  DollarSign,
  ArrowUpRight,
  ChevronRight,
  Megaphone,
  Globe,
  Linkedin,
  PlayCircle,
  Plus,
} from "lucide-react";
import type { AdminModule, AgencyState, ApprovalItem, CampaignPlatform } from "../types/domain";
import {
  calculateCPL,
  calculateTotalLineItems,
  formatCurrency,
} from "../utils/agencyMetrics";
import { ASSETS } from "../data/demoData";
import { MiniCalendar } from "./MiniCalendar";
import {
  ModalShell,
  fieldClass,
  primaryBtnClass,
  secondaryBtnClass,
} from "./ui/Primitives";

interface AdminDashboardProps {
  state: AgencyState;
  onNavigate: (mod: AdminModule) => void;
  onToggleTask: (taskId: string) => void;
  onAddTask: (
    title: string,
    category: "Sales" | "Campaign" | "Client" | "Billing" | "Automation",
    dueDate: string,
    priority: "Low" | "Medium" | "High"
  ) => void;
  onResolveApproval: (
    approvalId: string,
    decision: "Approved" | "Rejected",
    reviewerNote: string
  ) => void;
}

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

function PlatformIcon({ platform }: { platform: CampaignPlatform }) {
  if (platform === "Google Ads") return <Globe className="w-4 h-4 text-sky-400" />;
  if (platform === "LinkedIn Ads") return <Linkedin className="w-4 h-4 text-indigo-400" />;
  if (platform === "TikTok Ads") return <PlayCircle className="w-4 h-4 text-cyan-400" />;
  return <Megaphone className="w-4 h-4 text-blue-400" />;
}

export function AdminDashboard({
  state,
  onNavigate,
  onToggleTask,
  onAddTask,
  onResolveApproval,
}: AdminDashboardProps) {
  const [range, setRange] = useState<"6m" | "3m">("6m");
  const [selectedApproval, setSelectedApproval] = useState<ApprovalItem | null>(null);
  const [reviewerNote, setReviewerNote] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [newTaskPriority, setNewTaskPriority] = useState<"Low" | "Medium" | "High">("Medium");
  const [newTaskDue, setNewTaskDue] = useState("2026-12-28");

  const metrics = useMemo(() => {
    const monthlyRetainerRevenue = state.clients
      .filter((c) => c.status === "Active" || c.status === "Onboarding")
      .reduce((sum, c) => sum + c.monthlyRetainer, 0);
    const collectedInvoices = state.invoices
      .filter((i) => i.status === "Paid")
      .reduce((sum, i) => sum + calculateTotalLineItems(i.lineItems, i.taxRate).total, 0);
    const activeCampaigns = state.campaigns.filter((c) => c.status === "Active").length;
    const openTasks = state.tasks.filter((t) => !t.completed).length;
    const pendingApprovals = state.approvals.filter((a) => a.status === "Pending");
    return {
      monthlyRetainerRevenue,
      collectedInvoices,
      activeCampaigns,
      openTasks,
      pendingApprovals,
    };
  }, [state]);

  const chartData = useMemo(
    () => (range === "3m" ? state.revenueHistory.slice(-3) : state.revenueHistory),
    [state.revenueHistory, range]
  );

  const visibleTasks = state.tasks.slice(0, 5);
  const visibleCampaigns = state.campaigns.slice(0, 4);

  const handleAddTaskSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    onAddTask(newTaskTitle.trim(), "Campaign", newTaskDue, newTaskPriority);
    setNewTaskTitle("");
    setTaskModalOpen(false);
  };

  return (
    <div className="space-y-4">
      {/* Hero Greeting Banner — matching reference composition */}
      <section className="relative rounded-2xl overflow-hidden border border-white/[0.08] bg-gradient-to-r from-[#13192A] via-[#1B2242] to-[#1E1C3C] px-6 sm:px-8 py-6 sm:py-7 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        {/* Soft prism backdrop artwork layered on right */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-full lg:w-[62%]"
        >
          <img
            src={ASSETS.analyticsSculpture}
            alt=""
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-center opacity-45 lg:opacity-75 mix-blend-screen"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#13192A] via-[#151C32]/75 to-[#1E1C3C]/35 lg:from-[#13192A] lg:via-[#161D36]/45 lg:to-transparent" />
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 left-1/3 w-80 h-80 rounded-full bg-indigo-500/20 blur-3xl"
        />

        <div className="relative z-10 max-w-lg">
          <p className="text-xs font-medium text-blue-200/80 mb-2">
            Good morning, Rohan · Demo Workspace
          </p>
          <h1 className="text-2xl sm:text-[2rem] leading-[1.15] font-bold tracking-tight text-white font-display">
            Let&apos;s scale client growth today.
          </h1>
          <p className="mt-2 text-xs sm:text-sm text-slate-300/90">
            {metrics.pendingApprovals.length > 0
              ? `${metrics.pendingApprovals.length} actions awaiting human approval across your agency.`
              : "Here is what is happening across your clients and campaigns."}
          </p>
        </div>

        <div className="relative z-10 flex flex-col lg:items-end justify-center gap-3 shrink-0">
          <blockquote className="text-xs sm:text-sm text-slate-200/90 italic lg:text-right max-w-[220px]">
            &ldquo;Progress turns ideas into reality.&rdquo;
          </blockquote>
          <span className="h-px w-8 bg-white/40 hidden lg:block" aria-hidden="true" />
          {metrics.pendingApprovals.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setSelectedApproval(metrics.pendingApprovals[0]);
                setReviewerNote("");
                setConfirmed(false);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 px-3.5 py-2 text-xs font-medium text-white transition-colors backdrop-blur-sm cursor-pointer w-fit"
            >
              Review {metrics.pendingApprovals.length} Pending Approvals
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </section>

      {/* 4-Column KPI Row with Sparklines */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate("campaigns")}
          className="text-left rounded-2xl bg-[#13161E] hover:bg-[#171B25] border border-white/[0.065] p-4 flex flex-col justify-between gap-2 transition-colors cursor-pointer min-w-0"
        >
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-500/15 border border-blue-400/20 flex items-center justify-center shrink-0">
              <FolderKanban className="w-4 h-4 text-blue-400" />
            </div>
            <div className="min-w-0">
              <p className="text-xs text-slate-400 whitespace-nowrap">Active Campaigns</p>
              <p className="text-xl xl:text-[22px] font-bold font-mono tabular-nums text-white mt-0.5 leading-tight">
                {metrics.activeCampaigns}
              </p>
            </div>
          </div>
          <div className="flex items-end justify-between gap-2 pl-12">
            <p className="text-[11px] text-emerald-400 flex items-center gap-0.5 whitespace-nowrap">
              <ArrowUpRight className="w-3 h-3 shrink-0" />
              {state.campaigns.length} tracked
            </p>
            <MiniSparkline points={[2, 3, 2.5, 4, 3.8, 5]} color="#4B8BFF" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => setTaskModalOpen(true)}
          className="text-left rounded-2xl bg-[#13161E] hover:bg-[#171B25] border border-white/[0.065] p-4 flex flex-col justify-between gap-2 transition-colors cursor-pointer min-w-0"
        >
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/15 border border-indigo-400/20 flex items-center justify-center shrink-0">
              <CheckSquare className="w-4 h-4 text-indigo-400" />
            </div>
            <div className="min-w-0">
              <p className="text-xs text-slate-400 whitespace-nowrap">Pending Tasks</p>
              <p className="text-xl xl:text-[22px] font-bold font-mono tabular-nums text-white mt-0.5 leading-tight">
                {metrics.openTasks}
              </p>
            </div>
          </div>
          <div className="flex items-end justify-between gap-2 pl-12">
            <p className="text-[11px] text-emerald-400 flex items-center gap-0.5 whitespace-nowrap">
              <ArrowUpRight className="w-3 h-3 shrink-0" />
              {metrics.pendingApprovals.length} approvals
            </p>
            <MiniSparkline points={[3, 4, 3.2, 5.2, 4.5, 6]} color="#8B7CFF" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("clients")}
          className="text-left rounded-2xl bg-[#13161E] hover:bg-[#171B25] border border-white/[0.065] p-4 flex flex-col justify-between gap-2 transition-colors cursor-pointer min-w-0"
        >
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-violet-500/15 border border-violet-400/20 flex items-center justify-center shrink-0">
              <Users className="w-4 h-4 text-violet-400" />
            </div>
            <div className="min-w-0">
              <p className="text-xs text-slate-400 whitespace-nowrap">Active Clients</p>
              <p className="text-xl xl:text-[22px] font-bold font-mono tabular-nums text-white mt-0.5 leading-tight">
                {state.clients.length}
              </p>
            </div>
          </div>
          <div className="flex items-end justify-between gap-2 pl-12">
            <p className="text-[11px] text-emerald-400 flex items-center gap-0.5 whitespace-nowrap">
              <ArrowUpRight className="w-3 h-3 shrink-0" />
              {state.leads.filter((l) => l.stage === "New").length} new leads
            </p>
            <MiniSparkline points={[3, 3.4, 4, 3.8, 4.6, 5]} color="#A78BFA" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("billing")}
          className="text-left rounded-2xl bg-[#13161E] hover:bg-[#171B25] border border-white/[0.065] p-4 flex flex-col justify-between gap-2 transition-colors cursor-pointer min-w-0"
        >
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-400/20 flex items-center justify-center shrink-0">
              <DollarSign className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="min-w-0">
              <p className="text-xs text-slate-400 whitespace-nowrap">Monthly Revenue</p>
              <p className="text-xl xl:text-[22px] font-bold font-mono tabular-nums text-white mt-0.5 leading-tight">
                {formatCurrency(metrics.monthlyRetainerRevenue)}
              </p>
            </div>
          </div>
          <div className="flex items-end justify-between gap-2 pl-12">
            <p className="text-[11px] text-emerald-400 flex items-center gap-0.5 whitespace-nowrap">
              <ArrowUpRight className="w-3 h-3 shrink-0" />
              {formatCurrency(metrics.collectedInvoices)} paid
            </p>
            <MiniSparkline points={[21, 24.8, 26.2, 27.9, 29.8, 32.4]} color="#22D3EE" />
          </div>
        </button>
      </div>

      {/* Middle Split: Activity Dual-Wave Chart + Upcoming Tasks */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        <div className="xl:col-span-8 rounded-2xl bg-[#13161E] border border-white/[0.065] p-5 flex flex-col">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
            <div>
              <h2 className="text-base font-semibold text-white font-display">Agency Activity</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Retainer vs. performance revenue over time (Demo data)
              </p>
            </div>
            <div className="flex items-center flex-wrap gap-4 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-indigo-400" aria-hidden="true" />
                Performance
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-blue-400" aria-hidden="true" />
                Retainer
              </span>
              <select
                value={range}
                onChange={(e) => setRange(e.target.value as "6m" | "3m")}
                aria-label="Chart date range"
                className="rounded-lg bg-[#0B0D12] border border-white/[0.08] px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-blue-500"
              >
                <option value="6m">Last 6 Months</option>
                <option value="3m">Last 3 Months</option>
              </select>
            </div>
          </div>

          <div className="h-[255px] min-h-[255px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 10, right: 10, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="nxBlueFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#4B8BFF" stopOpacity={0.28} />
                    <stop offset="100%" stopColor="#4B8BFF" stopOpacity={0.01} />
                  </linearGradient>
                  <linearGradient id="nxVioletFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#8B7CFF" stopOpacity={0.25} />
                    <stop offset="100%" stopColor="#8B7CFF" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
                <XAxis dataKey="month" stroke="#64748B" fontSize={12} tickLine={false} axisLine={false} />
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
                  formatter={(value: unknown) => formatCurrency(Number(value ?? 0))}
                />
                <Area
                  type="monotone"
                  dataKey="retainer"
                  name="Retainer"
                  stroke="#4B8BFF"
                  strokeWidth={2.4}
                  fill="url(#nxBlueFill)"
                  activeDot={{ r: 5, stroke: "#4B8BFF", strokeWidth: 2, fill: "#0B0D12" }}
                />
                <Area
                  type="monotone"
                  dataKey="performance"
                  name="Performance"
                  stroke="#8B7CFF"
                  strokeWidth={2.2}
                  fill="url(#nxVioletFill)"
                  activeDot={{ r: 5, stroke: "#8B7CFF", strokeWidth: 2, fill: "#0B0D12" }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Upcoming Tasks */}
        <div className="xl:col-span-4 rounded-2xl bg-[#13161E] border border-white/[0.065] p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-white font-display">Upcoming Tasks</h2>
            <button
              type="button"
              onClick={() => setTaskModalOpen(true)}
              className="text-xs text-slate-400 hover:text-blue-400 transition-colors cursor-pointer inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              Add task
            </button>
          </div>

          <ul className="divide-y divide-white/[0.05] flex-1">
            {visibleTasks.map((task) => {
              const priorityTone =
                task.priority === "High"
                  ? "bg-rose-500/15 text-rose-300"
                  : task.priority === "Medium"
                  ? "bg-indigo-500/15 text-indigo-300"
                  : "bg-emerald-500/15 text-emerald-300";
              return (
                <li key={task.id} className="py-3 first:pt-0 last:pb-0 flex items-start gap-3">
                  <button
                    type="button"
                    onClick={() => onToggleTask(task.id)}
                    aria-label={`Mark task "${task.title}" ${task.completed ? "incomplete" : "complete"}`}
                    className={`mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                      task.completed
                        ? "bg-emerald-500/20 border-emerald-400 text-emerald-300"
                        : "border-slate-600 hover:border-blue-400"
                    }`}
                  >
                    {task.completed && <Check className="w-2.5 h-2.5" />}
                  </button>
                  <div className="flex-1 min-w-0">
                    <p
                      className={`text-xs font-medium leading-snug ${
                        task.completed ? "line-through text-slate-500" : "text-slate-100"
                      }`}
                    >
                      {task.title}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-1">
                      {task.category} · {task.dueDate}
                    </p>
                  </div>
                  <span
                    className={`text-[10px] font-medium px-2 py-0.5 rounded-md whitespace-nowrap shrink-0 ${priorityTone}`}
                  >
                    {task.priority}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      {/* Bottom Split: Recent Campaigns Progress Table + Interactive Calendar */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        <div className="xl:col-span-8 rounded-2xl bg-[#13161E] border border-white/[0.065] p-5 flex flex-col">
          <div className="flex items-start justify-between gap-4 mb-4">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-white font-display">Active Campaigns</h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Meta Ads &amp; connected platforms show demo spend until API credentials are configured.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("campaigns")}
              className="text-xs text-slate-400 hover:text-blue-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              View all →
            </button>
          </div>

          <div className="overflow-x-auto flex-1">
            <table className="w-full text-sm text-left">
              <thead className="border-b border-white/[0.06] text-[11px] text-slate-500">
                <tr>
                  <th className="pb-2.5 font-medium">Campaign</th>
                  <th className="pb-2.5 font-medium">Status</th>
                  <th className="pb-2.5 font-medium">Budget Used</th>
                  <th className="pb-2.5 font-medium text-right">Leads</th>
                  <th className="pb-2.5 font-medium text-right">CPL</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {visibleCampaigns.map((cmp) => {
                  const pct = cmp.budget > 0 ? Math.min(100, Math.round((cmp.spend / cmp.budget) * 100)) : 0;
                  const cpl = calculateCPL(cmp.spend, cmp.leads);
                  const clientName = state.clients.find((c) => c.id === cmp.clientId)?.companyName ?? "Client";
                  const barColor =
                    pct >= 80 ? "bg-indigo-400" : cmp.status === "Active" ? "bg-blue-500" : "bg-slate-600";
                  const statusTone =
                    cmp.status === "Active"
                      ? "bg-blue-500/15 text-blue-300"
                      : cmp.status === "Pending Approval"
                      ? "bg-amber-500/15 text-amber-300"
                      : "bg-slate-700/40 text-slate-300";
                  return (
                    <tr
                      key={cmp.id}
                      onClick={() => onNavigate("campaigns")}
                      className="hover:bg-white/[0.03] transition-colors cursor-pointer"
                    >
                      <td className="py-3.5 pr-4">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-lg bg-[#0B0D12] border border-white/[0.06] flex items-center justify-center shrink-0">
                            <PlatformIcon platform={cmp.platform} />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-slate-100 truncate max-w-[240px]">
                              {cmp.name}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">
                              {clientName} · {cmp.platform}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 pr-3">
                        <span className={`text-[11px] font-medium px-2 py-0.5 rounded-md whitespace-nowrap ${statusTone}`}>
                          {cmp.status}
                        </span>
                      </td>
                      <td className="py-3.5 pr-4">
                        <div className="flex items-center gap-2.5 min-w-[120px]">
                          <span className="text-xs font-mono tabular-nums text-slate-300 w-9">
                            {pct}%
                          </span>
                          <div className="flex-1 h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                            <div className={`h-full rounded-full ${barColor}`} style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 text-right font-mono tabular-nums text-xs text-slate-200 whitespace-nowrap">
                        {cmp.leads}
                      </td>
                      <td className="py-3.5 text-right font-mono tabular-nums text-xs text-slate-300 whitespace-nowrap">
                        {cpl > 0 ? formatCurrency(cpl) : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="xl:col-span-4">
          <MiniCalendar tasks={state.tasks} onViewAll={() => onNavigate("crm")} />
        </div>
      </div>

      {/* Add Task Modal */}
      <ModalShell
        open={taskModalOpen}
        onClose={() => setTaskModalOpen(false)}
        title="Add Agency Task"
        subtitle="Adds a task to the dashboard schedule and calendar."
      >
        <form onSubmit={handleAddTaskSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="dash-task-title" className="text-xs font-medium text-slate-300">
              Task Title
            </label>
            <input
              id="dash-task-title"
              type="text"
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              placeholder="Review Meta ad creative variations"
              className={fieldClass}
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="dash-task-due" className="text-xs font-medium text-slate-300">
                Due Date
              </label>
              <input
                id="dash-task-due"
                type="date"
                value={newTaskDue}
                onChange={(e) => setNewTaskDue(e.target.value)}
                className={fieldClass}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="dash-task-prio" className="text-xs font-medium text-slate-300">
                Priority
              </label>
              <select
                id="dash-task-prio"
                value={newTaskPriority}
                onChange={(e) => setNewTaskPriority(e.target.value as "Low" | "Medium" | "High")}
                className={fieldClass}
              >
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-white/[0.06]">
            <button type="button" onClick={() => setTaskModalOpen(false)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button type="submit" className={primaryBtnClass}>
              Save Task
            </button>
          </div>
        </form>
      </ModalShell>

      {/* Human Approval Modal */}
      <ModalShell
        open={Boolean(selectedApproval)}
        onClose={() => setSelectedApproval(null)}
        title="Human Approval Review"
        subtitle="Explicit confirmation is required before applying external-impact changes."
      >
        {selectedApproval && (
          <div className="space-y-4">
            <div className="rounded-xl bg-[#0B0D12] border border-white/[0.08] p-4 space-y-1.5">
              <p className="text-sm font-semibold text-white">{selectedApproval.title}</p>
              <p className="text-xs text-slate-300 leading-relaxed">{selectedApproval.summary}</p>
              <p className="text-xs text-slate-400 pt-1">
                Requested by {selectedApproval.requestedBy} · Proposed: {selectedApproval.proposedValue ?? "Review"}
              </p>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="approval-note" className="text-xs font-medium text-slate-300">
                Reviewer Note (Optional)
              </label>
              <input
                id="approval-note"
                type="text"
                value={reviewerNote}
                onChange={(e) => setReviewerNote(e.target.value)}
                placeholder="Verified with client contact prior to approval"
                className={fieldClass}
              />
            </div>

            <label className="flex items-start gap-2.5 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
                className="mt-0.5 rounded border-slate-700 bg-slate-900 text-blue-600 focus:ring-blue-500"
              />
              <span>
                I understand this updates the demo workspace ledger only. No live Meta Ads spend or external message will be dispatched while integrations are disconnected.
              </span>
            </label>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.06]">
              <button
                type="button"
                onClick={() => {
                  onResolveApproval(selectedApproval.id, "Rejected", reviewerNote);
                  setSelectedApproval(null);
                }}
                className={secondaryBtnClass}
              >
                <X className="w-4 h-4" />
                Reject
              </button>
              <button
                type="button"
                disabled={!confirmed}
                onClick={() => {
                  onResolveApproval(selectedApproval.id, "Approved", reviewerNote);
                  setSelectedApproval(null);
                }}
                className={primaryBtnClass}
              >
                <Check className="w-4 h-4" />
                Approve Action
              </button>
            </div>
          </div>
        )}
      </ModalShell>
    </div>
  );
}
