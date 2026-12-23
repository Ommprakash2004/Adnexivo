import {
  LEAD_STAGES,
  type ActivityItem,
  type AgencyState,
  type Campaign,
  type CampaignPlatform,
  type ClientReport,
  type Invoice,
  type InvoicePaymentHistoryItem,
  type Lead,
  type LeadStage,
  type LineItem,
  type Proposal,
  type ServiceRequest,
} from "../types/domain";

export function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: value % 1 === 0 ? 0 : 2,
  }).format(value);
}

export function formatCompactNumber(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  return String(Math.round(value));
}

export function calculateCPL(spend: number, leads: number): number {
  if (!Number.isFinite(spend) || !Number.isFinite(leads) || leads <= 0 || spend <= 0) {
    return 0;
  }
  return Math.round((spend / leads) * 100) / 100;
}

export function calculateTotalLineItems(
  items: Pick<LineItem, "quantity" | "unitPrice">[],
  taxRate = 0
): { subtotal: number; tax: number; total: number } {
  const subtotal = items.reduce((sum, item) => {
    const qty = Number.isFinite(item.quantity) && item.quantity > 0 ? item.quantity : 0;
    const price = Number.isFinite(item.unitPrice) && item.unitPrice >= 0 ? item.unitPrice : 0;
    return sum + qty * price;
  }, 0);
  const safeTaxRate = Number.isFinite(taxRate) && taxRate >= 0 ? taxRate : 0;
  const tax = Math.round(subtotal * (safeTaxRate / 100) * 100) / 100;
  const total = Math.round((subtotal + tax) * 100) / 100;
  return {
    subtotal: Math.round(subtotal * 100) / 100,
    tax,
    total,
  };
}

export function calculateBudgetDelta(
  currentBudget: number,
  proposedBudget: number
): { absolute: number; percent: number; direction: "increase" | "decrease" | "unchanged" } {
  const absolute = Math.round((proposedBudget - currentBudget) * 100) / 100;
  const percent =
    currentBudget > 0
      ? Math.round(((proposedBudget - currentBudget) / currentBudget) * 1000) / 10
      : proposedBudget > 0
      ? 100
      : 0;
  const direction = absolute > 0 ? "increase" : absolute < 0 ? "decrease" : "unchanged";
  return { absolute, percent, direction };
}

export function requiresHumanApproval(
  action: "send_message" | "launch_campaign" | "change_budget" | "activate_workflow"
): boolean {
  // Policy: all external sends, launches, budget edits, and live workflow activations require human approval
  return (
    action === "send_message" ||
    action === "launch_campaign" ||
    action === "change_budget" ||
    action === "activate_workflow"
  );
}

export function computePipelineMetrics(leads: Lead[]): {
  stageCounts: Record<LeadStage, number>;
  stageValues: Record<LeadStage, number>;
  totalLeads: number;
  openPipelineValue: number;
  wonValue: number;
  winRate: number;
} {
  const stageCounts = LEAD_STAGES.reduce((acc, s) => {
    acc[s] = 0;
    return acc;
  }, {} as Record<LeadStage, number>);

  const stageValues = LEAD_STAGES.reduce((acc, s) => {
    acc[s] = 0;
    return acc;
  }, {} as Record<LeadStage, number>);

  for (const lead of leads) {
    stageCounts[lead.stage] += 1;
    stageValues[lead.stage] += lead.estimatedValue;
  }

  const openPipelineValue = leads
    .filter((l) => l.stage !== "Won" && l.stage !== "Lost")
    .reduce((sum, l) => sum + l.estimatedValue, 0);

  const wonCount = stageCounts.Won;
  const closedCount = wonCount + stageCounts.Lost;
  const winRate = closedCount > 0 ? Math.round((wonCount / closedCount) * 1000) / 10 : 0;

  return {
    stageCounts,
    stageValues,
    totalLeads: leads.length,
    openPipelineValue,
    wonValue: stageValues.Won,
    winRate,
  };
}

export function computePlatformBreakdown(campaigns: Campaign[]): Array<{
  platform: CampaignPlatform;
  campaigns: number;
  budget: number;
  spend: number;
  leads: number;
  cpl: number;
}> {
  const platforms: CampaignPlatform[] = ["Meta Ads", "Google Ads", "LinkedIn Ads", "TikTok Ads"];
  return platforms.map((platform) => {
    const group = campaigns.filter((c) => c.platform === platform);
    const budget = group.reduce((s, c) => s + c.budget, 0);
    const spend = group.reduce((s, c) => s + c.spend, 0);
    const leads = group.reduce((s, c) => s + c.leads, 0);
    return {
      platform,
      campaigns: group.length,
      budget,
      spend,
      leads,
      cpl: calculateCPL(spend, leads),
    };
  });
}

export function filterClientPortalData(
  state: Pick<AgencyState, "clients" | "campaigns" | "invoices" | "serviceRequests" | "clientReports"> & {
    proposals?: Proposal[];
    activities?: ActivityItem[];
    invoicePaymentHistory?: InvoicePaymentHistoryItem[];
  },
  clientId: string
): {
  client: AgencyState["clients"][number] | null;
  campaigns: Campaign[];
  proposals: Proposal[];
  invoices: Invoice[];
  serviceRequests: ServiceRequest[];
  reports: ClientReport[];
  activities: ActivityItem[];
  paymentHistory: InvoicePaymentHistoryItem[];
} {
  const client = state.clients.find((c) => c.id === clientId) ?? null;
  if (!client) {
    return {
      client: null,
      campaigns: [],
      proposals: [],
      invoices: [],
      serviceRequests: [],
      reports: [],
      activities: [],
      paymentHistory: [],
    };
  }
  const invoices = state.invoices.filter((i) => i.clientId === client.id);
  const invoiceIds = new Set(invoices.map((i) => i.id));
  return {
    client,
    campaigns: state.campaigns.filter((c) => c.clientId === client.id),
    proposals: (state.proposals ?? []).filter((p) => p.clientId === client.id),
    invoices,
    serviceRequests: state.serviceRequests.filter((r) => r.clientId === client.id),
    reports: state.clientReports.filter((rep) => rep.clientId === client.id),
    activities: state.activities ?? [],
    paymentHistory: (state.invoicePaymentHistory ?? []).filter((h) => invoiceIds.has(h.invoiceId)),
  };
}

export interface AgencyInsight {
  id: string;
  severity: "high" | "medium" | "low";
  category: "Campaigns" | "Billing" | "CRM" | "Approvals" | "Retention";
  title: string;
  detail: string;
  suggestedAction: string;
  targetModule: "campaigns" | "billing" | "crm" | "dashboard" | "clients";
}

export function generateAgencyInsights(
  state: AgencyState,
  cplThreshold = state.agencySettings?.cplAlertThreshold ?? 65
): AgencyInsight[] {
  const insights: AgencyInsight[] = [];
  const effectiveThreshold =
    Number.isFinite(cplThreshold) && cplThreshold > 0 ? cplThreshold : 65;

  const pendingApprovals = state.approvals.filter((a) => a.status === "Pending");
  if (pendingApprovals.length > 0) {
    insights.push({
      id: "insight-approvals",
      severity: "high",
      category: "Approvals",
      title: `${pendingApprovals.length} action${pendingApprovals.length > 1 ? "s" : ""} waiting for human approval`,
      detail: "Drafted outreach messages, launches, or budget adjustments are held until a reviewer approves them.",
      suggestedAction: "Open Approval Queue",
      targetModule: "dashboard",
    });
  }

  const overdueInvoices = state.invoices.filter((inv) => inv.status === "Overdue");
  if (overdueInvoices.length > 0) {
    const overdueTotal = overdueInvoices.reduce(
      (sum, inv) => sum + calculateTotalLineItems(inv.lineItems, inv.taxRate).total,
      0
    );
    insights.push({
      id: "insight-overdue",
      severity: "high",
      category: "Billing",
      title: `${overdueInvoices.length} overdue invoice${overdueInvoices.length > 1 ? "s" : ""} (${formatCurrency(overdueTotal)})`,
      detail: "Collecting overdue retainers will immediately improve agency cash flow this cycle.",
      suggestedAction: "Review Invoices",
      targetModule: "billing",
    });
  }

  const highCplCampaigns = state.campaigns.filter(
    (c) =>
      c.status === "Active" &&
      c.leads > 0 &&
      calculateCPL(c.spend, c.leads) > effectiveThreshold
  );
  if (highCplCampaigns.length > 0) {
    const worst = highCplCampaigns.sort(
      (a, b) => calculateCPL(b.spend, b.leads) - calculateCPL(a.spend, a.leads)
    )[0];
    insights.push({
      id: "insight-cpl",
      severity: "medium",
      category: "Campaigns",
      title: `High CPL detected on ${worst.name} (${formatCurrency(calculateCPL(worst.spend, worst.leads))}/lead)`,
      detail: `Cost per lead exceeds your ${formatCurrency(effectiveThreshold)} agency threshold. Consider creative refresh or audience tightening after client sign-off.`,
      suggestedAction: "Inspect Campaigns",
      targetModule: "campaigns",
    });
  }

  const atRiskClients = state.clients.filter((c) => c.status === "At Risk");
  if (atRiskClients.length > 0) {
    insights.push({
      id: "insight-risk",
      severity: "high",
      category: "Retention",
      title: `${atRiskClients.length} client account${atRiskClients.length > 1 ? "s" : ""} marked At Risk`,
      detail: `${atRiskClients.map((c) => c.companyName).join(", ")} should receive a proactive check-in and performance audit.`,
      suggestedAction: "Open Client Profiles",
      targetModule: "clients",
    });
  }

  const newLeads = state.leads.filter((l) => l.stage === "New");
  if (newLeads.length > 0) {
    insights.push({
      id: "insight-leads",
      severity: "medium",
      category: "CRM",
      title: `${newLeads.length} new inbound lead${newLeads.length > 1 ? "s" : ""} awaiting first outreach`,
      detail: "Fast response within 2 hours improves meeting booking conversion across paid and organic enquiries.",
      suggestedAction: "Open CRM Pipeline",
      targetModule: "crm",
    });
  }

  return insights;
}

export function validateEnquiryForm(input: {
  name: string;
  company: string;
  email: string;
  industry?: string;
  message: string;
}): {
  valid: boolean;
  errors: Partial<Record<"name" | "company" | "email" | "industry" | "message", string>>;
} {
  const errors: Partial<Record<"name" | "company" | "email" | "industry" | "message", string>> = {};
  if (!input.name.trim() || input.name.trim().length < 2) {
    errors.name = "Please enter your full name.";
  }
  if (!input.company.trim() || input.company.trim().length < 2) {
    errors.company = "Please enter your company name.";
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) {
    errors.email = "Please enter a valid work email address.";
  }
  if (input.industry !== undefined && input.industry.trim().length < 2) {
    errors.industry = "Please enter your industry.";
  }
  if (!input.message.trim() || input.message.trim().length < 10) {
    errors.message = "Share at least 10 characters about your goals.";
  }
  return { valid: Object.keys(errors).length === 0, errors };
}

export function validateCampaignForm(input: {
  name: string;
  clientId: string;
  budget: number;
}): { valid: boolean; errors: Partial<Record<"name" | "clientId" | "budget", string>> } {
  const errors: Partial<Record<"name" | "clientId" | "budget", string>> = {};
  if (!input.name.trim() || input.name.trim().length < 3) {
    errors.name = "Campaign name must be at least 3 characters.";
  }
  if (!input.clientId.trim()) {
    errors.clientId = "Please select a client account.";
  }
  if (!Number.isFinite(input.budget) || input.budget < 100) {
    errors.budget = "Budget must be at least $100.";
  }
  return { valid: Object.keys(errors).length === 0, errors };
}
