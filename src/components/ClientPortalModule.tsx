import React, { useMemo, useState } from "react";
import { ArrowLeft, Eye, Globe, LogOut, Plus } from "lucide-react";
import type { AgencyState, Invoice, Proposal, ServiceRequest } from "../types/domain";
import {
  calculateCPL,
  calculateTotalLineItems,
  filterClientPortalData,
  formatCurrency,
} from "../utils/agencyMetrics";
import { PrintableDocumentModal } from "./PrintableDocumentModal";
import {
  DemoDataNote,
  EmptyState,
  InputField,
  MetricTile,
  ModalShell,
  StatusText,
  fieldClass,
  primaryBtnClass,
  secondaryBtnClass,
} from "./ui/Primitives";

interface ClientPortalModuleProps {
  state: AgencyState;
  activeClientId: string;
  onChangeClient: (clientId: string) => void;
  onBackToAdmin: () => void;
  onBackToSite: () => void;
  onSubmitServiceRequest: (req: Omit<ServiceRequest, "id" | "createdAt" | "status">) => void;
  authUserEmail?: string | null;
  authRole?: "admin" | "client" | null;
  isLiveSupabase?: boolean;
  onSignOut?: () => void;
}

type PortalTab = "campaigns" | "reports" | "proposals" | "invoices" | "requests" | "activity";

export function ClientPortalModule({
  state,
  activeClientId,
  onChangeClient,
  onBackToAdmin,
  onBackToSite,
  onSubmitServiceRequest,
  authUserEmail,
  authRole,
  isLiveSupabase = false,
  onSignOut,
}: ClientPortalModuleProps) {
  const isRestrictedClient = isLiveSupabase && authRole === "client";
  const [tab, setTab] = useState<PortalTab>("campaigns");
  const [reqOpen, setReqOpen] = useState(false);
  const [reqForm, setReqForm] = useState({
    title: "",
    category: "Creative Refresh" as ServiceRequest["category"],
    priority: "Medium" as ServiceRequest["priority"],
    description: "",
  });
  const [reqError, setReqError] = useState("");
  const [previewDoc, setPreviewDoc] = useState<{
    type: "invoice" | "proposal";
    doc: Invoice | Proposal;
  } | null>(null);

  // Strictly scoped via pure tenant isolation helper (mirrors Supabase RLS)
  const scoped = useMemo(
    () => filterClientPortalData(state, activeClientId),
    [state, activeClientId]
  );

  // In demo/admin preview mode, filter activity summaries to the selected client name/documents so nothing leaks
  const clientScopedActivities = useMemo(() => {
    if (isRestrictedClient) return scoped.activities; // RLS already filters to client_id in Supabase
    if (!scoped.client) return [];
    const tokens = [
      scoped.client.companyName.toLowerCase(),
      ...scoped.invoices.map((i) => i.number.toLowerCase()),
      ...scoped.proposals.map((p) => p.number.toLowerCase()),
      ...scoped.campaigns.map((c) => c.name.toLowerCase()),
    ].filter(Boolean);
    return scoped.activities.filter((act) =>
      tokens.some((t) => act.summary.toLowerCase().includes(t))
    );
  }, [isRestrictedClient, scoped]);

  const totalSpend = scoped.campaigns.reduce((s, c) => s + c.spend, 0);
  const totalLeads = scoped.campaigns.reduce((s, c) => s + c.leads, 0);
  const openBalance = scoped.invoices
    .filter((i) => i.status === "Pending" || i.status === "Overdue")
    .reduce((s, i) => s + calculateTotalLineItems(i.lineItems, i.taxRate).total, 0);

  const handleRequestSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!scoped.client) return;
    if (!reqForm.title.trim() || reqForm.description.trim().length < 5) {
      setReqError("Please add a request title and brief description.");
      return;
    }
    setReqError("");
    onSubmitServiceRequest({
      clientId: scoped.client.id,
      title: reqForm.title.trim(),
      category: reqForm.category,
      priority: reqForm.priority,
      description: reqForm.description.trim(),
    });
    setReqForm({
      title: "",
      category: "Creative Refresh",
      priority: "Medium",
      description: "",
    });
    setReqOpen(false);
    setTab("requests");
  };

  return (
    <div className="min-h-screen bg-[#060A14] text-slate-100">
      {/* Client Portal Top Header */}
      <header className="sticky top-0 z-30 bg-[#060A14]/95 backdrop-blur-md border-b border-slate-800">
        <div className="mx-auto max-w-6xl px-4 sm:px-8 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="text-lg font-bold tracking-tight text-slate-50 font-display whitespace-nowrap shrink-0">
              AdNexivo
            </span>
            <span className="hidden sm:inline text-slate-600">/</span>
            <span className="hidden sm:inline text-sm text-slate-300 truncate">Client Portal</span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {authUserEmail && (
              <span className="hidden md:inline-flex items-center rounded-lg bg-white/[0.05] border border-white/[0.08] px-2.5 py-1.5 text-[11px] text-slate-300 max-w-[200px] truncate">
                {authUserEmail}
              </span>
            )}
            <button
              type="button"
              onClick={onBackToSite}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] px-2.5 sm:px-3 py-1.5 text-xs text-slate-200 hover:text-white whitespace-nowrap cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5 text-cyan-400" />
              <span>Public Site</span>
            </button>
            {!isRestrictedClient && (
              <button type="button" onClick={onBackToAdmin} className={secondaryBtnClass}>
                <ArrowLeft className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Agency OS</span>
              </button>
            )}
            {onSignOut && (
              <button type="button" onClick={onSignOut} className={secondaryBtnClass}>
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 sm:px-8 py-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
          <div>
            <p className="text-xs font-medium text-cyan-400 mb-1">Isolated Client Workspace</p>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-50 font-display">
              {scoped.client?.companyName ?? "Client Account"}
            </h1>
            {scoped.client && (
              <p className="text-xs text-slate-400 mt-1">
                {scoped.client.primaryContact} · Account Manager: {scoped.client.accountManager}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {!isRestrictedClient && state.clients.length > 0 && (
              <label className="flex items-center gap-2 text-xs text-slate-400">
                <span className="whitespace-nowrap">
                  {isLiveSupabase ? "View Client:" : "Demo View As:"}
                </span>
                <select
                  value={activeClientId}
                  onChange={(e) => onChangeClient(e.target.value)}
                  aria-label="Preview client portal account"
                  className="rounded-lg bg-[#0C1324] border border-slate-700 px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-cyan-500"
                >
                  {state.clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.companyName}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {scoped.client && (
              <button type="button" onClick={() => setReqOpen(true)} className={primaryBtnClass}>
                <Plus className="w-4 h-4" />
                New Request
              </button>
            )}
          </div>
        </div>

        {isRestrictedClient && !scoped.client && (
          <div className="mb-6 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5 text-xs text-amber-100 space-y-2">
            <p className="text-sm font-semibold text-white">No Client Record Linked Yet</p>
            <p className="leading-relaxed text-amber-200/90">
              You are signed in as <span className="font-mono text-white">{authUserEmail}</span> with
              the <strong className="text-white">client</strong> role. Ask your administrator to link
              your profile to a <span className="font-mono">public.clients</span> row in Supabase—or,
              if you are the agency owner, promote your profile to{" "}
              <span className="font-mono">role = &apos;admin&apos;</span> using the SQL snippet in{" "}
              <span className="font-mono">/supabase/schema.sql</span>, then refresh.
            </p>
          </div>
        )}

        {!isLiveSupabase && (
          <DemoDataNote text="Demo RLS simulation: this view filters strictly by the selected client ID, mirroring PostgreSQL Row Level Security policies. Clients only see their own campaigns, reports, proposals, invoices, activity, and requests." />
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
          <MetricTile
            label="Your Ad Spend"
            value={formatCurrency(totalSpend)}
            meta={`${scoped.campaigns.length} ${scoped.campaigns.length === 1 ? "campaign" : "campaigns"}`}
          />
          <MetricTile
            label="Your Leads Generated"
            value={String(totalLeads)}
            meta={
              totalLeads > 0
                ? `Avg. CPL ${formatCurrency(calculateCPL(totalSpend, totalLeads))}`
                : "Awaiting data"
            }
            accent="cyan"
          />
          <MetricTile
            label="Open Invoice Balance"
            value={formatCurrency(openBalance)}
            meta={`${scoped.invoices.length} ${scoped.invoices.length === 1 ? "invoice" : "invoices"} on file`}
            accent={openBalance > 0 ? "amber" : "emerald"}
          />
        </div>

        {/* Portal Tabs */}
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#0C1324] border border-slate-800 w-fit mb-5">
          {(
            [
              ["campaigns", `Campaigns (${scoped.campaigns.length})`],
              ["reports", `Reports (${scoped.reports.length})`],
              ["proposals", `Proposals (${scoped.proposals.length})`],
              ["invoices", `Invoices (${scoped.invoices.length})`],
              ["requests", `Requests (${scoped.serviceRequests.length})`],
              ["activity", `Activity (${clientScopedActivities.length})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              aria-pressed={tab === id}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                tab === id ? "bg-blue-600 text-white" : "text-slate-400 hover:text-slate-100"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "campaigns" &&
          (scoped.campaigns.length === 0 ? (
            <EmptyState
              title="No campaigns active yet"
              description="Once your strategist drafts and approves a launch, campaign performance will appear here."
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
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {scoped.campaigns.map((cmp) => (
                    <tr key={cmp.id}>
                      <td className="px-4 py-3 font-medium text-slate-100">{cmp.name}</td>
                      <td className="px-4 py-3 text-xs text-slate-400">{cmp.platform}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-300">
                        {formatCurrency(cmp.budget)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-300">
                        {formatCurrency(cmp.spend)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-cyan-400">
                        {cmp.leads}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-200">
                        {cmp.leads > 0 ? formatCurrency(calculateCPL(cmp.spend, cmp.leads)) : "—"}
                      </td>
                      <td className="px-4 py-3">
                        <StatusText status={cmp.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}

        {tab === "reports" &&
          (scoped.reports.length === 0 ? (
            <EmptyState
              title="No published reports yet"
              description="Monthly performance summaries published by your agency team will appear here."
            />
          ) : (
            <div className="space-y-4">
              {scoped.reports.map((rep) => (
                <article
                  key={rep.id}
                  className="rounded-xl border border-slate-800 bg-[#0C1324] p-6 space-y-4"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-slate-800">
                    <h2 className="text-base font-semibold text-slate-100 font-display">
                      {rep.period} Report
                    </h2>
                    <span className="text-xs text-slate-400 font-mono tabular-nums">
                      Published {rep.publishedAt}
                    </span>
                  </div>
                  <p className="text-sm text-slate-300">{rep.summary}</p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                    <div>
                      <span className="text-slate-500 block">Spend</span>
                      <span className="font-mono tabular-nums text-slate-100 text-sm">
                        {formatCurrency(rep.totalSpend)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Leads</span>
                      <span className="font-mono tabular-nums text-cyan-400 text-sm">
                        {rep.totalLeads}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Avg. CPL</span>
                      <span className="font-mono tabular-nums text-slate-100 text-sm">
                        {formatCurrency(rep.avgCpl)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Est. Return</span>
                      <span className="font-mono tabular-nums text-emerald-400 text-sm">
                        {rep.roasEstimate}
                      </span>
                    </div>
                  </div>
                  {rep.highlights.length > 0 && (
                    <ul className="space-y-1.5 text-xs text-slate-300 list-disc pl-4">
                      {rep.highlights.map((h, i) => (
                        <li key={`${rep.id}-${i}`}>{h}</li>
                      ))}
                    </ul>
                  )}
                </article>
              ))}
            </div>
          ))}

        {tab === "proposals" &&
          (scoped.proposals.length === 0 ? (
            <EmptyState
              title="No proposals on file"
              description="Proposals and scope quotations prepared for your account will appear here."
            />
          ) : (
            <div className="rounded-xl border border-slate-800 bg-[#0C1324] overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="border-b border-slate-800 text-xs text-slate-400">
                  <tr>
                    <th className="px-4 py-3 font-medium">Proposal</th>
                    <th className="px-4 py-3 font-medium">Title</th>
                    <th className="px-4 py-3 font-medium">Valid Until</th>
                    <th className="px-4 py-3 font-medium text-right">Total</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium text-right">Document</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {scoped.proposals.map((prp) => (
                    <tr key={prp.id}>
                      <td className="px-4 py-3 font-mono text-xs text-slate-300">{prp.number}</td>
                      <td className="px-4 py-3 text-slate-100">{prp.title}</td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-400 tabular-nums">
                        {prp.validUntil}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-100">
                        {formatCurrency(calculateTotalLineItems(prp.lineItems, prp.taxRate).total)}
                      </td>
                      <td className="px-4 py-3">
                        <StatusText status={prp.status} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => setPreviewDoc({ type: "proposal", doc: prp })}
                          className="inline-flex items-center gap-1 text-xs font-medium text-cyan-400 hover:text-cyan-300 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Preview / PDF
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}

        {tab === "invoices" &&
          (scoped.invoices.length === 0 ? (
            <EmptyState
              title="No invoices on file"
              description="Billing records scoped to your account will appear here."
            />
          ) : (
            <div className="rounded-xl border border-slate-800 bg-[#0C1324] overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="border-b border-slate-800 text-xs text-slate-400">
                  <tr>
                    <th className="px-4 py-3 font-medium">Invoice</th>
                    <th className="px-4 py-3 font-medium">Description</th>
                    <th className="px-4 py-3 font-medium">Due Date</th>
                    <th className="px-4 py-3 font-medium text-right">Amount</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium text-right">Document</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {scoped.invoices.map((inv) => (
                    <tr key={inv.id}>
                      <td className="px-4 py-3 font-mono text-xs text-slate-300">{inv.number}</td>
                      <td className="px-4 py-3 text-slate-100">{inv.title}</td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-400 tabular-nums">
                        {inv.dueDate}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-100">
                        {formatCurrency(calculateTotalLineItems(inv.lineItems, inv.taxRate).total)}
                      </td>
                      <td className="px-4 py-3">
                        <StatusText status={inv.status} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => setPreviewDoc({ type: "invoice", doc: inv })}
                          className="inline-flex items-center gap-1 text-xs font-medium text-cyan-400 hover:text-cyan-300 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Preview / PDF
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}

        {tab === "requests" &&
          (scoped.serviceRequests.length === 0 ? (
            <EmptyState
              title="No service requests submitted"
              description="Need a creative refresh, landing page edit, or budget review? Submit a request below."
              action={
                <button type="button" onClick={() => setReqOpen(true)} className={primaryBtnClass}>
                  Submit Service Request
                </button>
              }
            />
          ) : (
            <div className="rounded-xl border border-slate-800 bg-[#0C1324] divide-y divide-slate-800/80">
              {scoped.serviceRequests.map((req) => (
                <div key={req.id} className="p-5 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-100">{req.title}</h3>
                    <div className="flex items-center gap-3 text-xs">
                      <StatusText status={req.priority} />
                      <StatusText status={req.status} />
                    </div>
                  </div>
                  <p className="text-xs text-slate-300">{req.description}</p>
                  <p className="text-xs text-slate-500">
                    {req.category} · Submitted {req.createdAt}
                  </p>
                </div>
              ))}
            </div>
          ))}

        {tab === "activity" &&
          (clientScopedActivities.length === 0 ? (
            <EmptyState
              title="No account activity yet"
              description="Updates to your campaigns, proposals, invoices, and requests will appear here."
            />
          ) : (
            <div className="rounded-xl border border-slate-800 bg-[#0C1324] divide-y divide-slate-800/80">
              {clientScopedActivities.map((act) => (
                <div
                  key={act.id}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <p className="text-slate-100 font-medium">{act.summary}</p>
                    <p className="text-slate-500 mt-0.5 capitalize">{act.type} · {act.actor}</p>
                  </div>
                  <span className="font-mono text-slate-400 whitespace-nowrap">
                    {act.timestamp}
                  </span>
                </div>
              ))}
            </div>
          ))}
      </main>

      <PrintableDocumentModal
        open={Boolean(previewDoc)}
        onClose={() => setPreviewDoc(null)}
        docType={previewDoc?.type ?? "invoice"}
        doc={previewDoc?.doc ?? null}
        client={scoped.client}
        paymentHistory={scoped.paymentHistory}
      />

      <ModalShell
        open={reqOpen}
        onClose={() => setReqOpen(false)}
        title="Submit Service Request"
        subtitle={`Logged for ${scoped.client?.companyName ?? "your account"} and synced to Agency OS tasks.`}
      >
        <form onSubmit={handleRequestSubmit} className="space-y-4">
          {reqError && <p className="text-xs text-rose-400">{reqError}</p>}
          <InputField label="Request Title">
            <input
              type="text"
              value={reqForm.title}
              onChange={(e) => setReqForm({ ...reqForm, title: e.target.value })}
              placeholder="Update winter promotion ad copy"
              className={fieldClass}
            />
          </InputField>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <InputField label="Category">
              <select
                value={reqForm.category}
                onChange={(e) =>
                  setReqForm({ ...reqForm, category: e.target.value as ServiceRequest["category"] })
                }
                className={fieldClass}
              >
                <option>Creative Refresh</option>
                <option>Budget Review</option>
                <option>Landing Page</option>
                <option>Tracking & Analytics</option>
                <option>Other</option>
              </select>
            </InputField>
            <InputField label="Priority">
              <select
                value={reqForm.priority}
                onChange={(e) =>
                  setReqForm({ ...reqForm, priority: e.target.value as ServiceRequest["priority"] })
                }
                className={fieldClass}
              >
                <option>Low</option>
                <option>Medium</option>
                <option>High</option>
              </select>
            </InputField>
          </div>
          <InputField label="Details">
            <textarea
              rows={4}
              value={reqForm.description}
              onChange={(e) => setReqForm({ ...reqForm, description: e.target.value })}
              placeholder="Include target dates, URLs, or creative links."
              className={fieldClass}
            />
          </InputField>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
            <button type="button" onClick={() => setReqOpen(false)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button type="submit" className={primaryBtnClass}>
              Submit Request
            </button>
          </div>
        </form>
      </ModalShell>
    </div>
  );
}
