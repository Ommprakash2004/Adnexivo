import React, { useMemo, useState } from "react";
import { ArrowRightLeft, Edit3, Eye, Plus, Trash2 } from "lucide-react";
import type {
  Client,
  Invoice,
  InvoicePaymentHistoryItem,
  InvoiceStatus,
  LineItem,
  Proposal,
  ProposalStatus,
} from "../types/domain";
import { calculateTotalLineItems, formatCurrency } from "../utils/agencyMetrics";
import { PrintableDocumentModal } from "./PrintableDocumentModal";
import {
  DemoDataNote,
  EmptyState,
  InputField,
  MetricTile,
  ModalShell,
  SectionHeading,
  StatusText,
  fieldClass,
  primaryBtnClass,
  secondaryBtnClass,
} from "./ui/Primitives";

interface BillingModuleProps {
  clients: Client[];
  proposals: Proposal[];
  invoices: Invoice[];
  paymentHistory: InvoicePaymentHistoryItem[];
  isLiveSupabase?: boolean;
  onCreateProposal: (proposal: Omit<Proposal, "id" | "number" | "createdAt">) => Promise<boolean> | void;
  onUpdateProposal: (
    id: string,
    patch: Partial<Omit<Proposal, "id" | "number" | "createdAt">>
  ) => Promise<boolean> | void;
  onDeleteProposal: (id: string) => Promise<boolean> | void;
  onUpdateProposalStatus: (id: string, status: ProposalStatus) => Promise<boolean> | void;
  onConvertProposalToInvoice: (proposalId: string) => Promise<boolean> | void;
  onCreateInvoice: (invoice: Omit<Invoice, "id" | "number" | "issuedDate">) => Promise<boolean> | void;
  onUpdateInvoice: (
    id: string,
    patch: Partial<Omit<Invoice, "id" | "number" | "issuedDate">>
  ) => Promise<boolean> | void;
  onDeleteInvoice: (id: string) => Promise<boolean> | void;
  onUpdateInvoiceStatus: (id: string, status: InvoiceStatus) => Promise<boolean> | void;
}

export function BillingModule({
  clients,
  proposals,
  invoices,
  paymentHistory,
  isLiveSupabase = false,
  onCreateProposal,
  onUpdateProposal,
  onDeleteProposal,
  onUpdateProposalStatus,
  onConvertProposalToInvoice,
  onCreateInvoice,
  onUpdateInvoice,
  onDeleteInvoice,
  onUpdateInvoiceStatus,
}: BillingModuleProps) {
  const [tab, setTab] = useState<"proposals" | "invoices">("proposals");
  const [modalMode, setModalMode] = useState<"proposal" | "invoice" | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [previewDoc, setPreviewDoc] = useState<{ type: "proposal" | "invoice"; doc: Proposal | Invoice } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ type: "proposal" | "invoice"; id: string; label: string } | null>(null);

  const [clientId, setClientId] = useState(clients[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [dueDate, setDueDate] = useState("2027-01-20");
  const [taxRate, setTaxRate] = useState("0");
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState<LineItem[]>([
    { id: "new-1", description: "Paid Media Management Retainer", quantity: 1, unitPrice: 4500 },
  ]);
  const [formError, setFormError] = useState("");

  const summary = useMemo(() => {
    let paid = 0;
    let pending = 0;
    let overdue = 0;
    for (const inv of invoices) {
      const total = calculateTotalLineItems(inv.lineItems, inv.taxRate).total;
      if (inv.status === "Paid") paid += total;
      else if (inv.status === "Pending") pending += total;
      else if (inv.status === "Overdue") overdue += total;
    }
    return { paid, pending, overdue };
  }, [invoices]);

  const draftTotal = calculateTotalLineItems(items, Number(taxRate) || 0);

  const openCreateModal = (mode: "proposal" | "invoice") => {
    setFormError("");
    setEditingId(null);
    setClientId(clients[0]?.id ?? "");
    setTitle("");
    setDueDate("2027-01-20");
    setTaxRate("0");
    setNotes("");
    setItems([{ id: `li-${Date.now()}`, description: "", quantity: 1, unitPrice: 2500 }]);
    setModalMode(mode);
  };

  const openEditProposal = (p: Proposal) => {
    setFormError("");
    setEditingId(p.id);
    setClientId(p.clientId);
    setTitle(p.title);
    setDueDate(p.validUntil);
    setTaxRate(String(p.taxRate));
    setNotes(p.notes);
    setItems(p.lineItems.length > 0 ? p.lineItems.map((i) => ({ ...i })) : [{ id: `li-${Date.now()}`, description: "", quantity: 1, unitPrice: 0 }]);
    setModalMode("proposal");
  };

  const openEditInvoice = (inv: Invoice) => {
    setFormError("");
    setEditingId(inv.id);
    setClientId(inv.clientId);
    setTitle(inv.title);
    setDueDate(inv.dueDate);
    setTaxRate(String(inv.taxRate));
    setNotes("");
    setItems(inv.lineItems.length > 0 ? inv.lineItems.map((i) => ({ ...i })) : [{ id: `li-${Date.now()}`, description: "", quantity: 1, unitPrice: 0 }]);
    setModalMode("invoice");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validItems = items.filter((i) => i.description.trim() && i.quantity > 0);
    if (!title.trim() || !clientId || validItems.length === 0) {
      setFormError("Please enter a title, client, and at least one line item with a description.");
      return;
    }
    setFormError("");
    setSaving(true);
    try {
      if (modalMode === "proposal") {
        const ok = editingId
          ? await onUpdateProposal(editingId, {
              clientId,
              title: title.trim(),
              lineItems: validItems,
              taxRate: Math.max(0, Number(taxRate) || 0),
              validUntil: dueDate,
              notes: notes.trim(),
            })
          : await onCreateProposal({
              clientId,
              title: title.trim(),
              lineItems: validItems,
              taxRate: Math.max(0, Number(taxRate) || 0),
              validUntil: dueDate,
              status: "Draft",
              notes: notes.trim(),
            });
        if (ok !== false) setModalMode(null);
      } else if (modalMode === "invoice") {
        const ok = editingId
          ? await onUpdateInvoice(editingId, {
              clientId,
              title: title.trim(),
              lineItems: validItems,
              taxRate: Math.max(0, Number(taxRate) || 0),
              dueDate,
            })
          : await onCreateInvoice({
              clientId,
              title: title.trim(),
              lineItems: validItems,
              taxRate: Math.max(0, Number(taxRate) || 0),
              dueDate,
              status: "Pending",
            });
        if (ok !== false) setModalMode(null);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <SectionHeading
        title="Proposals & Invoices"
        description="Build client quotations, preview/export PDFs, track payment status history, and manage sequence-numbered billing."
        action={
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={clients.length === 0}
              onClick={() => openCreateModal("proposal")}
              className={secondaryBtnClass}
            >
              <Plus className="w-4 h-4" />
              New Proposal
            </button>
            <button
              type="button"
              disabled={clients.length === 0}
              onClick={() => openCreateModal("invoice")}
              className={primaryBtnClass}
            >
              <Plus className="w-4 h-4" />
              New Invoice
            </button>
          </div>
        }
      />

      <DemoDataNote
        text={
          isLiveSupabase
            ? "Sequence-backed numbering is active in Supabase. Online payment collection remains disabled until a payment provider (e.g., Stripe) is configured."
            : "Demo billing ledger active. Online payment collection is disabled until a payment provider is configured."
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <MetricTile label="Collected (Paid)" value={formatCurrency(summary.paid)} accent="emerald" />
        <MetricTile label="Pending Payment" value={formatCurrency(summary.pending)} accent="amber" />
        <MetricTile label="Overdue Balance" value={formatCurrency(summary.overdue)} accent="rose" />
      </div>

      {/* Tabs */}
      <div className="inline-flex items-center p-1 rounded-lg bg-[#0C1324] border border-slate-800 mb-5">
        <button
          type="button"
          onClick={() => setTab("proposals")}
          className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
            tab === "proposals" ? "bg-blue-600 text-white" : "text-slate-400 hover:text-slate-100"
          }`}
        >
          Proposals & Quotes ({proposals.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("invoices")}
          className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
            tab === "invoices" ? "bg-blue-600 text-white" : "text-slate-400 hover:text-slate-100"
          }`}
        >
          Invoices ({invoices.length})
        </button>
      </div>

      {tab === "proposals" ? (
        proposals.length === 0 ? (
          <EmptyState
            title="No proposals yet"
            description="Create a proposal draft for a client to send a quotation and convert it to an invoice."
          />
        ) : (
          <div className="rounded-xl border border-slate-800 bg-[#0C1324] overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="border-b border-slate-800 text-xs text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-medium">Number</th>
                  <th className="px-4 py-3 font-medium">Proposal</th>
                  <th className="px-4 py-3 font-medium">Valid Until</th>
                  <th className="px-4 py-3 font-medium text-right">Total</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {proposals.map((p) => {
                  const clientName = clients.find((c) => c.id === p.clientId)?.companyName ?? "Unknown";
                  const totals = calculateTotalLineItems(p.lineItems, p.taxRate);
                  return (
                    <tr key={p.id} className="hover:bg-slate-800/30 transition-colors">
                      <td className="px-4 py-3 font-mono text-xs text-slate-300 whitespace-nowrap">{p.number}</td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-100">{p.title}</div>
                        <div className="text-xs text-slate-400">
                          {clientName} · {p.lineItems.length} item(s)
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-400 tabular-nums whitespace-nowrap">
                        {p.validUntil}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-100 whitespace-nowrap">
                        {formatCurrency(totals.total)}
                      </td>
                      <td className="px-4 py-3">
                        <select
                          value={p.status}
                          aria-label={`Status for ${p.number}`}
                          onChange={(e) => onUpdateProposalStatus(p.id, e.target.value as ProposalStatus)}
                          className="rounded bg-[#060B16] border border-slate-700 px-2 py-1 text-xs text-slate-200"
                        >
                          <option value="Draft">Draft</option>
                          <option value="Sent">Sent</option>
                          <option value="Accepted">Accepted</option>
                          <option value="Declined">Declined</option>
                        </select>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2.5 text-xs">
                          <button
                            type="button"
                            onClick={() => setPreviewDoc({ type: "proposal", doc: p })}
                            className="text-slate-300 hover:text-white cursor-pointer"
                            title="Preview / Export PDF"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditProposal(p)}
                            className="text-slate-300 hover:text-cyan-300 cursor-pointer"
                            title="Edit proposal"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onConvertProposalToInvoice(p.id)}
                            className="inline-flex items-center gap-1 text-cyan-400 hover:text-cyan-300 font-medium cursor-pointer"
                          >
                            <ArrowRightLeft className="w-3.5 h-3.5" />
                            Convert
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteTarget({ type: "proposal", id: p.id, label: `${p.number} (${p.title})` })
                            }
                            className="text-slate-400 hover:text-rose-400 cursor-pointer"
                            title="Delete proposal"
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
        )
      ) : invoices.length === 0 ? (
        <EmptyState
          title="No invoices yet"
          description="Create an invoice directly or convert an accepted proposal."
        />
      ) : (
        <div className="rounded-xl border border-slate-800 bg-[#0C1324] overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="border-b border-slate-800 text-xs text-slate-400">
              <tr>
                <th className="px-4 py-3 font-medium">Number</th>
                <th className="px-4 py-3 font-medium">Invoice</th>
                <th className="px-4 py-3 font-medium">Due Date</th>
                <th className="px-4 py-3 font-medium text-right">Total</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {invoices.map((inv) => {
                const clientName = clients.find((c) => c.id === inv.clientId)?.companyName ?? "Unknown";
                const totals = calculateTotalLineItems(inv.lineItems, inv.taxRate);
                return (
                  <tr key={inv.id} className="hover:bg-slate-800/30 transition-colors">
                    <td className="px-4 py-3 font-mono text-xs text-slate-300 whitespace-nowrap">{inv.number}</td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-100">{inv.title}</div>
                      <div className="text-xs text-slate-400">
                        {clientName}
                        {inv.paidAt ? ` · Paid ${inv.paidAt}` : ""}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-400 tabular-nums whitespace-nowrap">
                      {inv.dueDate}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-100 whitespace-nowrap">
                      {formatCurrency(totals.total)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusText status={inv.status} />
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2.5 text-xs">
                        <button
                          type="button"
                          onClick={() => setPreviewDoc({ type: "invoice", doc: inv })}
                          className="text-slate-300 hover:text-white cursor-pointer"
                          title="Preview, Payment History & PDF"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditInvoice(inv)}
                          className="text-slate-300 hover:text-cyan-300 cursor-pointer"
                          title="Edit invoice"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <select
                          value={inv.status}
                          aria-label={`Payment status for ${inv.number}`}
                          onChange={(e) => onUpdateInvoiceStatus(inv.id, e.target.value as InvoiceStatus)}
                          className="rounded bg-[#060B16] border border-slate-700 px-2 py-1 text-xs text-slate-200"
                        >
                          <option value="Draft">Draft</option>
                          <option value="Pending">Pending</option>
                          <option value="Paid">Paid</option>
                          <option value="Overdue">Overdue</option>
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            setDeleteTarget({ type: "invoice", id: inv.id, label: `${inv.number} (${inv.title})` })
                          }
                          className="text-slate-400 hover:text-rose-400 cursor-pointer"
                          title="Delete invoice"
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

      {/* Printable Preview & PDF Modal */}
      <PrintableDocumentModal
        open={Boolean(previewDoc)}
        onClose={() => setPreviewDoc(null)}
        docType={previewDoc?.type ?? "invoice"}
        doc={previewDoc?.doc ?? null}
        client={previewDoc ? clients.find((c) => c.id === previewDoc.doc.clientId) : null}
        paymentHistory={paymentHistory}
      />

      {/* Safe Delete Confirmation Modal */}
      <ModalShell
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={`Delete ${deleteTarget?.type === "proposal" ? "Proposal" : "Invoice"}`}
        subtitle="Document sequence numbers are never reused."
      >
        {deleteTarget && (
          <div className="space-y-4">
            <p className="text-sm text-slate-300">
              Permanently delete <strong className="text-white">{deleteTarget.label}</strong>?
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
                    const ok =
                      deleteTarget.type === "proposal"
                        ? await onDeleteProposal(deleteTarget.id)
                        : await onDeleteInvoice(deleteTarget.id);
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

      {/* Create / Edit Proposal or Invoice Modal */}
      <ModalShell
        open={Boolean(modalMode)}
        onClose={() => setModalMode(null)}
        title={`${editingId ? "Edit" : "Create"} ${modalMode === "proposal" ? "Proposal / Quotation" : "Invoice"}`}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && <p className="text-xs text-rose-400">{formError}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <InputField label="Client">
              <select value={clientId} onChange={(e) => setClientId(e.target.value)} className={fieldClass}>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.companyName}
                  </option>
                ))}
              </select>
            </InputField>
            <InputField label={modalMode === "proposal" ? "Valid Until" : "Due Date"}>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className={fieldClass}
              />
            </InputField>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <InputField label="Title">
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Q1 Performance Marketing Retainer"
                  className={fieldClass}
                />
              </InputField>
            </div>
            <InputField label="Tax Rate (%)">
              <input
                type="number"
                min={0}
                max={40}
                value={taxRate}
                onChange={(e) => setTaxRate(e.target.value)}
                className={fieldClass}
              />
            </InputField>
          </div>

          <div className="space-y-2.5 pt-2 border-t border-slate-800">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-300">Line Items</span>
              <button
                type="button"
                onClick={() =>
                  setItems([
                    ...items,
                    { id: `li-${Date.now()}`, description: "", quantity: 1, unitPrice: 0 },
                  ])
                }
                className="text-xs text-cyan-400 hover:text-cyan-300 cursor-pointer"
              >
                + Add Item
              </button>
            </div>
            {items.map((item, idx) => (
              <div key={item.id} className="grid grid-cols-12 gap-2 items-center">
                <input
                  type="text"
                  placeholder="Service description"
                  value={item.description}
                  onChange={(e) => {
                    const next = [...items];
                    next[idx] = { ...item, description: e.target.value };
                    setItems(next);
                  }}
                  className={`${fieldClass} col-span-6`}
                />
                <input
                  type="number"
                  min={1}
                  aria-label="Quantity"
                  value={item.quantity}
                  onChange={(e) => {
                    const next = [...items];
                    next[idx] = { ...item, quantity: Math.max(1, Number(e.target.value) || 1) };
                    setItems(next);
                  }}
                  className={`${fieldClass} col-span-2`}
                />
                <input
                  type="number"
                  min={0}
                  aria-label="Unit price"
                  value={item.unitPrice}
                  onChange={(e) => {
                    const next = [...items];
                    next[idx] = { ...item, unitPrice: Math.max(0, Number(e.target.value) || 0) };
                    setItems(next);
                  }}
                  className={`${fieldClass} col-span-3`}
                />
                <button
                  type="button"
                  disabled={items.length === 1}
                  onClick={() => setItems(items.filter((i) => i.id !== item.id))}
                  aria-label="Remove line item"
                  className="col-span-1 p-2 text-slate-400 hover:text-rose-400 disabled:opacity-30 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          {modalMode === "proposal" && (
            <InputField label="Notes / Scope Terms">
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className={fieldClass}
              />
            </InputField>
          )}

          <div className="flex justify-between items-center pt-3 border-t border-slate-800 text-xs text-slate-300 font-mono tabular-nums">
            <span>
              Subtotal: {formatCurrency(draftTotal.subtotal)} · Tax: {formatCurrency(draftTotal.tax)}
            </span>
            <span className="text-sm font-semibold text-cyan-400">
              Total: {formatCurrency(draftTotal.total)}
            </span>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalMode(null)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={primaryBtnClass}>
              {saving ? "Saving..." : `Save ${modalMode === "proposal" ? "Proposal" : "Invoice"}`}
            </button>
          </div>
        </form>
      </ModalShell>
    </div>
  );
}
