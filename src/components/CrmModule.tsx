import React, { useEffect, useMemo, useState } from "react";
import { Download, Plus, Search, Sparkles, Trash2, UserPlus } from "lucide-react";
import { LEAD_STAGES, type Lead, type LeadSource, type LeadStage } from "../types/domain";
import { computePipelineMetrics, formatCurrency } from "../utils/agencyMetrics";
import { downloadCsvFile } from "../utils/phase3";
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

interface CrmModuleProps {
  leads: Lead[];
  isLiveSupabase?: boolean;
  onAddLead: (lead: Omit<Lead, "id" | "createdAt" | "lastContactedAt">) => Promise<boolean> | void;
  onUpdateLead: (leadId: string, patch: Partial<Lead>) => Promise<boolean> | void;
  onDeleteLead: (leadId: string) => Promise<boolean> | void;
  onConvertLeadToClient: (lead: Lead) => Promise<boolean> | void;
  onDraftForLead: (lead: Lead) => void;
}

const SOURCES: LeadSource[] = [
  "Website Form",
  "Meta Lead Form",
  "Telegram Bot",
  "Referral",
  "LinkedIn Outreach",
  "Cold Email",
];

export function CrmModule({
  leads,
  isLiveSupabase = false,
  onAddLead,
  onUpdateLead,
  onDeleteLead,
  onConvertLeadToClient,
  onDraftForLead,
}: CrmModuleProps) {
  const [view, setView] = useState<"board" | "table">("board");
  const [search, setSearch] = useState("");
  const [stageFilter, setStageFilter] = useState<LeadStage | "All">("All");
  const [sourceFilter, setSourceFilter] = useState<LeadSource | "All">("All");
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Lead | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState("");
  const [editForm, setEditForm] = useState({
    company: "",
    contactName: "",
    email: "",
    phone: "",
    industry: "",
    source: "Website Form" as LeadSource,
    stage: "New" as LeadStage,
    estimatedValue: "0",
    notes: "",
  });

  const [newLead, setNewLead] = useState({
    company: "",
    contactName: "",
    email: "",
    phone: "",
    industry: "",
    source: "Website Form" as LeadSource,
    stage: "New" as LeadStage,
    estimatedValue: "4500",
    notes: "",
  });
  const [formError, setFormError] = useState("");

  const filteredLeads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leads.filter((l) => {
      if (stageFilter !== "All" && l.stage !== stageFilter) return false;
      if (sourceFilter !== "All" && l.source !== sourceFilter) return false;
      if (q) {
        const hay = `${l.company} ${l.contactName} ${l.email} ${l.industry} ${l.phone}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [leads, search, stageFilter, sourceFilter]);

  const metrics = useMemo(() => computePipelineMetrics(leads), [leads]);
  const selectedLead = leads.find((l) => l.id === selectedLeadId) ?? null;

  // Hydrate edit buffer only when opening a different lead (prevents keystroke DB writes)
  useEffect(() => {
    if (!selectedLead) return;
    setEditError("");
    setEditForm({
      company: selectedLead.company,
      contactName: selectedLead.contactName,
      email: selectedLead.email,
      phone: selectedLead.phone,
      industry: selectedLead.industry,
      source: selectedLead.source,
      stage: selectedLead.stage,
      estimatedValue: String(selectedLead.estimatedValue),
      notes: selectedLead.notes,
    });
  }, [selectedLeadId]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      newLead.company.trim().length < 2 ||
      newLead.contactName.trim().length < 2 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newLead.email.trim())
    ) {
      setFormError("Enter a company name (min 2 chars), contact name, and valid email address.");
      return;
    }
    setFormError("");
    setSaving(true);
    try {
      const ok = await onAddLead({
        company: newLead.company.trim(),
        contactName: newLead.contactName.trim(),
        email: newLead.email.trim(),
        phone: newLead.phone.trim(),
        industry: newLead.industry.trim() || "General",
        source: newLead.source,
        stage: newLead.stage,
        estimatedValue: Math.max(0, Number(newLead.estimatedValue) || 0),
        notes: newLead.notes.trim(),
      });
      if (ok !== false) {
        setNewLead({
          company: "",
          contactName: "",
          email: "",
          phone: "",
          industry: "",
          source: "Website Form",
          stage: "New",
          estimatedValue: "4500",
          notes: "",
        });
        setCreateOpen(false);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLead) return;
    if (
      editForm.company.trim().length < 2 ||
      editForm.contactName.trim().length < 2 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(editForm.email.trim())
    ) {
      setEditError("Company name, contact name, and a valid email address are required.");
      return;
    }
    setEditError("");
    setSaving(true);
    try {
      const ok = await onUpdateLead(selectedLead.id, {
        company: editForm.company.trim(),
        contactName: editForm.contactName.trim(),
        email: editForm.email.trim(),
        phone: editForm.phone.trim(),
        industry: editForm.industry.trim() || "General",
        source: editForm.source,
        stage: editForm.stage,
        estimatedValue: Math.max(0, Number(editForm.estimatedValue) || 0),
        notes: editForm.notes.trim(),
        lastContactedAt: new Date().toISOString().slice(0, 10),
      });
      if (ok !== false) {
        setSelectedLeadId(null);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleExportCsv = () => {
    downloadCsvFile(
      `adnexivo-leads-${new Date().toISOString().slice(0, 10)}.csv`,
      ["Company", "Contact", "Email", "Phone", "Industry", "Source", "Stage", "Est. Value (USD)", "Last Contacted", "Created", "Notes"],
      filteredLeads.map((l) => [
        l.company,
        l.contactName,
        l.email,
        l.phone,
        l.industry,
        l.source,
        l.stage,
        l.estimatedValue,
        l.lastContactedAt,
        l.createdAt,
        l.notes,
      ])
    );
  };

  return (
    <div>
      <SectionHeading
        title="CRM Pipeline"
        description={`Track leads from New through Won and Lost. Open pipeline value: ${formatCurrency(
          metrics.openPipelineValue
        )} · Win rate: ${metrics.winRate}%`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredLeads.length === 0}
              className={secondaryBtnClass}
            >
              <Download className="w-4 h-4" />
              Export CSV
            </button>
            <button type="button" onClick={() => setCreateOpen(true)} className={primaryBtnClass}>
              <Plus className="w-4 h-4" />
              Add Lead
            </button>
          </div>
        }
      />

      {!isLiveSupabase && <DemoDataNote />}

      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row gap-3 lg:items-center justify-between mb-5">
        <div className="flex flex-col sm:flex-row gap-2.5 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search company, contact, industry, or email"
              aria-label="Search leads"
              className={`${fieldClass} pl-9`}
            />
          </div>
          <select
            value={stageFilter}
            onChange={(e) => setStageFilter(e.target.value as LeadStage | "All")}
            aria-label="Filter leads by stage"
            className={`${fieldClass} sm:w-44`}
          >
            <option value="All">All Stages</option>
            {LEAD_STAGES.map((s) => (
              <option key={s} value={s}>
                {s} ({metrics.stageCounts[s]})
              </option>
            ))}
          </select>
          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value as LeadSource | "All")}
            aria-label="Filter leads by source"
            className={`${fieldClass} sm:w-48`}
          >
            <option value="All">All Sources</option>
            {SOURCES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div className="inline-flex items-center p-1 rounded-lg bg-[#0C1324] border border-slate-800 self-start">
          <button
            type="button"
            onClick={() => setView("board")}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              view === "board" ? "bg-blue-600 text-white" : "text-slate-400 hover:text-slate-100"
            }`}
          >
            Pipeline Board
          </button>
          <button
            type="button"
            onClick={() => setView("table")}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              view === "table" ? "bg-blue-600 text-white" : "text-slate-400 hover:text-slate-100"
            }`}
          >
            Table View
          </button>
        </div>
      </div>

      {filteredLeads.length === 0 ? (
        <EmptyState
          title="No matching leads"
          description={
            leads.length === 0
              ? "No leads recorded yet. Add a lead manually or submit one through your public website enquiry form."
              : "Try clearing your search or filters, or add a new lead manually."
          }
          action={
            leads.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setStageFilter("All");
                  setSourceFilter("All");
                }}
                className={secondaryBtnClass}
              >
                Reset Filters
              </button>
            ) : (
              <button type="button" onClick={() => setCreateOpen(true)} className={primaryBtnClass}>
                <Plus className="w-4 h-4" />
                Add First Lead
              </button>
            )
          }
        />
      ) : view === "board" ? (
        <div className="overflow-x-auto pb-4">
          <div className="grid grid-flow-col auto-cols-[248px] gap-4">
            {LEAD_STAGES.map((stage) => {
              const stageLeads = filteredLeads.filter((l) => l.stage === stage);
              const stageTotal = stageLeads.reduce((s, l) => s + l.estimatedValue, 0);
              return (
                <section
                  key={stage}
                  aria-label={`${stage} stage`}
                  className="rounded-xl bg-[#0A101E] border border-slate-800/80 p-3 flex flex-col min-h-[340px]"
                >
                  <div className="flex items-baseline justify-between px-1 pb-3 border-b border-slate-800/80 mb-3">
                    <h2 className="text-xs font-semibold text-slate-200">{stage}</h2>
                    <span className="text-xs font-mono tabular-nums text-slate-400">
                      {stageLeads.length} · {formatCurrency(stageTotal)}
                    </span>
                  </div>

                  <div className="space-y-2.5 flex-1">
                    {stageLeads.length === 0 ? (
                      <p className="text-xs text-slate-500 px-1 py-4">No leads</p>
                    ) : (
                      stageLeads.map((lead) => (
                        <button
                          key={lead.id}
                          type="button"
                          onClick={() => setSelectedLeadId(lead.id)}
                          className="w-full text-left rounded-lg bg-[#0E1629] hover:bg-[#131E36] border border-slate-800 hover:border-slate-700 p-3 transition-colors cursor-pointer"
                        >
                          <p className="text-sm font-medium text-slate-100 truncate">{lead.company}</p>
                          <p className="text-xs text-slate-400 truncate mt-0.5">{lead.contactName}</p>
                          <p className="text-[11px] text-slate-500 truncate mt-0.5">{lead.industry}</p>
                          <div className="mt-3 flex items-center justify-between text-xs">
                            <span className="text-cyan-400 font-mono tabular-nums">
                              {formatCurrency(lead.estimatedValue)}
                            </span>
                            <span className="text-slate-500 truncate max-w-[110px]">{lead.source}</span>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-800 bg-[#0C1324] overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="border-b border-slate-800 text-xs text-slate-400">
              <tr>
                <th className="px-4 py-3 font-medium">Company</th>
                <th className="px-4 py-3 font-medium">Contact</th>
                <th className="px-4 py-3 font-medium">Industry</th>
                <th className="px-4 py-3 font-medium">Source</th>
                <th className="px-4 py-3 font-medium">Stage</th>
                <th className="px-4 py-3 font-medium text-right">Est. Value</th>
                <th className="px-4 py-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {filteredLeads.map((lead) => (
                <tr key={lead.id} className="hover:bg-slate-800/30 transition-colors">
                  <td className="px-4 py-3 font-medium text-slate-100">{lead.company}</td>
                  <td className="px-4 py-3 text-slate-300">
                    <div>{lead.contactName}</div>
                    <div className="text-xs text-slate-400">{lead.email}</div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-400">{lead.industry}</td>
                  <td className="px-4 py-3 text-xs text-slate-400">{lead.source}</td>
                  <td className="px-4 py-3">
                    <StatusText status={lead.stage} />
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-200">
                    {formatCurrency(lead.estimatedValue)}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => setSelectedLeadId(lead.id)}
                      className="text-xs font-medium text-cyan-400 hover:text-cyan-300 cursor-pointer"
                    >
                      Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Edit Lead Modal (explicit Save button — no keystroke DB updates) */}
      <ModalShell
        open={Boolean(selectedLead)}
        onClose={() => setSelectedLeadId(null)}
        title={`Edit Lead — ${selectedLead?.company ?? ""}`}
        subtitle={
          selectedLead
            ? `Created ${selectedLead.createdAt} · Last contacted ${selectedLead.lastContactedAt}`
            : ""
        }
        maxWidth="max-w-xl"
      >
        {selectedLead && (
          <form onSubmit={handleSaveEdit} className="space-y-4">
            {editError && <p className="text-xs text-rose-400">{editError}</p>}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <InputField label="Company Name">
                <input
                  type="text"
                  value={editForm.company}
                  onChange={(e) => setEditForm({ ...editForm, company: e.target.value })}
                  className={fieldClass}
                />
              </InputField>
              <InputField label="Contact Name">
                <input
                  type="text"
                  value={editForm.contactName}
                  onChange={(e) => setEditForm({ ...editForm, contactName: e.target.value })}
                  className={fieldClass}
                />
              </InputField>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <InputField label="Work Email">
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
              <InputField label="Source">
                <select
                  value={editForm.source}
                  onChange={(e) => setEditForm({ ...editForm, source: e.target.value as LeadSource })}
                  className={fieldClass}
                >
                  {SOURCES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </InputField>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <InputField label="Pipeline Stage">
                <select
                  value={editForm.stage}
                  onChange={(e) => setEditForm({ ...editForm, stage: e.target.value as LeadStage })}
                  className={fieldClass}
                >
                  {LEAD_STAGES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </InputField>
              <InputField label="Estimated Monthly Value (USD)">
                <input
                  type="number"
                  min={0}
                  value={editForm.estimatedValue}
                  onChange={(e) => setEditForm({ ...editForm, estimatedValue: e.target.value })}
                  className={fieldClass}
                />
              </InputField>
            </div>
            <InputField label="Notes">
              <textarea
                rows={4}
                value={editForm.notes}
                onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
                className={fieldClass}
              />
            </InputField>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-800">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const target = selectedLead;
                    setSelectedLeadId(null);
                    onDraftForLead(target);
                  }}
                  className={secondaryBtnClass}
                >
                  <Sparkles className="w-4 h-4 text-cyan-400" />
                  Draft AI Outreach
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={async () => {
                    setSaving(true);
                    try {
                      const ok = await onConvertLeadToClient(selectedLead);
                      if (ok !== false) setSelectedLeadId(null);
                    } finally {
                      setSaving(false);
                    }
                  }}
                  className={secondaryBtnClass}
                >
                  <UserPlus className="w-4 h-4 text-emerald-400" />
                  Convert to Client
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(selectedLead)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 px-3 py-2 text-xs font-medium text-rose-300 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete
                </button>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedLeadId(null)}
                  className={secondaryBtnClass}
                >
                  Cancel
                </button>
                <button type="submit" disabled={saving} className={primaryBtnClass}>
                  {saving ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </div>
          </form>
        )}
      </ModalShell>

      {/* Confirm Delete Lead Modal */}
      <ModalShell
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Lead"
        subtitle="This permanently removes the lead record."
      >
        {deleteTarget && (
          <div className="space-y-4">
            <p className="text-sm text-slate-300">
              Are you sure you want to delete <strong className="text-white">{deleteTarget.company}</strong> ({deleteTarget.contactName})?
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
                    const ok = await onDeleteLead(deleteTarget.id);
                    if (ok !== false) {
                      setDeleteTarget(null);
                      setSelectedLeadId(null);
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

      {/* Add Lead Modal */}
      <ModalShell
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Add New Lead"
        subtitle={
          isLiveSupabase
            ? "Creates a new lead record directly in Supabase."
            : "Creates a record inside the local demo CRM pipeline."
        }
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4">
          {formError && <p className="text-xs text-rose-400">{formError}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <InputField label="Company Name">
              <input
                type="text"
                value={newLead.company}
                onChange={(e) => setNewLead({ ...newLead, company: e.target.value })}
                placeholder="Brightside Clinics"
                className={fieldClass}
              />
            </InputField>
            <InputField label="Contact Name">
              <input
                type="text"
                value={newLead.contactName}
                onChange={(e) => setNewLead({ ...newLead, contactName: e.target.value })}
                placeholder="Alex Rivera"
                className={fieldClass}
              />
            </InputField>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <InputField label="Work Email">
              <input
                type="email"
                value={newLead.email}
                onChange={(e) => setNewLead({ ...newLead, email: e.target.value })}
                placeholder="alex@brightside.example"
                className={fieldClass}
              />
            </InputField>
            <InputField label="Phone">
              <input
                type="text"
                value={newLead.phone}
                onChange={(e) => setNewLead({ ...newLead, phone: e.target.value })}
                placeholder="+1 (415) 555-0100"
                className={fieldClass}
              />
            </InputField>
          </div>
          <InputField label="Industry">
            <input
              type="text"
              value={newLead.industry}
              onChange={(e) => setNewLead({ ...newLead, industry: e.target.value })}
              placeholder="Healthcare, SaaS, Ecommerce..."
              className={fieldClass}
            />
          </InputField>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <InputField label="Source">
              <select
                value={newLead.source}
                onChange={(e) => setNewLead({ ...newLead, source: e.target.value as LeadSource })}
                className={fieldClass}
              >
                {SOURCES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </InputField>
            <InputField label="Stage">
              <select
                value={newLead.stage}
                onChange={(e) => setNewLead({ ...newLead, stage: e.target.value as LeadStage })}
                className={fieldClass}
              >
                {LEAD_STAGES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </InputField>
            <InputField label="Est. Value ($)">
              <input
                type="number"
                min={0}
                value={newLead.estimatedValue}
                onChange={(e) => setNewLead({ ...newLead, estimatedValue: e.target.value })}
                className={fieldClass}
              />
            </InputField>
          </div>
          <InputField label="Notes">
            <textarea
              rows={3}
              value={newLead.notes}
              onChange={(e) => setNewLead({ ...newLead, notes: e.target.value })}
              className={fieldClass}
            />
          </InputField>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
            <button type="button" onClick={() => setCreateOpen(false)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={primaryBtnClass}>
              {saving ? "Saving..." : "Save Lead"}
            </button>
          </div>
        </form>
      </ModalShell>
    </div>
  );
}
