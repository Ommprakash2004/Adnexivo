import test from "node:test";
import assert from "node:assert/strict";
import {
  buildCsv,
  computeCampaignSummary,
  computeMonthlyAnalytics,
  escapeCsvCell,
  filterRecordsByRange,
  getClientDependencyCounts,
  isSafeWebhookPath,
} from "./phase3";
import { buildSimplePdfBytes } from "./pdfExport";
import { filterClientPortalData, generateAgencyInsights } from "./agencyMetrics";
import { EMPTY_AGENCY_STATE } from "../data/demoData";
import type { Campaign, Client, Invoice, Lead } from "../types/domain";

test("escapeCsvCell neutralizes spreadsheet formula injection and quotes commas/newlines", () => {
  assert.equal(escapeCsvCell("=SUM(A1:A2)"), "'=SUM(A1:A2)");
  assert.equal(escapeCsvCell("+cmd|'/C calc'!A0"), "'+cmd|'/C calc'!A0");
  assert.equal(escapeCsvCell("-1+2"), "'-1+2");
  assert.equal(escapeCsvCell("@HYPERLINK"), "'@HYPERLINK");
  assert.equal(escapeCsvCell('Acme, "Inc."'), '"Acme, ""Inc."""');
  assert.equal(escapeCsvCell("line1\nline2"), '"line1\nline2"');
  assert.equal(escapeCsvCell(null), "");
});

test("buildCsv outputs CRLF-delimited header and rows", () => {
  const csv = buildCsv(["Company", "Notes"], [["Acme", "=1+1"]]);
  assert.equal(csv, "Company,Notes\r\nAcme,'=1+1");
});

test("computeMonthlyAnalytics aggregates real invoices, client growth, and leads without hardcoded history", () => {
  const now = new Date("2026-12-15T00:00:00Z");
  const invoices: Invoice[] = [
    {
      id: "inv-1",
      number: "INV-2026-0001",
      clientId: "cli-1",
      title: "Dec Retainer",
      lineItems: [{ id: "li-1", description: "Retainer", quantity: 1, unitPrice: 3000 }],
      taxRate: 10,
      issuedDate: "2026-12-02",
      dueDate: "2026-12-15",
      status: "Paid",
      paidAt: "2026-12-10",
    },
    {
      id: "inv-2",
      number: "INV-2026-0002",
      clientId: "cli-1",
      title: "Nov Pending",
      lineItems: [{ id: "li-2", description: "Audit", quantity: 1, unitPrice: 1000 }],
      taxRate: 0,
      issuedDate: "2026-11-10",
      dueDate: "2026-11-25",
      status: "Pending",
    },
  ];
  const clients: Client[] = [
    {
      id: "cli-1",
      companyName: "Alpha Co",
      primaryContact: "Jane",
      email: "jane@alpha.co",
      phone: "",
      industry: "SaaS",
      website: "",
      services: [],
      monthlyRetainer: 3000,
      status: "Active",
      accountManager: "Admin",
      joinedDate: "2026-11-05",
      notes: "",
    },
  ];
  const leads: Lead[] = [
    {
      id: "l-1",
      company: "Beta",
      contactName: "Bob",
      email: "bob@beta.co",
      phone: "",
      industry: "Retail",
      source: "Website Form",
      stage: "New",
      estimatedValue: 2000,
      notes: "",
      lastContactedAt: "2026-12-01",
      createdAt: "2026-12-01",
    },
  ];

  const series = computeMonthlyAnalytics(invoices, clients, leads, "3m", now);
  assert.equal(series.length, 3);
  assert.equal(series[0].monthKey, "2026-10");
  assert.equal(series[0].activeClients, 0);
  assert.equal(series[1].monthKey, "2026-11");
  assert.equal(series[1].billedRevenue, 1000);
  assert.equal(series[1].pendingRevenue, 1000);
  assert.equal(series[1].newClients, 1);
  assert.equal(series[1].activeClients, 1);
  assert.equal(series[2].monthKey, "2026-12");
  assert.equal(series[2].collectedRevenue, 3300);
  assert.equal(series[2].leadsCreated, 1);
});

test("filterRecordsByRange filters strictly within the chosen window", () => {
  const now = new Date("2026-12-15T00:00:00Z");
  const rows = [
    { id: "old", date: "2026-01-10" },
    { id: "mid", date: "2026-10-15" },
    { id: "cur", date: "2026-12-01" },
  ];
  assert.deepEqual(
    filterRecordsByRange(rows, (r) => r.date, "3m", now).map((r) => r.id),
    ["mid", "cur"]
  );
  assert.deepEqual(
    filterRecordsByRange(rows, (r) => r.date, "1m", now).map((r) => r.id),
    ["cur"]
  );
});

test("computeCampaignSummary calculates totals, CPL, CTR, and tracks empty metrics honestly", () => {
  const empty = computeCampaignSummary([]);
  assert.equal(empty.hasTrackedMetrics, false);
  assert.equal(empty.ctr, 0);

  const sample: Campaign[] = [
    {
      id: "c1",
      clientId: "cli-1",
      name: "Search",
      platform: "Google Ads",
      objective: "Leads",
      budget: 2000,
      spend: 500,
      leads: 10,
      clicks: 250,
      impressions: 10000,
      status: "Active",
      startDate: "2026-12-01",
      lastModifiedAt: "2026-12-10",
    },
  ];
  const res = computeCampaignSummary(sample);
  assert.equal(res.hasTrackedMetrics, true);
  assert.equal(res.avgCpl, 50);
  assert.equal(res.ctr, 2.5);
});

test("isSafeWebhookPath accepts safe relative paths and rejects SSRF / traversal attempts", () => {
  assert.equal(isSafeWebhookPath("/webhook/lead-intake"), true);
  assert.equal(isSafeWebhookPath("/webhook-test/crm_v2"), true);
  assert.equal(isSafeWebhookPath("https://evil.example/hook"), false);
  assert.equal(isSafeWebhookPath("//evil.example/hook"), false);
  assert.equal(isSafeWebhookPath("/webhook/../admin"), false);
  assert.equal(isSafeWebhookPath("webhook/no-leading-slash"), false);
  assert.equal(isSafeWebhookPath("/webhook/has space"), false);
});

test("getClientDependencyCounts reports all linked records before client deletion", () => {
  const counts = getClientDependencyCounts("cli-1", {
    campaigns: [{ clientId: "cli-1" }, { clientId: "cli-2" }],
    proposals: [{ clientId: "cli-1" }],
    invoices: [{ clientId: "cli-1" }, { clientId: "cli-1" }],
    serviceRequests: [],
    clientReports: [{ clientId: "cli-1" }],
  });
  assert.equal(counts.total, 5);
  assert.equal(counts.invoices, 2);
  assert.equal(counts.campaigns, 1);
});

test("buildSimplePdfBytes emits a valid PDF 1.4 binary with escaped text", () => {
  const bytes = buildSimplePdfBytes([
    { text: "ADNEXIVO OS", size: 16, bold: true },
    { text: "INV-2026-0099", size: 10 },
    { text: "Paid Ads Management (Q4)", size: 9 },
  ]);
  const text = new TextDecoder().decode(bytes);
  assert.ok(text.startsWith("%PDF-1.4\n"));
  assert.ok(text.includes("INV-2026-0099"));
  assert.ok(text.includes("Paid Ads Management \\(Q4\\)"));
  assert.ok(text.includes("%%EOF"));
});

test("filterClientPortalData isolates proposals, invoices, and payment history per client", () => {
  const state = {
    ...EMPTY_AGENCY_STATE,
    clients: [
      {
        id: "cli-a",
        companyName: "A",
        primaryContact: "A",
        email: "a@a.com",
        phone: "",
        industry: "",
        website: "",
        services: [],
        monthlyRetainer: 0,
        status: "Active" as const,
        accountManager: "",
        joinedDate: "2026-12-01",
        notes: "",
      },
      {
        id: "cli-b",
        companyName: "B",
        primaryContact: "B",
        email: "b@b.com",
        phone: "",
        industry: "",
        website: "",
        services: [],
        monthlyRetainer: 0,
        status: "Active" as const,
        accountManager: "",
        joinedDate: "2026-12-01",
        notes: "",
      },
    ],
    proposals: [
      { id: "p-a", number: "PRP-1", clientId: "cli-a", title: "PA", lineItems: [], taxRate: 0, validUntil: "", status: "Draft" as const, createdAt: "", notes: "" },
      { id: "p-b", number: "PRP-2", clientId: "cli-b", title: "PB", lineItems: [], taxRate: 0, validUntil: "", status: "Draft" as const, createdAt: "", notes: "" },
    ],
    invoices: [
      { id: "i-a", number: "INV-1", clientId: "cli-a", title: "IA", lineItems: [], taxRate: 0, issuedDate: "", dueDate: "", status: "Pending" as const },
      { id: "i-b", number: "INV-2", clientId: "cli-b", title: "IB", lineItems: [], taxRate: 0, issuedDate: "", dueDate: "", status: "Pending" as const },
    ],
    invoicePaymentHistory: [
      { id: "h-a", invoiceId: "i-a", previousStatus: null, newStatus: "Pending" as const, note: "", changedBy: "Admin", createdAt: "" },
      { id: "h-b", invoiceId: "i-b", previousStatus: null, newStatus: "Pending" as const, note: "", changedBy: "Admin", createdAt: "" },
    ],
  };

  const scoped = filterClientPortalData(state, "cli-a");
  assert.deepEqual(scoped.proposals.map((p) => p.id), ["p-a"]);
  assert.deepEqual(scoped.paymentHistory.map((h) => h.id), ["h-a"]);
});

test("generateAgencyInsights respects configurable CPL alert threshold", () => {
  const state = {
    ...EMPTY_AGENCY_STATE,
    campaigns: [
      {
        id: "cmp-1",
        clientId: "cli-1",
        name: "Test Camp",
        platform: "Meta Ads" as const,
        objective: "Leads",
        budget: 1000,
        spend: 500,
        leads: 10, // $50 CPL
        clicks: 100,
        impressions: 5000,
        status: "Active" as const,
        startDate: "2026-12-01",
        lastModifiedAt: "2026-12-01",
      },
    ],
  };
  assert.equal(generateAgencyInsights(state, 65).some((i) => i.id === "insight-cpl"), false);
  assert.equal(generateAgencyInsights(state, 40).some((i) => i.id === "insight-cpl"), true);
});
