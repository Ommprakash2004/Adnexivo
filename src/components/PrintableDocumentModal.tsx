import React from "react";
import { Download, Printer } from "lucide-react";
import type { Client, Invoice, InvoicePaymentHistoryItem, Proposal } from "../types/domain";
import { calculateTotalLineItems, formatCurrency } from "../utils/agencyMetrics";
import { downloadBillingPdf } from "../utils/pdfExport";
import { ModalShell, StatusText, primaryBtnClass, secondaryBtnClass } from "./ui/Primitives";

interface PrintableDocumentModalProps {
  open: boolean;
  onClose: () => void;
  docType: "invoice" | "proposal";
  doc: Invoice | Proposal | null;
  client: Client | null | undefined;
  paymentHistory?: InvoicePaymentHistoryItem[];
}

export function PrintableDocumentModal({
  open,
  onClose,
  docType,
  doc,
  client,
  paymentHistory = [],
}: PrintableDocumentModalProps) {
  if (!doc) return null;

  const isInvoice = docType === "invoice";
  const inv = doc as Invoice;
  const prp = doc as Proposal;
  const totals = calculateTotalLineItems(doc.lineItems, doc.taxRate);
  const relevantHistory = isInvoice
    ? paymentHistory.filter((h) => h.invoiceId === inv.id)
    : [];

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title={`${isInvoice ? "Invoice" : "Proposal"} Preview — ${doc.number}`}
      subtitle="Print or download a real PDF copy. Safe preview mode with no external trackers."
      maxWidth="max-w-3xl"
    >
      <div className="space-y-6">
        {/* Document Sheet */}
        <div className="rounded-xl border border-slate-700/80 bg-[#0B0D12] p-6 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-slate-800">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-blue-400">
                AdNexivo OS
              </p>
              <h3 className="text-xl font-bold text-white font-display mt-1">
                {isInvoice ? "INVOICE" : "PROPOSAL / QUOTATION"}
              </h3>
              <p className="text-xs text-slate-400 mt-1 font-mono">{doc.number}</p>
            </div>
            <div className="sm:text-right space-y-1 text-xs">
              <div className="flex sm:justify-end">
                <StatusText status={doc.status} />
              </div>
              {isInvoice ? (
                <>
                  <p className="text-slate-400">
                    Issued: <span className="font-mono text-slate-200">{inv.issuedDate}</span>
                  </p>
                  <p className="text-slate-400">
                    Due Date: <span className="font-mono text-slate-200">{inv.dueDate}</span>
                  </p>
                  {inv.paidAt && (
                    <p className="text-emerald-400">
                      Paid: <span className="font-mono">{inv.paidAt}</span>
                    </p>
                  )}
                </>
              ) : (
                <>
                  <p className="text-slate-400">
                    Created: <span className="font-mono text-slate-200">{prp.createdAt}</span>
                  </p>
                  <p className="text-slate-400">
                    Valid Until: <span className="font-mono text-slate-200">{prp.validUntil}</span>
                  </p>
                </>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <p className="text-slate-500 uppercase tracking-wide mb-1">Prepared For</p>
              <p className="text-sm font-semibold text-white">
                {client?.companyName ?? "Client Account"}
              </p>
              {client?.primaryContact && <p className="text-slate-300">{client.primaryContact}</p>}
              {client?.email && <p className="text-slate-400">{client.email}</p>}
              {client?.phone && <p className="text-slate-400">{client.phone}</p>}
            </div>
            <div>
              <p className="text-slate-500 uppercase tracking-wide mb-1">Document Title</p>
              <p className="text-sm font-medium text-slate-100">{doc.title}</p>
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-800 rounded-lg">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#13161E] text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Description</th>
                  <th className="px-4 py-2.5 font-medium text-right">Qty</th>
                  <th className="px-4 py-2.5 font-medium text-right">Unit Price</th>
                  <th className="px-4 py-2.5 font-medium text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {doc.lineItems.map((item) => (
                  <tr key={item.id}>
                    <td className="px-4 py-2.5 text-slate-200">{item.description}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-300">
                      {item.quantity}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-300">
                      {formatCurrency(item.unitPrice)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-white">
                      {formatCurrency(item.quantity * item.unitPrice)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pt-2">
            <div className="text-xs text-slate-400 max-w-sm space-y-2">
              {!isInvoice && prp.notes && (
                <div>
                  <span className="text-slate-500 uppercase tracking-wide block mb-1">Notes</span>
                  <p className="text-slate-300 whitespace-pre-wrap">{prp.notes}</p>
                </div>
              )}
              {isInvoice && (
                <p className="rounded-lg border border-amber-500/25 bg-amber-950/20 px-3 py-2 text-amber-200/90">
                  Online payment collection is disabled until a payment provider (e.g., Stripe) is configured.
                </p>
              )}
            </div>

            <div className="w-full sm:w-64 space-y-1.5 text-xs font-mono tabular-nums">
              <div className="flex justify-between text-slate-400">
                <span>Subtotal</span>
                <span>{formatCurrency(totals.subtotal)}</span>
              </div>
              <div className="flex justify-between text-slate-400">
                <span>Tax ({doc.taxRate}%)</span>
                <span>{formatCurrency(totals.tax)}</span>
              </div>
              <div className="flex justify-between text-base font-bold text-cyan-400 pt-2 border-t border-slate-800">
                <span>Total</span>
                <span>{formatCurrency(totals.total)}</span>
              </div>
            </div>
          </div>

          {isInvoice && relevantHistory.length > 0 && (
            <div className="pt-4 border-t border-slate-800 space-y-2">
              <h4 className="text-xs font-semibold text-slate-200">Payment Status History</h4>
              <ul className="divide-y divide-slate-800/70 text-xs">
                {relevantHistory.map((h) => (
                  <li key={h.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-slate-300">
                      {h.previousStatus ? `${h.previousStatus} → ` : ""}
                      <strong className="text-white">{h.newStatus}</strong>
                      {h.note ? ` · ${h.note}` : ""}
                    </span>
                    <span className="font-mono text-slate-500">
                      {h.changedBy} · {h.createdAt}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button type="button" onClick={onClose} className={secondaryBtnClass}>
            Close
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className={secondaryBtnClass}
          >
            <Printer className="w-4 h-4" />
            Print View
          </button>
          <button
            type="button"
            onClick={() => downloadBillingPdf(docType, doc, client)}
            className={primaryBtnClass}
          >
            <Download className="w-4 h-4" />
            Download PDF
          </button>
        </div>
      </div>
    </ModalShell>
  );
}
