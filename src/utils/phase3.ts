import type { Campaign, Client, Invoice, Lead } from "../types/domain";
import { calculateCPL, calculateTotalLineItems } from "./agencyMetrics";

// -----------------------------------------------------------------------------
// CSV Export (with spreadsheet formula-injection neutralization)
// -----------------------------------------------------------------------------

export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  const escaped = safe.replace(/"/g, '""');
  return /[",\r\n]/.test(escaped) ? `"${escaped}"` : escaped;
}

export function buildCsv(headers: string[], rows: Array<Array<unknown>>): string {
  const headerLine = headers.map(escapeCsvCell).join(",");
  const dataLines = rows.map((row) => row.map(escapeCsvCell).join(","));
  return [headerLine, ...dataLines].join("\r\n");
}

export function downloadCsvFile(filename: string, headers: string[], rows: Array<Array<unknown>>): void {
  const csv = buildCsv(headers, rows);
  const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  globalThis.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// -----------------------------------------------------------------------------
// Real Analytics Aggregations (zero hardcoded numbers)
// -----------------------------------------------------------------------------

export type AnalyticsRange = "1m" | "3m" | "6m" | "12m";

export interface MonthlyAnalyticsPoint {
  monthKey: string; // YYYY-MM
  month: string; // e.g. Dec 26
  collectedRevenue: number;
  billedRevenue: number;
  pendingRevenue: number;
  newClients: number;
  activeClients: number;
  leadsCreated: number;
}

export function getMonthBuckets(monthsCount: number, nowDate = new Date()): Array<{
  key: string;
  label: string;
  startIso: string;
  endIso: string;
}> {
  const count = Math.max(1, Math.min(24, Math.floor(monthsCount)));
  const buckets: Array<{ key: string; label: string; startIso: string; endIso: string }> = [];
  const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(nowDate.getUTCFullYear(), nowDate.getUTCMonth() - i, 1));
    const yr = d.getUTCFullYear();
    const mo = d.getUTCMonth();
    const key = `${yr}-${String(mo + 1).padStart(2, "0")}`;
    const label = `${monthNames[mo]} ${String(yr).slice(-2)}`;
    const startIso = `${key}-01`;
    const lastDay = new Date(Date.UTC(yr, mo + 1, 0)).getUTCDate();
    const endIso = `${key}-${String(lastDay).padStart(2, "0")}`;
    buckets.push({ key, label, startIso, endIso });
  }
  return buckets;
}

export function rangeToMonths(range: AnalyticsRange): number {
  if (range === "1m") return 1;
  if (range === "3m") return 3;
  if (range === "12m") return 12;
  return 6;
}

function toIsoDate(value: string | undefined | null): string {
  if (!value) return "";
  return value.trim().slice(0, 10);
}

export function computeMonthlyAnalytics(
  invoices: Invoice[],
  clients: Client[],
  leads: Lead[],
  range: AnalyticsRange,
  nowDate = new Date()
): MonthlyAnalyticsPoint[] {
  const buckets = getMonthBuckets(rangeToMonths(range), nowDate);

  return buckets.map((bucket) => {
    let collectedRevenue = 0;
    let billedRevenue = 0;
    let pendingRevenue = 0;

    for (const inv of invoices) {
      const total = calculateTotalLineItems(inv.lineItems, inv.taxRate).total;
      const issued = toIsoDate(inv.issuedDate);
      const paidDate = toIsoDate(inv.paidAt) || issued;

      if (issued.startsWith(bucket.key)) {
        billedRevenue += total;
        if (inv.status === "Pending" || inv.status === "Overdue") {
          pendingRevenue += total;
        }
      }
      if (inv.status === "Paid" && paidDate.startsWith(bucket.key)) {
        collectedRevenue += total;
      }
    }

    const newClients = clients.filter((c) => toIsoDate(c.joinedDate).startsWith(bucket.key)).length;
    const activeClients = clients.filter((c) => {
      const joined = toIsoDate(c.joinedDate);
      if (!joined) return c.status === "Active" || c.status === "Onboarding";
      return joined <= bucket.endIso && c.status !== "Paused";
    }).length;

    const leadsCreated = leads.filter((l) => toIsoDate(l.createdAt).startsWith(bucket.key)).length;

    return {
      monthKey: bucket.key,
      month: bucket.label,
      collectedRevenue: Math.round(collectedRevenue * 100) / 100,
      billedRevenue: Math.round(billedRevenue * 100) / 100,
      pendingRevenue: Math.round(pendingRevenue * 100) / 100,
      newClients,
      activeClients,
      leadsCreated,
    };
  });
}

export function filterRecordsByRange<T>(
  records: T[],
  getDate: (item: T) => string | undefined | null,
  range: AnalyticsRange,
  nowDate = new Date()
): T[] {
  const buckets = getMonthBuckets(rangeToMonths(range), nowDate);
  const startIso = buckets[0]?.startIso ?? "1970-01-01";
  const endIso = buckets[buckets.length - 1]?.endIso ?? "9999-12-31";
  return records.filter((item) => {
    const d = toIsoDate(getDate(item));
    if (!d) return false;
    return d >= startIso && d <= endIso;
  });
}

export function computeCampaignSummary(campaigns: Campaign[]): {
  totalBudget: number;
  totalSpend: number;
  totalLeads: number;
  totalClicks: number;
  totalImpressions: number;
  avgCpl: number;
  ctr: number;
  hasTrackedMetrics: boolean;
} {
  const totalBudget = campaigns.reduce((s, c) => s + (Number(c.budget) || 0), 0);
  const totalSpend = campaigns.reduce((s, c) => s + (Number(c.spend) || 0), 0);
  const totalLeads = campaigns.reduce((s, c) => s + (Number(c.leads) || 0), 0);
  const totalClicks = campaigns.reduce((s, c) => s + (Number(c.clicks) || 0), 0);
  const totalImpressions = campaigns.reduce((s, c) => s + (Number(c.impressions) || 0), 0);
  const hasTrackedMetrics =
    totalSpend > 0 || totalLeads > 0 || totalClicks > 0 || totalImpressions > 0;
  return {
    totalBudget: Math.round(totalBudget * 100) / 100,
    totalSpend: Math.round(totalSpend * 100) / 100,
    totalLeads,
    totalClicks,
    totalImpressions,
    avgCpl: calculateCPL(totalSpend, totalLeads),
    ctr: totalImpressions > 0 ? Math.round((totalClicks / totalImpressions) * 10000) / 100 : 0,
    hasTrackedMetrics,
  };
}

// -----------------------------------------------------------------------------
// Safe Relative Webhook Path Validator (prevents SSRF on server proxy)
// -----------------------------------------------------------------------------

export function isSafeWebhookPath(rawPath: string): boolean {
  const trimmed = rawPath.trim();
  if (!trimmed || !trimmed.startsWith("/")) return false;
  if (trimmed.startsWith("//") || trimmed.includes("://")) return false;
  if (trimmed.includes("..") || trimmed.includes("\\")) return false;
  if (/[\s\r\n]/.test(trimmed)) return false;
  return /^\/[A-Za-z0-9\-._~/]+$/.test(trimmed);
}

// -----------------------------------------------------------------------------
// Relationship Checks Before Safe Client Deletion
// -----------------------------------------------------------------------------

export interface ClientDependencyCounts {
  campaigns: number;
  proposals: number;
  invoices: number;
  serviceRequests: number;
  reports: number;
  total: number;
}

export function getClientDependencyCounts(
  clientId: string,
  collections: {
    campaigns: Array<{ clientId: string }>;
    proposals: Array<{ clientId: string }>;
    invoices: Array<{ clientId: string }>;
    serviceRequests: Array<{ clientId: string }>;
    clientReports: Array<{ clientId: string }>;
  }
): ClientDependencyCounts {
  const campaigns = collections.campaigns.filter((c) => c.clientId === clientId).length;
  const proposals = collections.proposals.filter((p) => p.clientId === clientId).length;
  const invoices = collections.invoices.filter((i) => i.clientId === clientId).length;
  const serviceRequests = collections.serviceRequests.filter((r) => r.clientId === clientId).length;
  const reports = collections.clientReports.filter((rep) => rep.clientId === clientId).length;
  return {
    campaigns,
    proposals,
    invoices,
    serviceRequests,
    reports,
    total: campaigns + proposals + invoices + serviceRequests + reports,
  };
}
