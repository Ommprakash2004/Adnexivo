import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  Copy,
  FileText,
  Pencil,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import type { AiDraft, IntegrationStatusMap, Lead } from "../types/domain";
import { getAuthBearerHeaders } from "../lib/supabase/auth";
import {
  ApprovalNotice,
  DemoDataNote,
  InputField,
  ModalShell,
  SectionHeading,
  StatusText,
  fieldClass,
  primaryBtnClass,
  secondaryBtnClass,
} from "./ui/Primitives";

interface AiSalesModuleProps {
  leads: Lead[];
  drafts: AiDraft[];
  preselectedLeadId?: string | null;
  geminiStatus: IntegrationStatusMap["gemini"];
  isLiveSupabase: boolean;
  onSaveDraft: (draft: Omit<AiDraft, "id" | "createdAt">) => Promise<void> | void;
  onUpdateDraft: (
    draftId: string,
    patch: Partial<Pick<AiDraft, "recipient" | "content" | "status" | "approvedAt">>
  ) => Promise<void> | void;
  onDeleteDraft: (draftId: string) => Promise<void> | void;
  onClearPreselect?: () => void;
}

type SalesMode = "outreach" | "followup" | "script" | "audit";

const MODE_LABELS: Record<SalesMode, string> = {
  outreach: "Outreach Message",
  followup: "Follow-Up Message",
  script: "Sales Call Script",
  audit: "Business Audit Report",
};

function buildSampleDraft(
  mode: SalesMode,
  company: string,
  contact: string,
  industry: string,
  notes: string
): string {
  const safeCompany = company || "your company";
  const safeContact = contact || "there";
  const safeIndustry = industry || "your market";

  if (mode === "outreach") {
    return `[SAMPLE DEMO DRAFT — REVIEW BEFORE SENDING]\n\nHi ${safeContact},\n\nI noticed ${safeCompany}'s work in ${safeIndustry} and wanted to share one practical observation. Most teams we audit in this space lose 20–30% of paid leads simply because follow-up takes longer than two hours.\n\nWe help growth teams pair Meta/Google campaigns with human-approved follow-up scripts and transparent client portals so every ad dollar maps directly to qualified calls.\n\nWould you be open to a quick 15-minute walkthrough next week? No pitch deck—just three ideas specific to ${safeCompany}.\n\nBest,\nAdNexivo Growth Team`;
  }
  if (mode === "followup") {
    return `[SAMPLE DEMO DRAFT — REVIEW BEFORE SENDING]\n\nHi ${safeContact},\n\nFollowing up briefly on my earlier note regarding ${safeCompany}. Context noted: ${notes || "improving qualified lead consistency while controlling cost per lead"}.\n\nHappy to send over a 1-page benchmark showing how we structure creative testing and weekly reporting before you commit any extra budget.\n\nShould I send that across for review?`;
  }
  if (mode === "script") {
    return `[SAMPLE DEMO CALL SCRIPT]\n\n1. Opening (30s)\n"Hi ${safeContact}, thanks for making time. My goal today is to understand how ${safeCompany} currently generates leads and where the biggest bottleneck is."\n\n2. Discovery Questions\n- Which channels currently bring your best-fit ${safeIndustry} clients?\n- What is your target cost per qualified enquiry right now?\n- How quickly does your team follow up once a form or DM arrives?\n\n3. Context Recap\n"Based on what you shared (${notes || "focus on steady pipeline"}), we'd start with a focused audit before proposing spend changes."\n\n4. Next Step\n"If useful, we'll deliver a scoped proposal by Friday for your review—nothing launches without your explicit approval."`;
  }
  return `[SAMPLE DEMO BUSINESS AUDIT — ${safeCompany.toUpperCase()}]\n\nIndustry Focus: ${safeIndustry}\nContext Reviewed: ${notes || "Initial enquiry details (live ad accounts not connected)."}\n\nPriority Observations\n1. Lead Capture & Speed-to-Lead: Connect enquiry forms and chat intake into one CRM pipeline so new leads move out of 'New' within 2 hours.\n2. Creative & Funnel Testing: Separate cold acquisition and retargeting budgets with weekly CPL checkpoints.\n3. Attribution Clarity: Provide a dedicated client portal summarizing spend, leads, CPL, and next actions.\n\nRecommended 30-Day Plan\n- Week 1: Tracking & landing page conversion audit\n- Week 2: Draft creative variations & seek client approval\n- Week 3–4: Optimize around qualified calls, not raw click volume`;
}

export function AiSalesModule({
  leads,
  drafts,
  preselectedLeadId,
  geminiStatus,
  isLiveSupabase,
  onSaveDraft,
  onUpdateDraft,
  onDeleteDraft,
  onClearPreselect,
}: AiSalesModuleProps) {
  const [mode, setMode] = useState<SalesMode>("outreach");
  const [selectedLeadId, setSelectedLeadId] = useState<string>("");
  const [company, setCompany] = useState("");
  const [contact, setContact] = useState("");
  const [industry, setIndustry] = useState("");
  const [tone, setTone] = useState("Direct & Consultative");
  const [notes, setNotes] = useState("");

  const [draftText, setDraftText] = useState("");
  const [draftSource, setDraftSource] = useState<"live_gemini" | "demo_sample">("demo_sample");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [apiError, setApiError] = useState("");
  const [reviewChecked, setReviewChecked] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [editingDraft, setEditingDraft] = useState<AiDraft | null>(null);
  const [editRecipient, setEditRecipient] = useState("");
  const [editContent, setEditContent] = useState("");
  const [editError, setEditError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<AiDraft | null>(null);

  const appliedPreselectRef = useRef<string | null>(null);

  const applyLeadFields = (lead: Lead | undefined) => {
    if (!lead) {
      setCompany("");
      setContact("");
      setIndustry("");
      setNotes("");
      return;
    }
    setCompany(lead.company);
    setContact(lead.contactName);
    setIndustry(lead.industry);
    setNotes(lead.notes);
  };

  // Apply preselectedLeadId exactly once per incoming prop value so switching to Custom Prospect sticks.
  useEffect(() => {
    if (!preselectedLeadId) {
      appliedPreselectRef.current = null;
      return;
    }
    if (appliedPreselectRef.current === preselectedLeadId) return;
    const match = leads.find((l) => l.id === preselectedLeadId);
    if (match) {
      appliedPreselectRef.current = preselectedLeadId;
      setSelectedLeadId(match.id);
      applyLeadFields(match);
    }
  }, [preselectedLeadId, leads]);

  const handleLeadDropdownChange = (nextId: string) => {
    setSelectedLeadId(nextId);
    if (preselectedLeadId && preselectedLeadId !== nextId) {
      onClearPreselect?.();
    }
    if (!nextId) {
      // Cleanly reset Custom Prospect form fields
      applyLeadFields(undefined);
      setApiError("");
      setReviewChecked(false);
      return;
    }
    const match = leads.find((l) => l.id === nextId);
    applyLeadFields(match);
  };

  const handleCopyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((curr) => (curr === id ? null : curr));
      }, 2000);
    } catch {
      setApiError("Clipboard access was blocked by the browser. Select and copy manually.");
    }
  };

  const handleGenerateLive = async () => {
    setApiError("");
    setReviewChecked(false);
    setLoading(true);
    try {
      const prompt = `Draft a ${MODE_LABELS[mode]} for a digital marketing agency prospect.\nCompany: ${company || "Prospect Company"}\nContact: ${contact || "Decision Maker"}\nIndustry: ${industry || "General"}\nTone: ${tone}\nNotes / Context: ${notes || "None provided"}`;
      const authHeaders = await getAuthBearerHeaders();
      const res = await fetch("/api/ai/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({ prompt, mode: "sales_assistant" }),
      });
      const data = (await res.json()) as { text?: string; error?: string };
      if (!res.ok || !data.text) {
        setApiError(data.error ?? "Unable to generate draft from Gemini right now.");
        return;
      }
      setDraftText(data.text);
      setDraftSource("live_gemini");
    } catch {
      setApiError("Network error while calling /api/ai/generate.");
    } finally {
      setLoading(false);
    }
  };

  const handleLoadSample = () => {
    setApiError("");
    setReviewChecked(false);
    setDraftText(buildSampleDraft(mode, company, contact, industry, notes));
    setDraftSource("demo_sample");
  };

  const handleQueueApproval = async () => {
    if (!draftText.trim()) return;
    setSaving(true);
    setApiError("");
    try {
      await onSaveDraft({
        mode,
        leadId: selectedLeadId || undefined,
        recipient: `${contact.trim() || "Prospect"} — ${company.trim() || "Custom Account"}`,
        content: draftText.trim(),
        source: draftSource,
        status: reviewChecked ? "Approved" : "Pending Approval",
        approvedAt: reviewChecked
          ? new Date().toISOString().slice(0, 16).replace("T", " ")
          : undefined,
      });
      setDraftText("");
      setReviewChecked(false);
    } finally {
      setSaving(false);
    }
  };

  const openEditModal = (draft: AiDraft) => {
    setEditingDraft(draft);
    setEditRecipient(draft.recipient);
    setEditContent(draft.content);
    setEditError("");
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDraft) return;
    if (!editRecipient.trim() || !editContent.trim()) {
      setEditError("Recipient and draft content are required.");
      return;
    }
    setSaving(true);
    try {
      await onUpdateDraft(editingDraft.id, {
        recipient: editRecipient.trim(),
        content: editContent.trim(),
      });
      setEditingDraft(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <SectionHeading
        title="AI Sales Assistant"
        description="Draft personalized outreach, follow-ups, call scripts, and audit reports. Every draft is stored for review and requires human approval."
      />

      <DemoDataNote
        text={
          geminiStatus === "configured"
            ? `Server-side Gemini API is configured via /api/ai/generate. Drafts are saved to ${isLiveSupabase ? "Supabase (ai_drafts)" : "local preview state"} and are never sent automatically.`
            : "Gemini API key is not configured on the server yet. Click 'Generate with Gemini' to verify server status, or load a Sample Draft (Demo) to test editing and approval."
        }
      />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Input Controls */}
        <div className="xl:col-span-5 rounded-xl border border-slate-800 bg-[#0C1324] p-5 space-y-4">
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-[#060B16] border border-slate-800">
            {(Object.keys(MODE_LABELS) as SalesMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`px-2.5 py-2 text-xs font-medium rounded-md transition-colors ${
                  mode === m ? "bg-blue-600 text-white" : "text-slate-400 hover:text-slate-100"
                }`}
              >
                {MODE_LABELS[m]}
              </button>
            ))}
          </div>

          <InputField label="Select CRM Lead (optional)">
            <select
              value={selectedLeadId}
              onChange={(e) => handleLeadDropdownChange(e.target.value)}
              className={fieldClass}
            >
              <option value="">Custom prospect (blank form)</option>
              {leads.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.company} — {l.contactName} ({l.stage})
                </option>
              ))}
            </select>
          </InputField>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <InputField label="Company">
              <input
                type="text"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder="Company name"
                className={fieldClass}
              />
            </InputField>
            <InputField label="Contact Name">
              <input
                type="text"
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder="Contact name"
                className={fieldClass}
              />
            </InputField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <InputField label="Industry">
              <input
                type="text"
                value={industry}
                onChange={(e) => setIndustry(e.target.value)}
                placeholder="e.g. SaaS, Retail"
                className={fieldClass}
              />
            </InputField>
            <InputField label="Tone">
              <select value={tone} onChange={(e) => setTone(e.target.value)} className={fieldClass}>
                <option>Direct & Consultative</option>
                <option>Warm & Relationship-First</option>
                <option>Executive & Concise</option>
              </select>
            </InputField>
          </div>

          <InputField label="Context / Audit Notes">
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Offer details, goals, or audit context..."
              className={fieldClass}
            />
          </InputField>

          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleGenerateLive}
              disabled={loading}
              className={`${primaryBtnClass} flex-1`}
            >
              <Sparkles className="w-4 h-4" />
              {loading ? "Generating..." : "Generate with Gemini"}
            </button>
            <button type="button" onClick={handleLoadSample} className={secondaryBtnClass}>
              <FileText className="w-4 h-4" />
              Sample Draft (Demo)
            </button>
          </div>

          {apiError && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{apiError}</span>
            </div>
          )}
        </div>

        {/* Draft Editor & Approval Gate */}
        <div className="xl:col-span-7 space-y-5">
          <div className="rounded-xl border border-slate-800 bg-[#0C1324] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-100 font-display">
                  Draft Review Workspace
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Source:{" "}
                  {draftText
                    ? draftSource === "live_gemini"
                      ? "Gemini API"
                      : "Sample Draft (Demo)"
                    : "No draft loaded"}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {draftText.trim() && (
                  <button
                    type="button"
                    onClick={() => handleCopyText("workspace", draftText)}
                    className={secondaryBtnClass}
                  >
                    {copiedId === "workspace" ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copiedId === "workspace" ? "Copied" : "Copy"}
                  </button>
                )}
                <StatusText status={draftText ? "Pending Approval" : "Draft"} />
              </div>
            </div>

            <textarea
              rows={10}
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              placeholder="Generate with Gemini or load a Sample Draft (Demo) to edit and review before approving."
              aria-label="Draft content editor"
              className={`${fieldClass} font-sans leading-relaxed`}
            />

            <ApprovalNotice text="AdNexivo never sends outreach messages automatically. Approving a draft marks it ready for manual copy/send or an explicitly configured outbound integration." />

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={reviewChecked}
                  onChange={(e) => setReviewChecked(e.target.checked)}
                  className="rounded border-slate-700 bg-slate-900 text-blue-600 focus:ring-cyan-500"
                />
                <span>I reviewed accuracy, tone, and recipient details.</span>
              </label>

              <button
                type="button"
                disabled={!draftText.trim() || saving}
                onClick={handleQueueApproval}
                className={primaryBtnClass}
              >
                <ShieldCheck className="w-4 h-4" />
                {saving
                  ? "Saving..."
                  : reviewChecked
                  ? "Approve & Save Draft"
                  : "Send to Approval Queue"}
              </button>
            </div>
          </div>

          {/* Saved Drafts History */}
          <div className="rounded-xl border border-slate-800 bg-[#0C1324] p-5">
            <h3 className="text-sm font-semibold text-slate-100 font-display mb-3">
              Saved Drafts ({drafts.length})
            </h3>
            {drafts.length === 0 ? (
              <p className="text-xs text-slate-500">
                No drafts saved yet. Generate or load a draft above to save it.
              </p>
            ) : (
              <div className="divide-y divide-slate-800/80">
                {drafts.map((drf) => (
                  <div key={drf.id} className="py-3.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-sm font-medium text-slate-100">{drf.recipient}</span>
                        <span className="text-xs text-slate-400 ml-2">
                          {MODE_LABELS[drf.mode]} ·{" "}
                          {drf.source === "live_gemini" ? "Gemini" : "Demo Sample"}
                        </span>
                      </div>
                      <StatusText status={drf.status} />
                    </div>
                    <p className="text-xs text-slate-300 whitespace-pre-wrap line-clamp-4">
                      {drf.content}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <div className="flex flex-wrap items-center gap-3 text-xs">
                        {drf.status === "Pending Approval" && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateDraft(drf.id, {
                                  status: "Approved",
                                  approvedAt: new Date().toISOString().slice(0, 16).replace("T", " "),
                                })
                              }
                              className="text-emerald-400 hover:text-emerald-300 font-medium cursor-pointer"
                            >
                              Approve Draft
                            </button>
                            <button
                              type="button"
                              onClick={() => onUpdateDraft(drf.id, { status: "Discarded" })}
                              className="text-amber-400 hover:text-amber-300 cursor-pointer"
                            >
                              Discard
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => handleCopyText(drf.id, drf.content)}
                          className="inline-flex items-center gap-1 text-cyan-400 hover:text-cyan-300 cursor-pointer"
                        >
                          {copiedId === drf.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          {copiedId === drf.id ? "Copied" : "Copy"}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(drf)}
                          className="inline-flex items-center gap-1 text-slate-300 hover:text-white cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(drf)}
                          className="inline-flex items-center gap-1 text-rose-400 hover:text-rose-300 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete
                        </button>
                      </div>
                      <span className="text-[11px] font-mono text-slate-500">
                        {drf.createdAt}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Edit Draft Modal */}
      <ModalShell
        open={Boolean(editingDraft)}
        onClose={() => setEditingDraft(null)}
        title="Edit Saved Draft"
        subtitle={editingDraft ? `${MODE_LABELS[editingDraft.mode]} · ${editingDraft.status}` : undefined}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <InputField label="Recipient">
            <input
              type="text"
              value={editRecipient}
              onChange={(e) => setEditRecipient(e.target.value)}
              className={fieldClass}
            />
          </InputField>
          <InputField label="Draft Content">
            <textarea
              rows={10}
              value={editContent}
              onChange={(e) => setEditContent(e.target.value)}
              className={fieldClass}
            />
          </InputField>
          {editError && <p className="text-xs text-rose-400">{editError}</p>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingDraft(null)}
              className={secondaryBtnClass}
            >
              Cancel
            </button>
            <button type="submit" disabled={saving} className={primaryBtnClass}>
              {saving ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      </ModalShell>

      {/* Delete Draft Confirm */}
      <ModalShell
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete AI Draft"
        subtitle={deleteTarget?.recipient}
      >
        <p className="text-sm text-slate-300 mb-5">
          Permanently remove this draft from your history? This action cannot be undone.
        </p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setDeleteTarget(null)}
            className={secondaryBtnClass}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={async () => {
              if (!deleteTarget) return;
              await onDeleteDraft(deleteTarget.id);
              setDeleteTarget(null);
            }}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-500 px-4 py-2 text-sm font-medium text-white transition-colors cursor-pointer"
          >
            Delete Draft
          </button>
        </div>
      </ModalShell>
    </div>
  );
}
