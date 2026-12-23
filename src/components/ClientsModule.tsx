import React, { useEffect, useMemo, useState } from "react";
import { ExternalLink, Link2, Plus, Search, Trash2, FilePlus2 } from "lucide-react";
import type {
  ActivityItem,
  Campaign,
  Client,
  ClientReport,
  ClientStatus,
  Invoice,
  Proposal,
  ServiceRequest,
  ServiceRequestStatus,
} from "../types/domain";
import type { ProfileRow } from "../lib/supabase/database.types";
import { calculateTotalLineItems, formatCurrency } from "../utils/agencyMetrics";
import { getClientDependencyCounts } from "../utils/phase3";
import {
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

interface ClientsModuleProps {
  clients: Client[];
  campaigns: Campaign[];
  proposals: Proposal[];
  invoices: Invoice[];
  serviceRequests: ServiceRequest[];
  clientReports: ClientReport[];
  activities: ActivityItem[];
  profiles: ProfileRow[];
  isLiveSupabase?: boolean;
  onAddClient: (client: Omit<Client, "id" | "joinedDate">) => Promise<boolean> | void;
  onUpdateClient: (clientId: string, patch: Partial<Client>) => Promise<boolean> | void;
  onDeleteClient: (clientId: string) => Promise<boolean> | void;
  onLinkProfile?: (profileId: string, clientId: string | null) => Promise<boolean> | void;
  onUpdateServiceRequestStatus?: (id: string, status: ServiceRequestStatus) => Promise<boolean> | void;
  onCreateReport?: (report: Omit<ClientReport, "id">) => Promise<boolean> | void;
  onDeleteReport?: (id: string) => Promise<boolean> | void;
  onViewInPortal: (clientId: string) => void;
}

const CLIENT_STATUSES: ClientStatus[] = ["Active", "Onboarding", "Paused", "At Risk"];
type ProfileTab = "overview" | "proposals" | "invoices" | "requests" | "reports" | "activity";

export function ClientsModule({
  clients,
  campaigns,
  proposals,
  invoices,
  serviceRequests,
  clientReports,
  activities,
  profiles,
  isLiveSupabase = false,
  onAddClient,
  onUpdateClient,
  onDeleteClient,
  onLinkProfile,
  onUpdateServiceRequestStatus,
  onCreateReport,
  onDeleteReport,
  onViewInPortal,
}: ClientsModuleProps) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<ClientStatus | "All">("All");
  const [selectedId, setSelectedId] = useState<string>(clients[0]?.id ?? "");
  const [tab, setTab] = useState<ProfileTab>("overview");
  const [createOpen, setCreateOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [editError, setEditError] = useState("");
  const [editForm, setEditForm] = useState({
    companyName: "",
    primaryContact: "",
    email: "",
    phone: "",
    industry: "",
    website: "",
    servicesText: "",
    monthlyRetainer: "0",
    accountManager: "",
    status: "Active" as ClientStatus,
    notes: "",
  });

  const [form, setForm] = useState({
    companyName: "",
    primaryContact: "",
    email: "",
    phone: "",
    industry: "",
    website: "",
    servicesText: "Meta Ads, Google Search",
    monthlyRetainer: "5000",
    accountManager: "Agency Admin",
    status: "Onboarding" as ClientStatus,
    notes: "",
  });
  const [formError, setFormError] = useState("");

  const [reportForm, setReportForm] = useState({
    period: "December 2026",
    summary: "",
    totalSpend: "0",
    totalLeads: "0",
    roasEstimate: "Not Tracked",
    highlightsText: "",
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clients.filter((c) => {
      if (statusFilter !== "All" && c.status !== statusFilter) return false;
      if (q) {
        const hay = `${c.companyName} ${c.primaryContact} ${c.industry} ${c.email}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [clients, search, statusFilter]);

  const selected = clients.find((c) => c.id === selectedId) ?? filtered[0] ?? null;

  useEffect(() => {
    if (!selected) return;
    setEditError("");
    setEditForm({
      companyName: selected.companyName,
      primaryContact: selected.primaryContact,
      email: selected.email,
      phone: selected.phone,
      industry: selected.industry,
      website: selected.website,
      servicesText: selected.services.join(", "),
      monthlyRetainer: String(selected.monthlyRetainer),
      accountManager: selected.accountManager,
      status: selected.status,
      notes: selected.notes,
    });
  }, [selected?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const selectedCampaigns = selected ? campaigns.filter((c) => c.clientId === selected.id) : [];
  const selectedProposals = selected ? proposals.filter((p) => p.clientId === selected.id) : [];
  const selectedInvoices = selected ? invoices.filter((i) => i.clientId === selected.id) : [];
  const selectedRequests = selected ? serviceRequests.filter((r) => r.clientId === selected.id) : [];
  const selectedReports = selected ? clientReports.filter((r) => r.clientId === selected.id) : [];
  const selectedActivities = selected
    ? activities.filter((a) =>
        a.summary.toLowerCase().includes(selected.companyName.toLowerCase()) ||
        selectedInvoices.some((i) => a.summary.includes(i.number)) ||
        selectedProposals.some((p) => a.summary.includes(p.number))
      )
    : [];
  const linkedProfiles = selected ? profiles.filter((p) => p.client_id === selected.id) : [];
  const availableClientProfiles = profiles.filter((p) => p.role === "client");
  const depCounts = selected
    ? getClientDependencyCounts(selected.id, {
        campaigns,
        proposals,
        invoices,
        serviceRequests,
        clientReports,
      })
    : null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.companyName.trim() || !form.primaryContact.trim() || !form.email.includes("@")) {
      setFormError("Company name, primary contact, and valid email are required.");
      return;
    }
    setFormError("");
    setSaving(true);
    try {
      const ok = await onAddClient({
        companyName: form.companyName.trim(),
        primaryContact: form.primaryContact.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        industry: form.industry.trim() || "General Business",
        website: form.website.trim(),
        services: form.servicesText
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        monthlyRetainer: Math.max(0, Number(form.monthlyRetainer) || 0),
        accountManager: form.accountManager.trim() || "Unassigned",
        status: form.status,
        notes: form.notes.trim(),
      });
      if (ok !== false) {
        setForm({
          companyName: "",
          primaryContact: "",
          email: "",
          phone: "",
          industry: "",
          website: "",
          servicesText: "Meta Ads, Google Search",
          monthlyRetainer: "5000",
          accountManager: "Agency Admin",
          status: "Onboarding",
          notes: "",
        });
        setCreateOpen(false);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    if (!editForm.companyName.trim() || !editForm.primaryContact.trim() || !editForm.email.includes("@")) {
      setEditError("Company name, primary contact, and a valid email address are required.");
      return;
    }
    setEditError("");
    setSaving(true);
    try {
      await onUpdateClient(selected.id, {
        companyName: editForm.companyName.trim(),
        primaryContact: editForm.primaryContact.trim(),
        email: editForm.email.trim(),
        phone: editForm.phone.trim(),
        industry: editForm.industry.trim() || "General Business",
        website: editForm.website.trim(),
        services: editForm.servicesText
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        monthlyRetainer: Math.max(0, Number(editForm.monthlyRetainer) || 0),
        accountManager: editForm.accountManager.trim() || "Unassigned",
        status: editForm.status,
        notes: editForm.notes.trim(),
      });
    } finally {
      setSaving(false);
    }
  };

  const handlePublishReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !onCreateReport) return;
    const spend = Math.max(0, Number(reportForm.totalSpend) || 0);
    const leads = Math.max(0, Math.floor(Number(reportForm.totalLeads) || 0));
    const avgCpl = leads > 0 ? Math.round((spend / leads) * 100) / 100 : 0;
    setSaving(true);
    try {
      const ok = await onCreateReport({
        clientId: selected.id,
        period: reportForm.period.trim() || "Monthly Report",
        summary: reportForm.summary.trim() || "Monthly performance summary published by agency.",
        totalSpend: spend,
        totalLeads: leads,
        avgCpl,
        roasEstimate: reportForm.roasEstimate.trim() || "Not Tracked",
        highlights: reportForm.highlightsText
          .split("\n")
          .map((h) => h.trim())
          .filter(Boolean),
        publishedAt: new Date().toISOString().slice(0, 10),
      });
      if (ok !== false) {
        setReportOpen(false);
        setReportForm({
          period: "December 2026",
          summary: "",
          totalSpend: "0",
          totalLeads: "0",
          roasEstimate: "Not Tracked",
          highlightsText: "",
        });
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <SectionHeading
        title="Client Management"
        description="Manage client profiles, Supabase user links, proposals, invoices, service requests, reports, and activity history."
        action={
          <button type="button" onClick={() => setCreateOpen(true)} className={primaryBtnClass}>
            <Plus className="w-4 h-4" />
            Add Client
          </button>
        }
      />

      {!isLiveSupabase && <DemoDataNote />}

      <div className="flex flex-col sm:flex-row gap-2.5 mb-5">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search clients or industry"
            aria-label="Search clients"
            className={`${fieldClass} pl-9`}
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as ClientStatus | "All")}
          aria-label="Filter clients by status"
          className={`${fieldClass} sm:w-44`}
        >
          <option value="All">All Statuses</option>
          {CLIENT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No clients found"
          description="Adjust your search filter, convert a CRM lead, or add a new client account."
          action={
            <button type="button" onClick={() => setCreateOpen(true)} className={primaryBtnClass}>
              <Plus className="w-4 h-4" />
              Add Client
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Client List */}
          <div className="lg:col-span-4 rounded-xl border border-slate-800 bg-[#0C1324] divide-y divide-slate-800/80 overflow-hidden">
            {filtered.map((client) => {
              const active = selected?.id === client.id;
              return (
                <button
                  key={client.id}
                  type="button"
                  onClick={() => setSelectedId(client.id)}
                  className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                    active ? "bg-blue-600/15" : "hover:bg-slate-800/40"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-100 truncate">
                        {client.companyName}
                      </p>
                      <p className="text-xs text-slate-400 truncate mt-0.5">
                        {client.primaryContact} · {client.industry}
                      </p>
                    </div>
                    <StatusText status={client.status} />
                  </div>
                  <div className="mt-2 flex items-center justify-between text-xs text-slate-400">
                    <span className="truncate">{client.services.join(" · ") || "No services"}</span>
                    <span className="font-mono tabular-nums text-slate-200 shrink-0 ml-2">
                      {formatCurrency(client.monthlyRetainer)}/mo
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Selected Profile Panel */}
          {selected && (
            <div className="lg:col-span-8 rounded-xl border border-slate-800 bg-[#0C1324] p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-slate-800">
                <div>
                  <h2 className="text-xl font-semibold text-slate-50 font-display">
                    {selected.companyName}
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">
                    {selected.industry} · Joined {selected.joinedDate} · Manager: {selected.accountManager}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onViewInPortal(selected.id)}
                    className={secondaryBtnClass}
                  >
                    Open Portal
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 px-3 py-2 text-xs font-medium text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                </div>
              </div>

              {/* Tabs */}
              <div className="flex flex-wrap gap-1 p-1 rounded-lg bg-[#060B16] border border-slate-800 w-fit">
                {(
                  [
                    ["overview", "Profile"],
                    ["proposals", `Proposals (${selectedProposals.length})`],
                    ["invoices", `Invoices (${selectedInvoices.length})`],
                    ["requests", `Requests (${selectedRequests.length})`],
                    ["reports", `Reports (${selectedReports.length})`],
                    ["activity", `Activity (${selectedActivities.length})`],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setTab(id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                      tab === id ? "bg-blue-600 text-white" : "text-slate-400 hover:text-slate-100"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {tab === "overview" && (
                <form onSubmit={handleSaveProfile} className="space-y-4">
                  {editError && <p className="text-xs text-rose-400">{editError}</p>}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <InputField label="Company Name">
                      <input
                        type="text"
                        value={editForm.companyName}
                        onChange={(e) => setEditForm({ ...editForm, companyName: e.target.value })}
                        className={fieldClass}
                      />
                    </InputField>
                    <InputField label="Primary Contact">
                      <input
                        type="text"
                        value={editForm.primaryContact}
                        onChange={(e) => setEditForm({ ...editForm, primaryContact: e.target.value })}
                        className={fieldClass}
                      />
                    </InputField>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <InputField label="Email">
                      <input
                        type="email"
                        value={editForm.email}
                        onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                        className={fieldClass}
                      />
                    </InputField>
                    <InputField label="Phone">
                      <input
                        type="text"
                        value={editForm.phone}
                        onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                        className={fieldClass}
                      />
                    </InputField>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <InputField label="Industry">
                      <input
                        type="text"
                        value={editForm.industry}
                        onChange={(e) => setEditForm({ ...editForm, industry: e.target.value })}
                        className={fieldClass}
                      />
                    </InputField>
                    <InputField label="Website">
                      <input
                        type="text"
                        value={editForm.website}
                        onChange={(e) => setEditForm({ ...editForm, website: e.target.value })}
                        placeholder="https://example.com"
                        className={fieldClass}
                      />
                    </InputField>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <InputField label="Account Status">
                      <select
                        value={editForm.status}
                        onChange={(e) => setEditForm({ ...editForm, status: e.target.value as ClientStatus })}
                        className={fieldClass}
                      >
                        {CLIENT_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </InputField>
                    <InputField label="Monthly Retainer ($)">
                      <input
                        type="number"
                        min={0}
                        value={editForm.monthlyRetainer}
                        onChange={(e) => setEditForm({ ...editForm, monthlyRetainer: e.target.value })}
                        className={fieldClass}
                      />
                    </InputField>
                    <InputField label="Account Manager">
                      <input
                        type="text"
                        value={editForm.accountManager}
                        onChange={(e) => setEditForm({ ...editForm, accountManager: e.target.value })}
                        className={fieldClass}
                      />
                    </InputField>
                  </div>
                  <InputField label="Services (comma-separated)">
                    <input
                      type="text"
                      value={editForm.servicesText}
                      onChange={(e) => setEditForm({ ...editForm, servicesText: e.target.value })}
                      className={fieldClass}
                    />
                  </InputField>
                  <InputField label="Account Notes">
                    <textarea
                      rows={3}
                      value={editForm.notes}
                      onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
                      className={fieldClass}
                    />
                  </InputField>

                  <div className="flex justify-end">
                    <button type="submit" disabled={saving} className={primaryBtnClass}>
                      {saving ? "Saving..." : "Save Profile Changes"}
                    </button>
                  </div>

                  {/* Supabase Profile Linking */}
                  {isLiveSupabase && onLinkProfile && (
                    <div className="pt-4 border-t border-slate-800 space-y-2.5">
                      <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                        <Link2 className="w-3.5 h-3.5 text-cyan-400" />
                        Linked Client Login Profiles ({linkedProfiles.length})
                      </div>
                      {availableClientProfiles.length === 0 ? (
                        <p className="text-xs text-slate-500">
                          No Supabase users with the &apos;client&apos; role yet. Once a client signs up, link their account here so RLS restricts them strictly to {selected.companyName}.
                        </p>
                      ) : (
                        <div className="divide-y divide-slate-800/80 text-xs">
                          {availableClientProfiles.map((prof) => {
                            const isLinkedHere = prof.client_id === selected.id;
                            return (
                              <div key={prof.id} className="py-2 flex items-center justify-between gap-3">
                                <div className="min-w-0">
                                  <p className="text-slate-200 font-medium truncate">
                                    {prof.full_name || prof.email}
                                  </p>
                                  <p className="text-slate-500 truncate">{prof.email}</p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onLinkProfile(prof.id, isLinkedHere ? null : selected.id)
                                  }
                                  className={`px-3 py-1 rounded-lg border text-xs cursor-pointer ${
                                    isLinkedHere
                                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                                      : "border-slate-700 bg-slate-800/50 text-slate-200 hover:border-cyan-500/40"
                                  }`}
                                >
                                  {isLinkedHere ? "Linked (Unlink)" : "Link to Client"}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Linked Campaigns Summary */}
                  <div className="pt-4 border-t border-slate-800">
                    <h3 className="text-xs font-semibold text-slate-300 mb-3">
                      Linked Campaigns ({selectedCampaigns.length})
                    </h3>
                    {selectedCampaigns.length === 0 ? (
                      <p className="text-xs text-slate-500">No campaigns linked yet.</p>
                    ) : (
                      <div className="divide-y divide-slate-800/80 text-xs">
                        {selectedCampaigns.map((cmp) => (
                          <div key={cmp.id} className="py-2 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-slate-200 font-medium truncate">{cmp.name}</p>
                              <p className="text-slate-400">{cmp.platform}</p>
                            </div>
                            <div className="flex items-center gap-4 shrink-0">
                              <span className="font-mono tabular-nums text-slate-300">
                                {formatCurrency(cmp.budget)} budget
                              </span>
                              <StatusText status={cmp.status} />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </form>
              )}

              {tab === "proposals" &&
                (selectedProposals.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4">No proposals for this client yet.</p>
                ) : (
                  <div className="divide-y divide-slate-800/80 text-xs">
                    {selectedProposals.map((p) => (
                      <div key={p.id} className="py-3 flex items-center justify-between gap-3">
                        <div>
                          <p className="text-slate-100 font-medium">
                            {p.number} · {p.title}
                          </p>
                          <p className="text-slate-500">Valid until {p.validUntil}</p>
                        </div>
                        <div className="flex items-center gap-4">
                          <span className="font-mono text-slate-200">
                            {formatCurrency(calculateTotalLineItems(p.lineItems, p.taxRate).total)}
                          </span>
                          <StatusText status={p.status} />
                        </div>
                      </div>
                    ))}
                  </div>
                ))}

              {tab === "invoices" &&
                (selectedInvoices.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4">No invoices for this client yet.</p>
                ) : (
                  <div className="divide-y divide-slate-800/80 text-xs">
                    {selectedInvoices.map((inv) => (
                      <div key={inv.id} className="py-3 flex items-center justify-between gap-3">
                        <div>
                          <p className="text-slate-100 font-medium">
                            {inv.number} · {inv.title}
                          </p>
                          <p className="text-slate-500">
                            Due {inv.dueDate}
                            {inv.paidAt ? ` · Paid ${inv.paidAt}` : ""}
                          </p>
                        </div>
                        <div className="flex items-center gap-4">
                          <span className="font-mono text-slate-200">
                            {formatCurrency(calculateTotalLineItems(inv.lineItems, inv.taxRate).total)}
                          </span>
                          <StatusText status={inv.status} />
                        </div>
                      </div>
                    ))}
                  </div>
                ))}

              {tab === "requests" &&
                (selectedRequests.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4">No service requests from this client yet.</p>
                ) : (
                  <div className="divide-y divide-slate-800/80 text-xs">
                    {selectedRequests.map((req) => (
                      <div key={req.id} className="py-3 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm font-medium text-slate-100">{req.title}</p>
                          <div className="flex items-center gap-2">
                            <StatusText status={req.priority} />
                            {onUpdateServiceRequestStatus ? (
                              <select
                                value={req.status}
                                aria-label={`Status for ${req.title}`}
                                onChange={(e) =>
                                  onUpdateServiceRequestStatus(
                                    req.id,
                                    e.target.value as ServiceRequestStatus
                                  )
                                }
                                className="rounded bg-[#060B16] border border-slate-700 px-2 py-1 text-xs text-slate-200"
                              >
                                <option value="Open">Open</option>
                                <option value="In Progress">In Progress</option>
                                <option value="Completed">Completed</option>
                              </select>
                            ) : (
                              <StatusText status={req.status} />
                            )}
                          </div>
                        </div>
                        <p className="text-slate-300">{req.description}</p>
                        <p className="text-slate-500">
                          {req.category} · Submitted {req.createdAt}
                        </p>
                      </div>
                    ))}
                  </div>
                ))}

              {tab === "reports" && (
                <div className="space-y-3">
                  {onCreateReport && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => setReportOpen(true)}
                        className={secondaryBtnClass}
                      >
                        <FilePlus2 className="w-4 h-4 text-cyan-400" />
                        Publish Report
                      </button>
                    </div>
                  )}
                  {selectedReports.length === 0 ? (
                    <p className="text-xs text-slate-500 py-4">No published reports yet.</p>
                  ) : (
                    <div className="divide-y divide-slate-800/80 text-xs">
                      {selectedReports.map((rep) => (
                        <div key={rep.id} className="py-3 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-medium text-slate-100">{rep.period}</p>
                            <div className="flex items-center gap-3">
                              <span className="font-mono text-slate-500">{rep.publishedAt}</span>
                              {onDeleteReport && (
                                <button
                                  type="button"
                                  onClick={() => onDeleteReport(rep.id)}
                                  className="text-slate-400 hover:text-rose-400 cursor-pointer"
                                  aria-label={`Delete report ${rep.period}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                          <p className="text-slate-300">{rep.summary}</p>
                          <p className="font-mono text-slate-400">
                            Spend {formatCurrency(rep.totalSpend)} · {rep.totalLeads} leads · CPL{" "}
                            {rep.avgCpl > 0 ? formatCurrency(rep.avgCpl) : "—"} · Return: {rep.roasEstimate}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {tab === "activity" &&
                (selectedActivities.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4">No recorded activity for this client yet.</p>
                ) : (
                  <div className="divide-y divide-slate-800/80 text-xs">
                    {selectedActivities.map((act) => (
                      <div key={act.id} className="py-2.5 flex items-start justify-between gap-3">
                        <span className="text-slate-200">{act.summary}</span>
                        <span className="font-mono text-slate-500 whitespace-nowrap">
                          {act.actor} · {act.timestamp}
                        </span>
                      </div>
                    ))}
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {/* Safe Delete Client Confirmation Modal */}
      <ModalShell
        open={deleteOpen && Boolean(selected)}
        onClose={() => setDeleteOpen(false)}
        title="Delete Client Account"
        subtitle="Review linked records before confirming deletion."
      >
        {selected && depCounts && (
          <div className="space-y-4">
            <p className="text-sm text-slate-300">
              Delete <strong className="text-white">{selected.companyName}</strong>?
            </p>
            {depCounts.total > 0 ? (
              <div className="rounded-xl border border-amber-500/30 bg-amber-950/30 p-3.5 text-xs text-amber-200 space-y-1">
                <p className="font-semibold">This client has {depCounts.total} linked record(s):</p>
                <p>
                  {depCounts.campaigns} campaigns · {depCounts.proposals} proposals · {depCounts.invoices} invoices · {depCounts.serviceRequests} service requests · {depCounts.reports} reports
                </p>
                <p className="opacity-85">Deleting this client cascades and removes those linked records from Supabase.</p>
              </div>
            ) : (
              <p className="text-xs text-slate-400">No linked campaigns, proposals, invoices, or requests.</p>
            )}
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button type="button" onClick={() => setDeleteOpen(false)} className={secondaryBtnClass}>
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  setSaving(true);
                  try {
                    const ok = await onDeleteClient(selected.id);
                    if (ok !== false) {
                      setDeleteOpen(false);
                      setSelectedId("");
                    }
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

      {/* Publish Client Report Modal */}
      <ModalShell
        open={reportOpen && Boolean(selected)}
        onClose={() => setReportOpen(false)}
        title={`Publish Report — ${selected?.companyName ?? ""}`}
        subtitle="Visible strictly to this client inside their Client Portal."
      >
        <form onSubmit={handlePublishReport} className="space-y-4">
          <InputField label="Reporting Period">
            <input
              type="text"
              value={reportForm.period}
              onChange={(e) => setReportForm({ ...reportForm, period: e.target.value })}
              placeholder="December 2026"
              className={fieldClass}
            />
          </InputField>
          <InputField label="Executive Summary">
            <textarea
              rows={3}
              value={reportForm.summary}
              onChange={(e) => setReportForm({ ...reportForm, summary: e.target.value })}
              className={fieldClass}
            />
          </InputField>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <InputField label="Total Spend ($)">
              <input
                type="number"
                min={0}
                value={reportForm.totalSpend}
                onChange={(e) => setReportForm({ ...reportForm, totalSpend: e.target.value })}
                className={fieldClass}
              />
            </InputField>
            <InputField label="Total Leads">
              <input
                type="number"
                min={0}
                value={reportForm.totalLeads}
                onChange={(e) => setReportForm({ ...reportForm, totalLeads: e.target.value })}
                className={fieldClass}
              />
            </InputField>
            <InputField label="ROAS / Return">
              <input
                type="text"
                value={reportForm.roasEstimate}
                onChange={(e) => setReportForm({ ...reportForm, roasEstimate: e.target.value })}
                className={fieldClass}
              />
            </InputField>
          </div>
          <InputField label="Key Highlights (one per line)">
            <textarea
              rows={3}
              value={reportForm.highlightsText}
              onChange={(e) => setReportForm({ ...reportForm, highlightsText: e.target.value })}
              className={fieldClass}
            />
          </InputField>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
            <button type="button" onClick={() => setReportOpen(false)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={primaryBtnClass}>
              {saving ? "Publishing..." : "Publish Report"}
            </button>
          </div>
        </form>
      </ModalShell>

      {/* Add Client Modal */}
      <ModalShell
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Add Client Account"
        subtitle={
          isLiveSupabase
            ? "Creates a client record in Supabase."
            : "Creates a client profile inside the local demo directory."
        }
      >
        <form onSubmit={handleCreate} className="space-y-4">
          {formError && <p className="text-xs text-rose-400">{formError}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <InputField label="Company Name">
              <input
                type="text"
                value={form.companyName}
                onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                className={fieldClass}
              />
            </InputField>
            <InputField label="Primary Contact">
              <input
                type="text"
                value={form.primaryContact}
                onChange={(e) => setForm({ ...form, primaryContact: e.target.value })}
                className={fieldClass}
              />
            </InputField>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <InputField label="Email">
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className={fieldClass}
              />
            </InputField>
            <InputField label="Phone">
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className={fieldClass}
              />
            </InputField>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <InputField label="Industry">
              <input
                type="text"
                value={form.industry}
                onChange={(e) => setForm({ ...form, industry: e.target.value })}
                className={fieldClass}
              />
            </InputField>
            <InputField label="Monthly Retainer ($)">
              <input
                type="number"
                min={0}
                value={form.monthlyRetainer}
                onChange={(e) => setForm({ ...form, monthlyRetainer: e.target.value })}
                className={fieldClass}
              />
            </InputField>
          </div>
          <InputField label="Services (comma-separated)">
            <input
              type="text"
              value={form.servicesText}
              onChange={(e) => setForm({ ...form, servicesText: e.target.value })}
              className={fieldClass}
            />
          </InputField>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
            <button type="button" onClick={() => setCreateOpen(false)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={primaryBtnClass}>
              {saving ? "Saving..." : "Save Client"}
            </button>
          </div>
        </form>
      </ModalShell>
    </div>
  );
}
