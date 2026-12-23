import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  CheckSquare,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import type {
  AdminModule,
  AgencyState,
  AiConversationEntry,
  IntegrationStatusMap,
} from "../types/domain";
import { getAuthBearerHeaders } from "../lib/supabase/auth";
import {
  calculateCPL,
  calculateTotalLineItems,
  computePipelineMetrics,
  formatCurrency,
  generateAgencyInsights,
} from "../utils/agencyMetrics";
import {
  DemoDataNote,
  ModalShell,
  SectionHeading,
  StatusText,
  fieldClass,
  primaryBtnClass,
  secondaryBtnClass,
} from "./ui/Primitives";

interface AiManagerModuleProps {
  state: AgencyState;
  geminiStatus: IntegrationStatusMap["gemini"];
  isLiveSupabase: boolean;
  onNavigate: (mod: AdminModule) => void;
  onSaveConversation: (entry: Omit<AiConversationEntry, "id" | "createdAt">) => Promise<void> | void;
  onClearConversations: () => Promise<void> | void;
  onUpdateCplThreshold: (threshold: number) => Promise<void> | void;
  onCreateTaskFromInsight: (title: string, category: "Sales" | "Campaign" | "Client" | "Billing" | "Automation", priority: "Low" | "Medium" | "High") => Promise<void> | void;
  onCreateApprovalFromInsight: (title: string, summary: string) => Promise<void> | void;
}

export function AiManagerModule({
  state,
  geminiStatus,
  isLiveSupabase,
  onNavigate,
  onSaveConversation,
  onClearConversations,
  onUpdateCplThreshold,
  onCreateTaskFromInsight,
  onCreateApprovalFromInsight,
}: AiManagerModuleProps) {
  const activeThreshold = state.agencySettings?.cplAlertThreshold ?? 65;
  const insights = useMemo(
    () => generateAgencyInsights(state, activeThreshold),
    [state, activeThreshold]
  );

  const [thresholdInput, setThresholdInput] = useState(String(activeThreshold));
  const [thresholdSaving, setThresholdSaving] = useState(false);
  const [thresholdError, setThresholdError] = useState("");

  const [question, setQuestion] = useState("What are the top 3 operational priorities for this week?");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  useEffect(() => {
    setThresholdInput(String(activeThreshold));
  }, [activeThreshold]);

  const buildSnapshotSummary = () => {
    const pipeline = computePipelineMetrics(state.leads);
    const activeClients = state.clients.filter((c) => c.status === "Active").length;
    const atRisk = state.clients.filter((c) => c.status === "At Risk").map((c) => c.companyName);
    const overdue = state.invoices
      .filter((i) => i.status === "Overdue")
      .reduce((s, i) => s + calculateTotalLineItems(i.lineItems, i.taxRate).total, 0);
    const highCpl = state.campaigns
      .filter((c) => c.status === "Active" && c.leads > 0 && calculateCPL(c.spend, c.leads) > activeThreshold)
      .map((c) => `${c.name} ($${calculateCPL(c.spend, c.leads)} CPL)`);

    return `Agency Metrics Snapshot:
- Total Clients: ${state.clients.length} (${activeClients} active; At Risk: ${atRisk.join(", ") || "none"})
- Leads: ${pipeline.totalLeads} total, ${pipeline.stageCounts.New} New, Open Pipeline ${formatCurrency(pipeline.openPipelineValue)}, Win Rate ${pipeline.winRate}%
- Pending Approvals: ${state.approvals.filter((a) => a.status === "Pending").length}
- Overdue Invoices Total: ${formatCurrency(overdue)}
- High CPL Active Campaigns (>$${activeThreshold}): ${highCpl.join(", ") || "none"}`;
  };

  const handleSaveThreshold = async (e: React.FormEvent) => {
    e.preventDefault();
    setThresholdError("");
    const parsed = Number(thresholdInput);
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 10000) {
      setThresholdError("Enter a threshold between $1 and $10,000.");
      return;
    }
    setThresholdSaving(true);
    try {
      await onUpdateCplThreshold(Math.round(parsed * 100) / 100);
    } finally {
      setThresholdSaving(false);
    }
  };

  const handleAskGemini = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim()) return;
    setError("");
    setLoading(true);
    const trimmedQuestion = question.trim();
    const snapshot = buildSnapshotSummary();
    try {
      const authHeaders = await getAuthBearerHeaders();
      const res = await fetch("/api/ai/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({
          prompt: `${snapshot}\n\nAgency Director Question: ${trimmedQuestion}`,
          mode: "agency_manager",
        }),
      });
      const data = (await res.json()) as { text?: string; error?: string };
      if (!res.ok || !data.text) {
        setError(data.error ?? "Unable to reach Gemini right now.");
        return;
      }
      await onSaveConversation({
        role: "user",
        kind: "chat",
        content: trimmedQuestion,
        source: "user",
        metricsSnapshot: snapshot,
      });
      await onSaveConversation({
        role: "assistant",
        kind: "chat",
        content: data.text,
        source: "live_gemini",
        metricsSnapshot: snapshot,
      });
      setQuestion("");
    } catch {
      setError("Network error while calling /api/ai/generate.");
    } finally {
      setLoading(false);
    }
  };

  const handleSampleBrief = async () => {
    setError("");
    const snapshot = buildSnapshotSummary();
    const lines = insights.map(
      (ins, i) => `${i + 1}. [${ins.category}] ${ins.title}\n   Next action: ${ins.detail}`
    );
    const brief = `[SAMPLE EXECUTIVE BRIEF — DERIVED FROM CURRENT WORKSPACE DATA]\n\n${
      lines.length > 0
        ? lines.join("\n\n")
        : `All tracked metrics are currently within healthy thresholds (CPL alert threshold: $${activeThreshold}). Focus on prospecting new leads.`
    }\n\nNote: No campaigns, budgets, or messages are changed automatically. Review and approve actions in each module.`;
    await onSaveConversation({
      role: "assistant",
      kind: "executive_brief",
      content: brief,
      source: "demo_sample",
      metricsSnapshot: snapshot,
    });
  };

  const mapInsightCategory = (
    cat: string
  ): "Sales" | "Campaign" | "Client" | "Billing" | "Automation" => {
    const low = cat.toLowerCase();
    if (low.includes("billing") || low.includes("invoice")) return "Billing";
    if (low.includes("campaign") || low.includes("cpl") || low.includes("ad")) return "Campaign";
    if (low.includes("client") || low.includes("risk")) return "Client";
    if (low.includes("automation") || low.includes("approval")) return "Automation";
    return "Sales";
  };

  return (
    <div>
      <SectionHeading
        title="AI Agency Manager"
        description="Analyze live agency data, configure CPL alert thresholds, persist executive briefs, and turn recommendations into tasks or approvals."
      />

      <DemoDataNote
        text={
          geminiStatus === "configured"
            ? `Recommendations update from live workspace records with CPL threshold $${activeThreshold}. Conversations persist in ${isLiveSupabase ? "Supabase (ai_conversations)" : "local preview state"} via authenticated /api/ai/generate.`
            : "Rule-based insights use live workspace records. Gemini API key is not configured on the server; use 'Save Sample Brief' or configure GEMINI_API_KEY in server environment variables."
        }
      />

      {/* Threshold Settings Bar */}
      <form
        onSubmit={handleSaveThreshold}
        className="rounded-xl border border-slate-800 bg-[#0C1324] px-5 py-3.5 mb-5 flex flex-wrap items-center justify-between gap-4"
      >
        <div>
          <h2 className="text-xs font-semibold text-slate-200 uppercase tracking-wide">
            CPL Alert Threshold
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Active campaigns exceeding this cost-per-lead trigger a manager alert.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-slate-400">$</span>
            <input
              type="number"
              min="1"
              step="1"
              value={thresholdInput}
              onChange={(e) => setThresholdInput(e.target.value)}
              aria-label="CPL Alert Threshold in dollars"
              className={`${fieldClass} w-28 font-mono tabular-nums`}
            />
          </div>
          <button type="submit" disabled={thresholdSaving} className={secondaryBtnClass}>
            {thresholdSaving ? "Saving..." : "Save Threshold"}
          </button>
          {thresholdError && <span className="text-xs text-rose-400">{thresholdError}</span>}
        </div>
      </form>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Rule-Based Live Insights */}
        <div className="xl:col-span-6 rounded-xl border border-slate-800 bg-[#0C1324] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-100 font-display">
              Detected Next Actions
            </h2>
            <span className="text-xs text-slate-400 font-mono tabular-nums">
              {insights.length} recommendations
            </span>
          </div>

          {insights.length === 0 ? (
            <p className="text-xs text-slate-400 py-4">
              No urgent issues detected across your workspace at CPL threshold ${activeThreshold}.
            </p>
          ) : (
            <div className="divide-y divide-slate-800/80">
              {insights.map((ins) => (
                <div key={ins.id} className="py-3.5 first:pt-0 last:pb-0 space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <span className="text-sm font-medium text-slate-100">{ins.title}</span>
                    <StatusText status={ins.severity} />
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">{ins.detail}</p>
                  <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
                    <button
                      type="button"
                      onClick={() => onNavigate(ins.targetModule)}
                      className="inline-flex items-center gap-1 font-medium text-cyan-400 hover:text-cyan-300 cursor-pointer"
                    >
                      {ins.suggestedAction}
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onCreateTaskFromInsight(
                          ins.title,
                          mapInsightCategory(ins.category),
                          ins.severity === "high" ? "High" : ins.severity === "medium" ? "Medium" : "Low"
                        )
                      }
                      className="inline-flex items-center gap-1 text-slate-300 hover:text-white cursor-pointer"
                    >
                      <CheckSquare className="w-3.5 h-3.5 text-emerald-400" />
                      Create Task
                    </button>
                    <button
                      type="button"
                      onClick={() => onCreateApprovalFromInsight(ins.title, ins.detail)}
                      className="inline-flex items-center gap-1 text-amber-300 hover:text-amber-200 cursor-pointer"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Queue Approval
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Interactive Strategy Advisor + Persistent History */}
        <div className="xl:col-span-6 space-y-5">
          <div className="rounded-xl border border-slate-800 bg-[#0C1324] p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-100 font-display">
              Ask Strategy Advisor
            </h2>
            <form onSubmit={handleAskGemini} className="space-y-3">
              <textarea
                rows={3}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask about bottlenecks, CPL outliers, or weekly priorities..."
                aria-label="Ask AI Agency Manager"
                className={fieldClass}
              />
              <div className="flex flex-wrap gap-2">
                <button type="submit" disabled={loading} className={primaryBtnClass}>
                  <Sparkles className="w-4 h-4" />
                  {loading ? "Analyzing..." : "Analyze with Gemini"}
                </button>
                <button type="button" onClick={handleSampleBrief} className={secondaryBtnClass}>
                  Save Executive Brief
                </button>
              </div>
            </form>

            {error && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#0C1324] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-100 font-display">
                Conversation & Brief History ({state.aiConversations.length})
              </h3>
              {state.aiConversations.length > 0 && (
                <button
                  type="button"
                  onClick={() => setConfirmClearOpen(true)}
                  className="inline-flex items-center gap-1 text-xs text-rose-400 hover:text-rose-300 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear
                </button>
              )}
            </div>

            {state.aiConversations.length === 0 ? (
              <p className="text-xs text-slate-500 py-3">
                No saved conversations or executive briefs yet.
              </p>
            ) : (
              <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
                {state.aiConversations.map((entry) => (
                  <div
                    key={entry.id}
                    className={`rounded-lg border p-3.5 space-y-1.5 ${
                      entry.role === "user"
                        ? "bg-blue-600/10 border-blue-500/30"
                        : "bg-[#060B16] border-slate-800"
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span
                        className={`font-medium ${
                          entry.role === "user"
                            ? "text-blue-300"
                            : entry.source === "live_gemini"
                            ? "text-cyan-400"
                            : "text-amber-300"
                        }`}
                      >
                        {entry.role === "user"
                          ? "Director Question"
                          : entry.kind === "executive_brief"
                          ? "Executive Brief"
                          : "Gemini Analysis"}
                      </span>
                      <span className="font-mono text-slate-500">{entry.createdAt}</span>
                    </div>
                    <p className="text-xs text-slate-200 whitespace-pre-wrap leading-relaxed">
                      {entry.content}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <ModalShell
        open={confirmClearOpen}
        onClose={() => setConfirmClearOpen(false)}
        title="Clear Conversation History"
      >
        <p className="text-sm text-slate-300 mb-5">
          Remove all saved AI Manager questions and executive briefs? Existing tasks and approvals are not affected.
        </p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setConfirmClearOpen(false)}
            className={secondaryBtnClass}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={async () => {
              await onClearConversations();
              setConfirmClearOpen(false);
            }}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-500 px-4 py-2 text-sm font-medium text-white cursor-pointer"
          >
            Clear History
          </button>
        </div>
      </ModalShell>
    </div>
  );
}
