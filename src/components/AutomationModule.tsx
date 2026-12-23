import React, { useState } from "react";
import { Pencil, Play, Plus, Trash2, Zap } from "lucide-react";
import type { IntegrationStatusMap, N8nLog, N8nWorkflow } from "../types/domain";
import { isSafeWebhookPath } from "../utils/phase3";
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

interface AutomationModuleProps {
  workflows: N8nWorkflow[];
  logs: N8nLog[];
  n8nStatus: IntegrationStatusMap["n8n"];
  isLiveSupabase: boolean;
  onCreateWorkflow: (
    workflow: Omit<N8nWorkflow, "id" | "lastRunAt" | "lastStatus">
  ) => Promise<void> | void;
  onUpdateWorkflow: (id: string, patch: Partial<N8nWorkflow>) => Promise<void> | void;
  onDeleteWorkflow: (id: string) => Promise<void> | void;
  onExecuteWorkflow: (
    workflow: N8nWorkflow,
    options: { dryRun: boolean; humanApproved: boolean }
  ) => Promise<{ ok: boolean; message: string }>;
}

interface WorkflowFormState {
  name: string;
  description: string;
  webhookPath: string;
  trigger: string;
  destination: string;
  enabled: boolean;
  dryRunMode: boolean;
  requiresApproval: boolean;
  samplePayloadText: string;
}

const EMPTY_FORM: WorkflowFormState = {
  name: "",
  description: "",
  webhookPath: "/webhook/",
  trigger: "Manual / CRM Event",
  destination: "n8n Webhook",
  enabled: true,
  dryRunMode: true,
  requiresApproval: true,
  samplePayloadText: JSON.stringify({ event: "manual_test", source: "AdNexivo OS" }, null, 2),
};

export function AutomationModule({
  workflows,
  logs,
  n8nStatus,
  isLiveSupabase,
  onCreateWorkflow,
  onUpdateWorkflow,
  onDeleteWorkflow,
  onExecuteWorkflow,
}: AutomationModuleProps) {
  const [selectedId, setSelectedId] = useState(workflows[0]?.id ?? "");
  const [logSearch, setLogSearch] = useState("");
  const [executingId, setExecutingId] = useState<string | null>(null);
  const [humanApprovalChecked, setHumanApprovalChecked] = useState(false);
  const [execBanner, setExecBanner] = useState<{ ok: boolean; message: string } | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingWorkflow, setEditingWorkflow] = useState<N8nWorkflow | null>(null);
  const [form, setForm] = useState<WorkflowFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<N8nWorkflow | null>(null);

  const selected = workflows.find((w) => w.id === selectedId) ?? workflows[0];

  const filteredLogs = logs.filter((l) =>
    `${l.workflowName} ${l.detail} ${l.status} ${l.mode}`
      .toLowerCase()
      .includes(logSearch.trim().toLowerCase())
  );

  const openCreateModal = () => {
    setEditingWorkflow(null);
    setForm(EMPTY_FORM);
    setFormError("");
    setModalOpen(true);
  };

  const openEditModal = (wf: N8nWorkflow) => {
    setEditingWorkflow(wf);
    setForm({
      name: wf.name,
      description: wf.description,
      webhookPath: wf.webhookPath,
      trigger: wf.trigger,
      destination: wf.destination,
      enabled: wf.enabled,
      dryRunMode: wf.dryRunMode,
      requiresApproval: wf.requiresApproval,
      samplePayloadText: JSON.stringify(wf.samplePayload ?? {}, null, 2),
    });
    setFormError("");
    setModalOpen(true);
  };

  const handleSaveWorkflow = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    if (!form.name.trim()) {
      setFormError("Workflow name is required.");
      return;
    }
    if (!isSafeWebhookPath(form.webhookPath.trim())) {
      setFormError(
        "Webhook path must be a relative path starting with '/' (no external URLs or '..')."
      );
      return;
    }
    let parsedPayload: Record<string, string | number | boolean> = {};
    try {
      const candidate = JSON.parse(form.samplePayloadText || "{}");
      if (typeof candidate !== "object" || candidate === null || Array.isArray(candidate)) {
        setFormError("Sample JSON payload must be an object.");
        return;
      }
      parsedPayload = candidate as Record<string, string | number | boolean>;
    } catch {
      setFormError("Sample JSON payload is invalid JSON.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        description: form.description.trim(),
        webhookPath: form.webhookPath.trim(),
        trigger: form.trigger.trim() || "Manual",
        destination: form.destination.trim() || "n8n Webhook",
        enabled: form.enabled,
        dryRunMode: form.dryRunMode,
        requiresApproval: form.requiresApproval,
        samplePayload: parsedPayload,
      };
      if (editingWorkflow) {
        await onUpdateWorkflow(editingWorkflow.id, payload);
      } else {
        await onCreateWorkflow(payload);
      }
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const runWorkflow = async (wf: N8nWorkflow, dryRun: boolean) => {
    setExecBanner(null);
    if (!dryRun && wf.requiresApproval && !humanApprovalChecked) {
      setExecBanner({
        ok: false,
        message: "Confirm explicit human approval before executing this live workflow.",
      });
      return;
    }
    setExecutingId(wf.id);
    try {
      const res = await onExecuteWorkflow(wf, {
        dryRun,
        humanApproved: !dryRun && humanApprovalChecked,
      });
      setExecBanner(res);
      if (!dryRun && res.ok) setHumanApprovalChecked(false);
    } finally {
      setExecutingId(null);
    }
  };

  const isConnected = n8nStatus === "credentials_present";

  return (
    <div>
      <SectionHeading
        title="Automation Center (n8n)"
        description="Create, edit, test, and run server-proxied n8n workflows with secret verification, dry-run simulations, and audit logs."
        action={
          <div className="flex items-center gap-3">
            <StatusText status={isConnected ? "Credentials Present" : "Not Connected"} />
            <button type="button" onClick={openCreateModal} className={primaryBtnClass}>
              <Plus className="w-4 h-4" />
              New Workflow
            </button>
          </div>
        }
      />

      <DemoDataNote
        text={
          isConnected
            ? `N8N_WEBHOOK_BASE_URL is configured on the server. Live executions sign payloads with HMAC-SHA256 using N8N_WEBHOOK_SECRET and record real HTTP statuses in ${isLiveSupabase ? "Supabase (workflow_logs)" : "local state"}.`
            : "Not Connected — set N8N_WEBHOOK_BASE_URL and N8N_WEBHOOK_SECRET in server environment variables. Dry-run tests are clearly labeled as simulations and never send external requests."
        }
      />

      {execBanner && (
        <div
          className={`mb-5 rounded-xl border px-4 py-3 text-xs ${
            execBanner.ok
              ? "border-emerald-500/40 bg-emerald-950/30 text-emerald-200"
              : "border-rose-500/40 bg-rose-950/30 text-rose-200"
          }`}
        >
          {execBanner.message}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start mb-6">
        {/* Workflow List */}
        <div className="xl:col-span-6 rounded-xl border border-slate-800 bg-[#0C1324] divide-y divide-slate-800/80 overflow-hidden">
          {workflows.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              No workflows configured yet. Click New Workflow to add one.
            </div>
          ) : (
            workflows.map((wf) => (
              <div
                key={wf.id}
                className={`p-4 transition-colors ${
                  selected?.id === wf.id ? "bg-blue-600/10" : "hover:bg-slate-800/30"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedId(wf.id);
                      setHumanApprovalChecked(false);
                    }}
                    className="text-left min-w-0 flex-1 cursor-pointer"
                  >
                    <h2 className="text-sm font-semibold text-slate-100">{wf.name}</h2>
                    <p className="text-xs text-slate-400 mt-1">{wf.description}</p>
                  </button>
                  <StatusText status={wf.lastStatus} />
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
                  <span className="font-mono text-slate-300">{wf.webhookPath}</span>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={wf.enabled}
                        onChange={(e) => onUpdateWorkflow(wf.id, { enabled: e.target.checked })}
                      />
                      <span>{wf.enabled ? "Enabled" : "Disabled"}</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => openEditModal(wf)}
                      className="inline-flex items-center gap-1 text-slate-300 hover:text-white cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(wf)}
                      className="inline-flex items-center gap-1 text-rose-400 hover:text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Selected Inspector */}
        {selected && (
          <div className="xl:col-span-6 rounded-xl border border-slate-800 bg-[#0C1324] p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-slate-800">
              <div>
                <h2 className="text-sm font-semibold text-slate-100 font-display">
                  {selected.name}
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  {selected.trigger} → {selected.destination}
                </p>
              </div>
              <button
                type="button"
                onClick={() => openEditModal(selected)}
                className={secondaryBtnClass}
              >
                <Pencil className="w-3.5 h-3.5" />
                Edit Workflow
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-lg bg-[#060B16] border border-slate-800 p-3">
                <span className="text-slate-400 block">Relative Webhook Path</span>
                <span className="font-mono text-cyan-300 mt-1 block">{selected.webhookPath}</span>
              </div>
              <div className="rounded-lg bg-[#060B16] border border-slate-800 p-3">
                <span className="text-slate-400 block">Last Run</span>
                <span className="font-mono text-slate-200 mt-1 block">
                  {selected.lastRunAt || "Never"}
                </span>
              </div>
            </div>

            {selected.requiresApproval && (
              <div className="space-y-2.5">
                <ApprovalNotice text="Human approval is required before executing this workflow against live external endpoints." />
                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={humanApprovalChecked}
                    onChange={(e) => setHumanApprovalChecked(e.target.checked)}
                  />
                  <span>I explicitly approve running this workflow live right now.</span>
                </label>
              </div>
            )}

            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                disabled={executingId === selected.id}
                onClick={() => runWorkflow(selected, true)}
                className={secondaryBtnClass}
              >
                <Play className="w-3.5 h-3.5" />
                {executingId === selected.id ? "Running..." : "Run Dry Test (Simulation)"}
              </button>
              <button
                type="button"
                disabled={
                  executingId === selected.id ||
                  !selected.enabled ||
                  (selected.requiresApproval && !humanApprovalChecked)
                }
                onClick={() => runWorkflow(selected, false)}
                className={primaryBtnClass}
              >
                <Zap className="w-3.5 h-3.5" />
                Execute Live
              </button>
            </div>

            <div>
              <span className="text-xs font-medium text-slate-300 block mb-2">
                Webhook JSON Payload
              </span>
              <pre className="rounded-lg bg-[#060B16] border border-slate-800 p-3.5 text-xs font-mono text-cyan-300/90 overflow-x-auto">
                {JSON.stringify(selected.samplePayload, null, 2)}
              </pre>
            </div>

            <div className="pt-2 border-t border-slate-800 text-[11px] text-slate-400 space-y-1">
              <p className="font-medium text-slate-300">Callback Verification Route</p>
              <p className="font-mono text-cyan-400/90">POST /api/n8n/verify-callback</p>
              <p>
                Signed with <span className="font-mono">X-AdNexivo-Webhook-Secret</span> and{" "}
                <span className="font-mono">X-AdNexivo-Signature</span> (HMAC-SHA256).
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Execution Logs */}
      <div className="rounded-xl border border-slate-800 bg-[#0C1324] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-100 font-display">
            Execution Logs ({logs.length})
          </h2>
          <input
            type="search"
            value={logSearch}
            onChange={(e) => setLogSearch(e.target.value)}
            placeholder="Filter logs..."
            aria-label="Filter workflow execution logs"
            className={`${fieldClass} sm:w-64`}
          />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="border-b border-slate-800 text-xs text-slate-400">
              <tr>
                <th className="px-4 py-2.5 font-medium">Workflow</th>
                <th className="px-4 py-2.5 font-medium">Mode</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 font-medium">HTTP</th>
                <th className="px-4 py-2.5 font-medium">Timestamp</th>
                <th className="px-4 py-2.5 font-medium">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 text-xs">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                    No execution logs recorded yet.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="px-4 py-3 font-medium text-slate-200 whitespace-nowrap">
                      {log.workflowName}
                    </td>
                    <td className="px-4 py-3 text-slate-400 whitespace-nowrap">{log.mode}</td>
                    <td className="px-4 py-3">
                      <StatusText status={log.status} />
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-slate-300">
                      {log.httpStatus ?? "—"}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                      {log.timestamp}
                    </td>
                    <td className="px-4 py-3 text-slate-300">
                      {log.detail}
                      {log.responseExcerpt && (
                        <span className="block font-mono text-[11px] text-slate-500 mt-0.5 max-w-md truncate">
                          {log.responseExcerpt}
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create / Edit Workflow Modal */}
      <ModalShell
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingWorkflow ? "Edit n8n Workflow" : "New n8n Workflow"}
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSaveWorkflow} className="space-y-4">
          <InputField label="Workflow Name">
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              placeholder="e.g. Website Lead Intake"
              className={fieldClass}
            />
          </InputField>
          <InputField label="Description">
            <input
              type="text"
              value={form.description}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
              className={fieldClass}
            />
          </InputField>
          <InputField label="Relative Webhook Path">
            <input
              type="text"
              value={form.webhookPath}
              onChange={(e) => setForm((p) => ({ ...p, webhookPath: e.target.value }))}
              placeholder="/webhook/my-workflow"
              className={`${fieldClass} font-mono text-xs`}
            />
          </InputField>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <InputField label="Trigger">
              <input
                type="text"
                value={form.trigger}
                onChange={(e) => setForm((p) => ({ ...p, trigger: e.target.value }))}
                className={fieldClass}
              />
            </InputField>
            <InputField label="Destination">
              <input
                type="text"
                value={form.destination}
                onChange={(e) => setForm((p) => ({ ...p, destination: e.target.value }))}
                className={fieldClass}
              />
            </InputField>
          </div>
          <div className="flex flex-wrap gap-4 text-xs text-slate-300">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.enabled}
                onChange={(e) => setForm((p) => ({ ...p, enabled: e.target.checked }))}
              />
              <span>Enabled</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.dryRunMode}
                onChange={(e) => setForm((p) => ({ ...p, dryRunMode: e.target.checked }))}
              />
              <span>Default to Dry Run</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.requiresApproval}
                onChange={(e) => setForm((p) => ({ ...p, requiresApproval: e.target.checked }))}
              />
              <span>Require Human Approval</span>
            </label>
          </div>
          <InputField label="Sample JSON Payload">
            <textarea
              rows={5}
              value={form.samplePayloadText}
              onChange={(e) => setForm((p) => ({ ...p, samplePayloadText: e.target.value }))}
              className={`${fieldClass} font-mono text-xs`}
            />
          </InputField>
          {formError && <p className="text-xs text-rose-400">{formError}</p>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className={secondaryBtnClass}
            >
              Cancel
            </button>
            <button type="submit" disabled={saving} className={primaryBtnClass}>
              {saving ? "Saving..." : editingWorkflow ? "Save Workflow" : "Create Workflow"}
            </button>
          </div>
        </form>
      </ModalShell>

      {/* Delete Confirm */}
      <ModalShell
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Workflow"
        subtitle={deleteTarget?.name}
      >
        <p className="text-sm text-slate-300 mb-5">
          Remove this workflow configuration? Past execution logs will remain for audit history.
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
              await onDeleteWorkflow(deleteTarget.id);
              setDeleteTarget(null);
            }}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-500 px-4 py-2 text-sm font-medium text-white cursor-pointer"
          >
            Delete Workflow
          </button>
        </div>
      </ModalShell>
    </div>
  );
}
