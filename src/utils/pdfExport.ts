import type { Client, Invoice, Proposal } from "../types/domain";
import { calculateTotalLineItems, formatCurrency } from "./agencyMetrics";

function escapePdfText(text: string): string {
  // Replace non-ASCII symbols cleanly for built-in Helvetica WinAnsi encoding
  const ascii = text
    .replace(/[—–]/g, "-")
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/→/g, "->")
    .replace(/[^\x20-\x7E]/g, " ");
  return ascii.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

/**
 * Generates a valid single-page PDF document (no external dependencies, works inside iframes).
 */
export function buildSimplePdfBytes(lines: Array<{ text: string; size?: number; bold?: boolean }>): Uint8Array {
  const pageHeight = 792;
  let y = pageHeight - 54;
  const commands: string[] = ["0.08 0.11 0.18 rg"];

  for (const line of lines) {
    const size = line.size ?? 10;
    if (y < 48) break;
    const fontKey = line.bold ? "/F2" : "/F1";
    const safe = escapePdfText(line.text);
    commands.push("BT", `${fontKey} ${size} Tf`, `48 ${y.toFixed(1)} Td`, `(${safe}) Tj`, "ET");
    y -= Math.max(14, size + 6);
  }

  const streamContent = commands.join("\n");
  const encoder = new TextEncoder();

  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>\nendobj\n",
    `4 0 obj\n<< /Length ${encoder.encode(streamContent).length} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
    "6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n",
  ];

  const chunks: string[] = ["%PDF-1.4\n"];
  const offsets: number[] = [0];
  let bytePos = encoder.encode(chunks[0]).length;

  for (const obj of objects) {
    offsets.push(bytePos);
    chunks.push(obj);
    bytePos += encoder.encode(obj).length;
  }

  const xrefStart = bytePos;
  chunks.push(`xref\n0 ${objects.length + 1}\n`);
  chunks.push("0000000000 65535 f \n");
  for (let i = 1; i <= objects.length; i++) {
    chunks.push(`${String(offsets[i]).padStart(10, "0")} 00000 n \n`);
  }
  chunks.push(
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`
  );

  return encoder.encode(chunks.join(""));
}

function triggerPdfDownload(filename: string, bytes: Uint8Array): void {
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const blob = new Blob([buffer], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  globalThis.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadBillingPdf(
  docType: "invoice" | "proposal",
  doc: Invoice | Proposal,
  client: Client | null | undefined
): void {
  const totals = calculateTotalLineItems(doc.lineItems, doc.taxRate);
  const isInvoice = docType === "invoice";
  const inv = doc as Invoice;
  const prp = doc as Proposal;

  const lines: Array<{ text: string; size?: number; bold?: boolean }> = [
    { text: "ADNEXIVO OS", size: 16, bold: true },
    { text: isInvoice ? "INVOICE" : "PROPOSAL / QUOTATION", size: 12, bold: true },
    { text: "------------------------------------------------------------------------------", size: 9 },
    { text: `Document #: ${doc.number}     Status: ${doc.status}`, size: 10, bold: true },
    { text: `Title: ${doc.title}`, size: 10 },
    {
      text: isInvoice
        ? `Issued: ${inv.issuedDate}     Due Date: ${inv.dueDate}${inv.paidAt ? `     Paid: ${inv.paidAt}` : ""}`
        : `Created: ${prp.createdAt}     Valid Until: ${prp.validUntil}`,
      size: 10,
    },
    { text: "" },
    { text: "BILL TO / CLIENT", size: 10, bold: true },
    { text: client ? `${client.companyName} (${client.primaryContact})` : "Client Account", size: 10 },
    ...(client?.email ? [{ text: `Email: ${client.email}`, size: 10 }] : []),
    ...(client?.phone ? [{ text: `Phone: ${client.phone}`, size: 10 }] : []),
    { text: "" },
    { text: "LINE ITEMS", size: 10, bold: true },
    { text: "------------------------------------------------------------------------------", size: 9 },
  ];

  for (const item of doc.lineItems) {
    const lineTotal = item.quantity * item.unitPrice;
    lines.push({
      text: `${item.description.slice(0, 48).padEnd(50)} ${item.quantity} x ${formatCurrency(item.unitPrice)} = ${formatCurrency(lineTotal)}`,
      size: 9,
    });
  }

  lines.push(
    { text: "------------------------------------------------------------------------------", size: 9 },
    { text: `Subtotal: ${formatCurrency(totals.subtotal)}`, size: 10 },
    { text: `Tax (${doc.taxRate}%): ${formatCurrency(totals.tax)}`, size: 10 },
    { text: `TOTAL DUE: ${formatCurrency(totals.total)}`, size: 12, bold: true }
  );

  if (!isInvoice && prp.notes) {
    lines.push({ text: "" }, { text: "NOTES", size: 10, bold: true }, { text: prp.notes.slice(0, 260), size: 9 });
  }

  if (isInvoice) {
    lines.push(
      { text: "" },
      { text: "Online payment collection is disabled until a payment provider is configured.", size: 9 }
    );
  }

  const bytes = buildSimplePdfBytes(lines);
  triggerPdfDownload(`${doc.number}.pdf`, bytes);
}
