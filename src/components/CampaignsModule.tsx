import React, { useMemo, useState } from "react";
import { Edit3, Eye, Plus, Search, ShieldCheck, Trash2 } from "lucide-react";
import type {
  ApprovalItem,
  Campaign,
  CampaignPlatform,
  CampaignStatus,
  Client,
} from "../types/domain";
import {
  calculateBudgetDelta,
  calculateCPL,
  formatCurrency,
  validateCampaignForm,
} from "../utils/agencyMetrics";
import {
  ApprovalNotice,
  DemoDataNote,
  EmptyState,
  InputField,
  ModalShell,
  SectionHeading,
  StatusText,
  fieldClass,
  primaryBtnClass,
  secondaryBtnClass,
} from "./ui/Primitives";

interface CampaignsModuleProps {
  campaigns: Campaign[];
  clients: Client[];
  approvals: ApprovalItem[];
  isLiveSupabase?: boolean;
  onCreateCampaign: (
    campaign: Omit<Campaign, "id" | "lastModifiedAt" | "spend" | "leads" | "clicks" | "impressions">
  ) => Promise<boolean> | void;
  onUpdateCampaign: (
    campaignId: string,
    patch: Partial<Omit<Campaign, "id" | "lastModifiedAt">>
  ) => Promise<boolean> | void;
  onDeleteCampaign: (campaignId: string) => Promise<boolean> | void;
  onQueueBudgetApproval: (campaignId: string, newBudget: number, note: string) => Promise<boolean> | void;
  onQueueStatusApproval: (campaignId: string, newStatus: CampaignStatus, note: string) => Promise<boolean> | void;
}

const PLATFORMS: CampaignPlatform[] = ["Meta Ads", "Google Ads", "LinkedIn Ads", "TikTok Ads"];
const STATUSES: CampaignStatus[] = ["Active", "Paused", "Draft", "Pending Approval"];

export function CampaignsModule({
  campaigns,
  clients,
  approvals,
  isLiveSupabase = false,
  onCreateCampaign,
  onUpdateCampaign,
  onDeleteCampaign,
  onQueueBudgetApproval,
  onQueueStatusApproval,
}: CampaignsModuleProps) {
  const [search, setSearch] = useState("");
  const [platformFilter, setPlatformFilter] = useState<CampaignPlatform | "All">("All");
  const [statusFilter, setStatusFilter] = useState<CampaignStatus | "All">("All");
  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [detailTarget, setDetailTarget] = useState<Campaign | null>(null);
  const [editTarget, setEditTarget] = useState<Campaign | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Campaign | null>(null);

  const [editForm, setEditForm] = useState({
    name: "",
    platform: "Meta Ads" as CampaignPlatform,
    objective: "",
    startDate: "",
    spend: "0",
    leads: "0",
    clicks: "0",
    impressions: "0",
  });

  // Approval Queue request modals
  const [budgetTarget, setBudgetTarget] = useState<Campaign | null>(null);
  const [proposedBudget, setProposedBudget] = useState("");
  const [budgetNote, setBudgetNote] = useState("");

  const [launchTarget, setLaunchTarget] = useState<{ campaign: Campaign; nextStatus: CampaignStatus } | null>(null);
  const [launchNote, setLaunchNote] = useState("");

  const [newCmp, setNewCmp] = useState({
    name: "",
    clientId: clients[0]?.id ?? "",
    platform: "Meta Ads" as CampaignPlatform,
    objective: "Lead Generation",
    budget: "5000",
    startDate: new Date().toISOString().slice(0, 10),
  });
  const [formErrors, setFormErrors] = useState<Partial<Record<"name" | "clientId" | "budget", string>>>({});

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return campaigns.filter((c) => {
      if (platformFilter !== "All" && c.platform !== platformFilter) return false;
      if (statusFilter !== "All" && c.status !== statusFilter) return false;
      if (q) {
        const clientName = clients.find((cl) => cl.id === c.clientId)?.companyName ?? "";
        if (!`${c.name} ${clientName} ${c.platform}`.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [campaigns, clients, search, platformFilter, statusFilter]);

  const totals = useMemo(() => {
    const budget = filtered.reduce((s, c) => s + c.budget, 0);
    const spend = filtered.reduce((s, c) => s + c.spend, 0);
    const leads = filtered.reduce((s, c) => s + c.leads, 0);
    return { budget, spend, leads, cpl: calculateCPL(spend, leads) };
  }, [filtered]);

  const budgetDelta = budgetTarget
    ? calculateBudgetDelta(budgetTarget.budget, Number(proposedBudget) || 0)
    : null;

  const openEditModal = (cmp: Campaign) => {
    setEditTarget(cmp);
    setEditForm({
      name: cmp.name,
      platform: cmp.platform,
      objective: cmp.objective,
      startDate: cmp.startDate,
      spend: String(cmp.spend),
      leads: String(cmp.leads),
      clicks: String(cmp.clicks),
      impressions: String(cmp.impressions),
    });
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericBudget = Number(newCmp.budget);
    const validation = validateCampaignForm({
      name: newCmp.name,
      clientId: newCmp.clientId || clients[0]?.id || "",
      budget: numericBudget,
    });
    if (!validation.valid) {
      setFormErrors(validation.errors);
      return;
    }
    setFormErrors({});
    setSaving(true);
    try {
      const ok = await onCreateCampaign({
        name: newCmp.name.trim(),
        clientId: newCmp.clientId || clients[0]?.id || "",
        platform: newCmp.platform,
        objective: newCmp.objective.trim() || "Lead Generation",
        budget: numericBudget,
        status: "Pending Approval",
        startDate: newCmp.startDate,
      });
      if (ok !== false) {
        setNewCmp({
          name: "",
          clientId: clients[0]?.id ?? "",
          platform: "Meta Ads",
          objective: "Lead Generation",
          budget: "5000",
          startDate: new Date().toISOString().slice(0, 10),
        });
        setCreateOpen(false);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget || editForm.name.trim().length < 3) return;
    setSaving(true);
    try {
      const ok = await onUpdateCampaign(editTarget.id, {
        name: editForm.name.trim(),
        platform: editForm.platform,
        objective: editForm.objective.trim(),
        startDate: editForm.startDate,
        spend: Math.max(0, Number(editForm.spend) || 0),
        leads: Math.max(0, Math.floor(Number(editForm.leads) || 0)),
        clicks: Math.max(0, Math.floor(Number(editForm.clicks) || 0)),
        impressions: Math.max(0, Math.floor(Number(editForm.impressions) || 0)),
      });
      if (ok !== false) setEditTarget(null);
    } finally {
      setSaving(false);
    }
  };

  const detailApprovals = detailTarget
    ? approvals.filter(
        (a) =>
          a.targetId === detailTarget.id ||
          a.title.toLowerCase().includes(detailTarget.name.toLowerCase())
      )
    : [];

  return (
    <div>
      <SectionHeading
        title="Campaign Management"
        description="Manage campaign details and manually logged metrics. Every launch, pause, or budget change routes through the Approval Queue."
        action={
          <button
            type="button"
            disabled={clients.length === 0}
            onClick={() => {
              setNewCmp((prev) => ({ ...prev, clientId: prev.clientId || clients[0]?.id || "" }));
              setCreateOpen(true);
            }}
            className={primaryBtnClass}
          >
            <Plus className="w-4 h-4" />
            New Campaign Draft
          </button>
        }
      />

      <DemoDataNote
        text={
          isLiveSupabase
            ? "Ad platform APIs (Meta, Google, LinkedIn, TikTok) are NOT connected. Spend, leads, clicks, and impressions reflect manually entered records saved in Supabase — never live ad-platform telemetry."
            : "Meta Ads, Google Ads, LinkedIn Ads, and TikTok Ads are not connected. Campaigns show demo metrics; approved launches and budget changes update the local ledger only."
        }
      />

      {/* Summary strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
        <div className="rounded-xl bg-[#0C1324] border border-slate-800/80 px-4 py-3.5">
          <span className="text-xs text-slate-400">Total Planned Budget</span>
          <div className="text-lg font-semibold font-mono tabular-nums text-slate-100 mt-1">
            {formatCurrency(totals.budget)}
          </div>
        </div>
        <div className="rounded-xl bg-[#0C1324] border border-slate-800/80 px-4 py-3.5">
          <span className="text-xs text-slate-400">Logged Spend</span>
          <div className="text-lg font-semibold font-mono tabular-nums text-slate-100 mt-1">
            {formatCurrency(totals.spend)}
          </div>
        </div>
        <div className="rounded-xl bg-[#0C1324] border border-slate-800/80 px-4 py-3.5">
          <span className="text-xs text-slate-400">Logged Leads</span>
          <div className="text-lg font-semibold font-mono tabular-nums text-cyan-400 mt-1">
            {totals.leads.toLocaleString()}
          </div>
        </div>
        <div className="rounded-xl bg-[#0C1324] border border-slate-800/80 px-4 py-3.5">
          <span className="text-xs text-slate-400">Avg. Cost Per Lead</span>
          <div className="text-lg font-semibold font-mono tabular-nums text-slate-100 mt-1">
            {totals.cpl > 0 ? formatCurrency(totals.cpl) : "—"}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-2.5 mb-5">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search campaign or client"
            aria-label="Search campaigns"
            className={`${fieldClass} pl-9`}
          />
        </div>
        <select
          value={platformFilter}
          onChange={(e) => setPlatformFilter(e.target.value as CampaignPlatform | "All")}
          aria-label="Filter campaigns by platform"
          className={`${fieldClass} sm:w-44`}
        >
          <option value="All">All Platforms</option>
          {PLATFORMS.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as CampaignStatus | "All")}
          aria-label="Filter campaigns by status"
          className={`${fieldClass} sm:w-48`}
        >
          <option value="All">All Statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No campaigns found"
          description={
            clients.length === 0
              ? "Add a client account first before drafting a campaign."
              : "Clear filters or create a new campaign draft for approval."
          }
        />
      ) : (
        <div className="rounded-xl border border-slate-800 bg-[#0C1324] overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="border-b border-slate-800 text-xs text-slate-400">
              <tr>
                <th className="px-4 py-3 font-medium">Campaign</th>
                <th className="px-4 py-3 font-medium">Platform</th>
                <th className="px-4 py-3 font-medium text-right">Budget</th>
                <th className="px-4 py-3 font-medium text-right">Spend</th>
                <th className="px-4 py-3 font-medium text-right">Leads</th>
                <th className="px-4 py-3 font-medium text-right">CPL</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {filtered.map((cmp) => {
                const clientName = clients.find((c) => c.id === cmp.clientId)?.companyName ?? "Unknown";
                const cpl = calculateCPL(cmp.spend, cmp.leads);
                return (
                  <tr key={cmp.id} className="hover:bg-slate-800/30 transition-colors">
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-100">{cmp.name}</div>
                      <div className="text-xs text-slate-400">
                        {clientName} · {cmp.objective}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-300 whitespace-nowrap">{cmp.platform}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-200 whitespace-nowrap">
                      {formatCurrency(cmp.budget)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                      {formatCurrency(cmp.spend)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-cyan-400 whitespace-nowrap">
                      {cmp.leads}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-200 whitespace-nowrap">
                      {cpl > 0 ? formatCurrency(cpl) : "—"}
                    </td>
                    <td className="px-4 py-3">
                      <StatusText status={cmp.status} />
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2.5 text-xs">
                        <button
                          type="button"
                          onClick={() => setDetailTarget(cmp)}
                          className="text-slate-300 hover:text-white cursor-pointer"
                          title="Details & Approval History"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(cmp)}
                          className="text-slate-300 hover:text-cyan-300 cursor-pointer"
                          title="Edit Details & Metrics"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setBudgetTarget(cmp);
                            setProposedBudget(String(cmp.budget));
                            setBudgetNote("");
                          }}
                          className="text-cyan-400 hover:text-cyan-300 font-medium cursor-pointer"
                        >
                          Budget
                        </button>
                        {cmp.status === "Active" ? (
                          <button
                            type="button"
                            onClick={() => {
                              setLaunchTarget({ campaign: cmp, nextStatus: "Paused" });
                              setLaunchNote("");
                            }}
                            className="text-amber-300 hover:text-amber-200 cursor-pointer"
                          >
                            Pause
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setLaunchTarget({ campaign: cmp, nextStatus: "Active" });
                              setLaunchNote("");
                            }}
                            className="text-emerald-400 hover:text-emerald-300 font-medium cursor-pointer"
                          >
                            Launch
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(cmp)}
                          className="text-slate-400 hover:text-rose-400 cursor-pointer"
                          title="Delete campaign"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Campaign Details & Approval History Modal */}
      <ModalShell
        open={Boolean(detailTarget)}
        onClose={() => setDetailTarget(null)}
        title={detailTarget?.name ?? "Campaign Details"}
        subtitle={
          detailTarget
            ? `${detailTarget.platform} · Start ${detailTarget.startDate} · Last modified ${detailTarget.lastModifiedAt}`
            : ""
        }
        maxWidth="max-w-xl"
      >
        {detailTarget && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-lg bg-[#060B16] border border-slate-800 p-3">
                <span className="text-slate-500 block">Spend (Manual)</span>
                <span className="font-mono text-sm text-white mt-1 block">
                  {formatCurrency(detailTarget.spend)}
                </span>
              </div>
              <div className="rounded-lg bg-[#060B16] border border-slate-800 p-3">
                <span className="text-slate-500 block">Leads (Manual)</span>
                <span className="font-mono text-sm text-cyan-400 mt-1 block">{detailTarget.leads}</span>
              </div>
              <div className="rounded-lg bg-[#060B16] border border-slate-800 p-3">
                <span className="text-slate-500 block">Clicks</span>
                <span className="font-mono text-sm text-white mt-1 block">
                  {detailTarget.clicks.toLocaleString()}
                </span>
              </div>
              <div className="rounded-lg bg-[#060B16] border border-slate-800 p-3">
                <span className="text-slate-500 block">CTR</span>
                <span className="font-mono text-sm text-emerald-400 mt-1 block">
                  {detailTarget.impressions > 0
                    ? `${((detailTarget.clicks / detailTarget.impressions) * 100).toFixed(2)}%`
                    : "—"}
                </span>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-800">
              <h3 className="text-xs font-semibold text-slate-200 mb-2">
                Approval History ({detailApprovals.length})
              </h3>
              {detailApprovals.length === 0 ? (
                <p className="text-slate-500">No approval records linked to this campaign yet.</p>
              ) : (
                <div className="divide-y divide-slate-800/80">
                  {detailApprovals.map((apr) => (
                    <div key={apr.id} className="py-2.5 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-200">{apr.title}</span>
                        <StatusText status={apr.status} />
                      </div>
                      <p className="text-slate-400">{apr.summary}</p>
                      <p className="text-[11px] font-mono text-slate-500">
                        Requested {apr.requestedAt}
                        {apr.reviewedAt ? ` · Reviewed ${apr.reviewedAt} by ${apr.reviewedBy}` : ""}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </ModalShell>

      {/* Edit Campaign Details & Manual Metrics Modal */}
      <ModalShell
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title="Edit Campaign & Manual Metrics"
        subtitle="Budget and launch/pause status changes always require the Approval Queue."
        maxWidth="max-w-xl"
      >
        {editTarget && (
          <form onSubmit={handleSaveEdit} className="space-y-4">
            <InputField label="Campaign Name">
              <input
                type="text"
                value={editForm.name}
                onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                className={fieldClass}
              />
            </InputField>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <InputField label="Platform">
                <select
                  value={editForm.platform}
                  onChange={(e) =>
                    setEditForm({ ...editForm, platform: e.target.value as CampaignPlatform })
                  }
                  className={fieldClass}
                >
                  {PLATFORMS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </InputField>
              <InputField label="Start Date">
                <input
                  type="date"
                  value={editForm.startDate}
                  onChange={(e) => setEditForm({ ...editForm, startDate: e.target.value })}
                  className={fieldClass}
                />
              </InputField>
            </div>
            <InputField label="Objective">
              <input
                type="text"
                value={editForm.objective}
                onChange={(e) => setEditForm({ ...editForm, objective: e.target.value })}
                className={fieldClass}
              />
            </InputField>

            <div className="pt-3 border-t border-slate-800 space-y-3">
              <p className="text-xs font-medium text-amber-300">
                Manual Metrics Entry (ad platform API not connected)
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <InputField label="Spend ($)">
                  <input
                    type="number"
                    min={0}
                    value={editForm.spend}
                    onChange={(e) => setEditForm({ ...editForm, spend: e.target.value })}
                    className={fieldClass}
                  />
                </InputField>
                <InputField label="Leads">
                  <input
                    type="number"
                    min={0}
                    value={editForm.leads}
                    onChange={(e) => setEditForm({ ...editForm, leads: e.target.value })}
                    className={fieldClass}
                  />
                </InputField>
                <InputField label="Clicks">
                  <input
                    type="number"
                    min={0}
                    value={editForm.clicks}
                    onChange={(e) => setEditForm({ ...editForm, clicks: e.target.value })}
                    className={fieldClass}
                  />
                </InputField>
                <InputField label="Impressions">
                  <input
                    type="number"
                    min={0}
                    value={editForm.impressions}
                    onChange={(e) => setEditForm({ ...editForm, impressions: e.target.value })}
                    className={fieldClass}
                  />
                </InputField>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button type="button" onClick={() => setEditTarget(null)} className={secondaryBtnClass}>
                Cancel
              </button>
              <button type="submit" disabled={saving} className={primaryBtnClass}>
                {saving ? "Saving..." : "Save Campaign"}
              </button>
            </div>
          </form>
        )}
      </ModalShell>

      {/* Queue Budget Change Approval Modal */}
      <ModalShell
        open={Boolean(budgetTarget)}
        onClose={() => setBudgetTarget(null)}
        title="Queue Budget Change for Approval"
        subtitle={budgetTarget?.name ?? ""}
      >
        {budgetTarget && (
          <div className="space-y-4">
            <ApprovalNotice
              text="All budget edits are queued in the Human Approval Queue on the Dashboard and only apply once explicitly approved there."
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-stretch">
              <div className="rounded-lg bg-[#060B16] border border-slate-800 p-3.5">
                <span className="text-xs text-slate-400">Current Budget</span>
                <div className="text-lg font-mono tabular-nums font-semibold text-slate-100 mt-1.5">
                  {formatCurrency(budgetTarget.budget)}
                </div>
              </div>
              <div className="rounded-lg bg-[#060B16] border border-slate-800 p-3.5">
                <label htmlFor="proposed-budget-input" className="text-xs text-slate-400">
                  Proposed Budget (USD)
                </label>
                <input
                  id="proposed-budget-input"
                  type="number"
                  min={100}
                  value={proposedBudget}
                  onChange={(e) => setProposedBudget(e.target.value)}
                  className="mt-1.5 w-full rounded-md bg-[#0B1221] border border-slate-700 px-2.5 py-1.5 text-sm font-mono tabular-nums text-slate-100"
                />
              </div>
            </div>
            {budgetDelta && budgetDelta.direction !== "unchanged" && (
              <p className="text-xs text-slate-300 font-mono tabular-nums">
                Change: {budgetDelta.direction === "increase" ? "+" : ""}
                {formatCurrency(budgetDelta.absolute)} ({budgetDelta.direction === "increase" ? "+" : ""}
                {budgetDelta.percent}%)
              </p>
            )}
            <InputField label="Reason / Note for Reviewer">
              <input
                type="text"
                value={budgetNote}
                onChange={(e) => setBudgetNote(e.target.value)}
                placeholder="Client approved budget increase on weekly sync"
                className={fieldClass}
              />
            </InputField>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button type="button" onClick={() => setBudgetTarget(null)} className={secondaryBtnClass}>
                Cancel
              </button>
              <button
                type="button"
                disabled={saving || (Number(proposedBudget) || 0) < 100}
                onClick={async () => {
                  setSaving(true);
                  try {
                    const ok = await onQueueBudgetApproval(
                      budgetTarget.id,
                      Number(proposedBudget),
                      budgetNote
                    );
                    if (ok !== false) setBudgetTarget(null);
                  } finally {
                    setSaving(false);
                  }
                }}
                className={primaryBtnClass}
              >
                <ShieldCheck className="w-4 h-4" />
                Submit to Approval Queue
              </button>
            </div>
          </div>
        )}
      </ModalShell>

      {/* Queue Launch / Pause Approval Modal */}
      <ModalShell
        open={Boolean(launchTarget)}
        onClose={() => setLaunchTarget(null)}
        title={
          launchTarget?.nextStatus === "Active"
            ? "Queue Campaign Launch Approval"
            : "Queue Campaign Pause Approval"
        }
        subtitle={launchTarget?.campaign.name ?? ""}
      >
        {launchTarget && (
          <div className="space-y-4">
            <ApprovalNotice
              text={`${launchTarget.campaign.platform} is Not Connected. This request is logged in the Approval Queue; once approved, only the internal status updates.`}
            />
            <p className="text-sm text-slate-300">
              Request status change from{" "}
              <strong className="text-slate-100">{launchTarget.campaign.status}</strong> to{" "}
              <strong className="text-cyan-300">{launchTarget.nextStatus}</strong> (Budget:{" "}
              <span className="font-mono">{formatCurrency(launchTarget.campaign.budget)}</span>).
            </p>
            <InputField label="Note for Reviewer">
              <input
                type="text"
                value={launchNote}
                onChange={(e) => setLaunchNote(e.target.value)}
                placeholder="Creative and targeting checked"
                className={fieldClass}
              />
            </InputField>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button type="button" onClick={() => setLaunchTarget(null)} className={secondaryBtnClass}>
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  setSaving(true);
                  try {
                    const ok = await onQueueStatusApproval(
                      launchTarget.campaign.id,
                      launchTarget.nextStatus,
                      launchNote
                    );
                    if (ok !== false) setLaunchTarget(null);
                  } finally {
                    setSaving(false);
                  }
                }}
                className={primaryBtnClass}
              >
                <ShieldCheck className="w-4 h-4" />
                Submit to Approval Queue
              </button>
            </div>
          </div>
        )}
      </ModalShell>

      {/* Delete Campaign Modal */}
      <ModalShell
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Campaign"
        subtitle="Removes this campaign record permanently."
      >
        {deleteTarget && (
          <div className="space-y-4">
            <p className="text-sm text-slate-300">
              Delete <strong className="text-white">{deleteTarget.name}</strong>? Approval history entries will remain logged.
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button type="button" onClick={() => setDeleteTarget(null)} className={secondaryBtnClass}>
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  setSaving(true);
                  try {
                    const ok = await onDeleteCampaign(deleteTarget.id);
                    if (ok !== false) setDeleteTarget(null);
                  } finally {
                    setSaving(false);
                  }
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-500 px-4 py-2 text-sm font-medium text-white cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" />
                {saving ? "Deleting..." : "Confirm Delete"}
              </button>
            </div>
          </div>
        )}
      </ModalShell>

      {/* New Campaign Draft Modal */}
      <ModalShell
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Campaign Draft"
        subtitle="New campaigns start as Pending Approval and are added to the Approval Queue."
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <InputField label="Campaign Name" error={formErrors.name}>
            <input
              type="text"
              value={newCmp.name}
              onChange={(e) => setNewCmp({ ...newCmp, name: e.target.value })}
              placeholder="Q1 Lead Gen — Retargeting"
              className={fieldClass}
            />
          </InputField>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <InputField label="Client Account" error={formErrors.clientId}>
              <select
                value={newCmp.clientId}
                onChange={(e) => setNewCmp({ ...newCmp, clientId: e.target.value })}
                className={fieldClass}
              >
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.companyName}
                  </option>
                ))}
              </select>
            </InputField>
            <InputField label="Platform">
              <select
                value={newCmp.platform}
                onChange={(e) => setNewCmp({ ...newCmp, platform: e.target.value as CampaignPlatform })}
                className={fieldClass}
              >
                {PLATFORMS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </InputField>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <InputField label="Monthly Budget (USD)" error={formErrors.budget}>
              <input
                type="number"
                min={100}
                value={newCmp.budget}
                onChange={(e) => setNewCmp({ ...newCmp, budget: e.target.value })}
                className={fieldClass}
              />
            </InputField>
            <InputField label="Planned Start Date">
              <input
                type="date"
                value={newCmp.startDate}
                onChange={(e) => setNewCmp({ ...newCmp, startDate: e.target.value })}
                className={fieldClass}
              />
            </InputField>
          </div>
          <InputField label="Objective">
            <input
              type="text"
              value={newCmp.objective}
              onChange={(e) => setNewCmp({ ...newCmp, objective: e.target.value })}
              className={fieldClass}
            />
          </InputField>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
            <button type="button" onClick={() => setCreateOpen(false)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={primaryBtnClass}>
              {saving ? "Queuing..." : "Queue for Approval"}
            </button>
          </div>
        </form>
      </ModalShell>
    </div>
  );
}
