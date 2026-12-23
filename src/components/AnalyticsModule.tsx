import React, { useMemo, useState } from "react";
import { Download } from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  LineChart,
  Line,
} from "recharts";
import { LEAD_STAGES, type AgencyState } from "../types/domain";
import {
  computePipelineMetrics,
  computePlatformBreakdown,
  formatCurrency,
} from "../utils/agencyMetrics";
import {
  computeCampaignSummary,
  computeMonthlyAnalytics,
  downloadCsvFile,
  filterRecordsByRange,
  type AnalyticsRange,
} from "../utils/phase3";
import { DemoDataNote, MetricTile, SectionHeading, secondaryBtnClass } from "./ui/Primitives";

interface AnalyticsModuleProps {
  state: AgencyState;
  isLiveSupabase?: boolean;
}

const RANGE_OPTIONS: Array<{ id: AnalyticsRange; label: string }> = [
  { id: "1m", label: "1M" },
  { id: "3m", label: "3M" },
  { id: "6m", label: "6M" },
  { id: "12m", label: "12M" },
];

export function AnalyticsModule({ state, isLiveSupabase = false }: AnalyticsModuleProps) {
  const [range, setRange] = useState<AnalyticsRange>("6m");

  // Real aggregations derived from current invoices, clients, and leads (no hardcoded history)
  const monthlySeries = useMemo(
    () => computeMonthlyAnalytics(state.invoices, state.clients, state.leads, range),
    [state.invoices, state.clients, state.leads, range]
  );

  const rangedLeads = useMemo(
    () => filterRecordsByRange(state.leads, (l) => l.createdAt, range),
    [state.leads, range]
  );

  const rangedCampaigns = useMemo(
    () => filterRecordsByRange(state.campaigns, (c) => c.startDate || c.lastModifiedAt, range),
    [state.campaigns, range]
  );

  const pipeline = useMemo(() => computePipelineMetrics(rangedLeads), [rangedLeads]);
  const funnelData = useMemo(
    () =>
      LEAD_STAGES.map((stage) => ({
        stage,
        leads: pipeline.stageCounts[stage],
        value: pipeline.stageValues[stage],
      })),
    [pipeline]
  );

  const platformData = useMemo(
    () => computePlatformBreakdown(rangedCampaigns),
    [rangedCampaigns]
  );
  const campaignSummary = useMemo(
    () => computeCampaignSummary(rangedCampaigns),
    [rangedCampaigns]
  );

  const totalCollected = monthlySeries.reduce((s, p) => s + p.collectedRevenue, 0);
  const totalBilled = monthlySeries.reduce((s, p) => s + p.billedRevenue, 0);

  const handleExportCsv = () => {
    const rows: Array<Array<unknown>> = [
      ...monthlySeries.map((pt) => [
        "Monthly Summary",
        pt.monthKey,
        pt.collectedRevenue,
        pt.billedRevenue,
        pt.pendingRevenue,
        pt.newClients,
        pt.activeClients,
        pt.leadsCreated,
        "",
        "",
        "",
        "",
      ]),
      ...platformData.map((row) => [
        "Platform Performance",
        row.platform,
        "",
        "",
        "",
        "",
        "",
        "",
        row.campaigns,
        row.spend,
        row.leads,
        row.cpl,
      ]),
    ];
    downloadCsvFile(
      `adnexivo-analytics-${range}-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        "Section",
        "Period / Platform",
        "Collected Revenue ($)",
        "Billed Revenue ($)",
        "Pending Revenue ($)",
        "New Clients",
        "Active Clients",
        "Leads Created",
        "Campaign Count",
        "Ad Spend ($)",
        "Campaign Leads",
        "Avg CPL ($)",
      ],
      rows
    );
  };

  return (
    <div>
      <SectionHeading
        title="Agency Analytics"
        description="Real invoice revenue aggregation, client growth from creation dates, CRM funnel metrics, and platform spend tracking."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center p-1 rounded-lg bg-[#0C1324] border border-slate-800">
              {RANGE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setRange(opt.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    range === opt.id ? "bg-blue-600 text-white" : "text-slate-400 hover:text-slate-100"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <button type="button" onClick={handleExportCsv} className={secondaryBtnClass}>
              <Download className="w-4 h-4" />
              Export CSV
            </button>
          </div>
        }
      />

      <DemoDataNote
        text={
          isLiveSupabase
            ? "Revenue, client growth, and lead funnel charts are aggregated strictly from your live Supabase records for the selected range. Live ad-platform APIs (Meta/Google/LinkedIn/TikTok) are not connected — campaign metrics reflect manual entries."
            : "All charts aggregate directly from your current workspace invoices, clients, leads, and campaigns (no hardcoded revenue history). Campaign ad metrics reflect demo/manual entries."
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <MetricTile
          label={`Collected Revenue (${range.toUpperCase()})`}
          value={formatCurrency(totalCollected)}
          meta={`${formatCurrency(totalBilled)} billed in period`}
          accent="cyan"
        />
        <MetricTile
          label={`Closed Win Rate (${range.toUpperCase()})`}
          value={`${pipeline.winRate}%`}
          meta={`${pipeline.stageCounts.Won} won · ${pipeline.stageCounts.Lost} lost`}
        />
        <MetricTile
          label={`Manual Ad Spend (${range.toUpperCase()})`}
          value={
            campaignSummary.hasTrackedMetrics
              ? formatCurrency(campaignSummary.totalSpend)
              : "Unavailable"
          }
          meta={
            campaignSummary.hasTrackedMetrics
              ? `${campaignSummary.totalLeads} campaign leads (manual)`
              : "Ad APIs not connected"
          }
          accent="blue"
        />
        <MetricTile
          label={`Open CRM Pipeline (${range.toUpperCase()})`}
          value={formatCurrency(pipeline.openPipelineValue)}
          meta={`${pipeline.totalLeads} leads in selected range`}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 mb-5">
        {/* Revenue Trends */}
        <div className="rounded-xl border border-slate-800 bg-[#0C1324] p-5">
          <h2 className="text-sm font-semibold text-slate-100 font-display mb-1">
            Invoice Revenue ({range.toUpperCase()})
          </h2>
          <p className="text-xs text-slate-400 mb-4">
            Aggregated monthly from paid vs. billed invoices
          </p>
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={monthlySeries} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                <XAxis dataKey="month" stroke="#64748B" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis
                  stroke="#64748B"
                  fontSize={12}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => `$${Math.round(Number(v) / 1000)}k`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0B1221",
                    borderColor: "#334155",
                    borderRadius: "8px",
                    fontSize: "12px",
                  }}
                  formatter={(v: unknown) => formatCurrency(Number(v ?? 0))}
                />
                <Area
                  type="monotone"
                  dataKey="billedRevenue"
                  name="Billed"
                  stroke="#3B82F6"
                  fill="#3B82F6"
                  fillOpacity={0.2}
                />
                <Area
                  type="monotone"
                  dataKey="collectedRevenue"
                  name="Collected (Paid)"
                  stroke="#22D3EE"
                  fill="#22D3EE"
                  fillOpacity={0.22}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Lead Conversion Funnel */}
        <div className="rounded-xl border border-slate-800 bg-[#0C1324] p-5">
          <h2 className="text-sm font-semibold text-slate-100 font-display mb-1">
            Lead Conversion by Stage ({range.toUpperCase()})
          </h2>
          <p className="text-xs text-slate-400 mb-4">
            Filtered to leads created in the selected range
          </p>
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={funnelData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                <XAxis dataKey="stage" stroke="#64748B" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis stroke="#64748B" fontSize={12} tickLine={false} axisLine={false} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0B1221",
                    borderColor: "#334155",
                    borderRadius: "8px",
                    fontSize: "12px",
                  }}
                />
                <Bar dataKey="leads" name="Leads" fill="#3B82F6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* Client Growth */}
        <div className="rounded-xl border border-slate-800 bg-[#0C1324] p-5">
          <h2 className="text-sm font-semibold text-slate-100 font-display mb-1">
            Client Growth ({range.toUpperCase()})
          </h2>
          <p className="text-xs text-slate-400 mb-4">
            Active accounts & new signups from actual joined dates
          </p>
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={monthlySeries} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                <XAxis dataKey="month" stroke="#64748B" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis stroke="#64748B" fontSize={12} tickLine={false} axisLine={false} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0B1221",
                    borderColor: "#334155",
                    borderRadius: "8px",
                    fontSize: "12px",
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="activeClients"
                  name="Active Clients"
                  stroke="#22D3EE"
                  strokeWidth={2.5}
                  dot={{ r: 3 }}
                />
                <Line
                  type="monotone"
                  dataKey="newClients"
                  name="New Clients"
                  stroke="#10B981"
                  strokeWidth={2}
                  dot={{ r: 2.5 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Campaign Platform Breakdown */}
        <div className="rounded-xl border border-slate-800 bg-[#0C1324] p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-100 font-display">
                Platform Performance ({range.toUpperCase()})
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Manual / Demo Entries (ad APIs not connected)
              </p>
            </div>
            {campaignSummary.hasTrackedMetrics && (
              <span className="text-xs font-mono text-slate-400">
                CTR: {campaignSummary.ctr}%
              </span>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="border-b border-slate-800 text-xs text-slate-400">
                <tr>
                  <th className="py-2 font-medium">Platform</th>
                  <th className="py-2 font-medium text-right">Campaigns</th>
                  <th className="py-2 font-medium text-right">Spend</th>
                  <th className="py-2 font-medium text-right">Leads</th>
                  <th className="py-2 font-medium text-right">Avg. CPL</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 text-xs">
                {platformData.map((row) => (
                  <tr key={row.platform}>
                    <td className="py-3 font-medium text-slate-200">{row.platform}</td>
                    <td className="py-3 text-right font-mono tabular-nums text-slate-400">
                      {row.campaigns}
                    </td>
                    <td className="py-3 text-right font-mono tabular-nums text-slate-300">
                      {row.campaigns > 0 ? formatCurrency(row.spend) : "Unavailable"}
                    </td>
                    <td className="py-3 text-right font-mono tabular-nums text-cyan-400">
                      {row.campaigns > 0 ? row.leads : "—"}
                    </td>
                    <td className="py-3 text-right font-mono tabular-nums text-slate-200">
                      {row.cpl > 0 ? formatCurrency(row.cpl) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
