import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateCPL,
  calculateTotalLineItems,
  calculateBudgetDelta,
  requiresHumanApproval,
  computePipelineMetrics,
  computePlatformBreakdown,
  filterClientPortalData,
  generateAgencyInsights,
  validateEnquiryForm,
  validateCampaignForm,
} from "./agencyMetrics";
import { INITIAL_DEMO_STATE } from "../data/demoData";

test("calculateCPL computes cost per lead and guards against zero leads", () => {
  assert.equal(calculateCPL(1000, 20), 50);
  assert.equal(calculateCPL(9840, 124), 79.35);
  assert.equal(calculateCPL(500, 0), 0);
  assert.equal(calculateCPL(0, 10), 0);
});

test("calculateTotalLineItems handles quantities, unit prices, and tax", () => {
  const result = calculateTotalLineItems(
    [
      { quantity: 2, unitPrice: 1500 },
      { quantity: 1, unitPrice: 500 },
    ],
    10
  );
  assert.equal(result.subtotal, 3500);
  assert.equal(result.tax, 350);
  assert.equal(result.total, 3850);
});

test("calculateBudgetDelta reports increase, decrease, and unchanged accurately", () => {
  assert.deepEqual(calculateBudgetDelta(10000, 12500), {
    absolute: 2500,
    percent: 25,
    direction: "increase",
  });
  assert.deepEqual(calculateBudgetDelta(10000, 8000), {
    absolute: -2000,
    percent: -20,
    direction: "decrease",
  });
  assert.equal(calculateBudgetDelta(5000, 5000).direction, "unchanged");
});

test("requiresHumanApproval enforces approval gates for sensitive actions", () => {
  assert.equal(requiresHumanApproval("send_message"), true);
  assert.equal(requiresHumanApproval("launch_campaign"), true);
  assert.equal(requiresHumanApproval("change_budget"), true);
  assert.equal(requiresHumanApproval("activate_workflow"), true);
});

test("computePipelineMetrics computes open value and win rate from CRM leads", () => {
  const metrics = computePipelineMetrics(INITIAL_DEMO_STATE.leads);
  assert.equal(metrics.totalLeads, INITIAL_DEMO_STATE.leads.length);
  assert.equal(metrics.stageCounts.Won, 1);
  assert.equal(metrics.stageCounts.Lost, 1);
  assert.equal(metrics.winRate, 50);
  assert.ok(metrics.openPipelineValue > 0);
});

test("computePlatformBreakdown aggregates spend, leads, and CPL per platform", () => {
  const breakdown = computePlatformBreakdown(INITIAL_DEMO_STATE.campaigns);
  const meta = breakdown.find((b) => b.platform === "Meta Ads");
  assert.ok(meta);
  assert.equal(meta.leads, 408);
  assert.ok(meta.cpl > 0);
});

test("filterClientPortalData isolates records strictly to the selected client", () => {
  const scoped = filterClientPortalData(INITIAL_DEMO_STATE, "cli-1");
  assert.equal(scoped.client?.companyName, "Northstar Dental Group");
  assert.ok(scoped.campaigns.length > 0);
  assert.ok(scoped.campaigns.every((c) => c.clientId === "cli-1"));
  assert.ok(scoped.invoices.every((i) => i.clientId === "cli-1"));
  assert.ok(scoped.serviceRequests.every((r) => r.clientId === "cli-1"));

  const missing = filterClientPortalData(INITIAL_DEMO_STATE, "non-existent");
  assert.equal(missing.client, null);
  assert.equal(missing.campaigns.length, 0);
});

test("generateAgencyInsights flags pending approvals, overdue invoices, high CPL, and at-risk clients", () => {
  const insights = generateAgencyInsights(INITIAL_DEMO_STATE);
  const categories = new Set(insights.map((i) => i.category));
  assert.ok(categories.has("Approvals"));
  assert.ok(categories.has("Billing"));
  assert.ok(categories.has("Campaigns"));
  assert.ok(categories.has("Retention"));
  assert.ok(categories.has("CRM"));
});

test("validateEnquiryForm rejects incomplete input and accepts valid enquiries", () => {
  const bad = validateEnquiryForm({
    name: "A",
    company: "",
    email: "invalid",
    industry: "",
    message: "hi",
  });
  assert.equal(bad.valid, false);
  assert.ok(
    bad.errors.name &&
      bad.errors.company &&
      bad.errors.email &&
      bad.errors.industry &&
      bad.errors.message
  );

  const ok = validateEnquiryForm({
    name: "Elena Morales",
    company: "Northstar Dental",
    email: "elena@northstardental.example",
    industry: "Healthcare",
    message: "We want to scale Invisalign patient consultations.",
  });
  assert.equal(ok.valid, true);
});

test("validateCampaignForm enforces name, client, and minimum budget", () => {
  const bad = validateCampaignForm({ name: "Ad", clientId: "", budget: 50 });
  assert.equal(bad.valid, false);
  const ok = validateCampaignForm({ name: "Q1 Meta Retargeting", clientId: "cli-1", budget: 2500 });
  assert.equal(ok.valid, true);
});
