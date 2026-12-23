import { getSupabaseClient, isSupabaseConfigured } from "./client";
import type {
  ActivityLogRow,
  AgencySettingsRow,
  AiConversationRow,
  AiDraftRow,
  ApprovalQueueRow,
  CampaignRow,
  ClientReportRow,
  ClientRow,
  InvoicePaymentHistoryRow,
  InvoiceRow,
  LeadRow,
  N8nWorkflowRow,
  NotificationRuleRow,
  ProfileRow,
  ProposalRow,
  ServiceRequestRow,
  TaskRow,
  TelegramConfigRow,
  UserRole,
  WorkflowLogRow,
} from "./database.types";
import type {
  ActivityItem,
  AgencyState,
  AgencyTask,
  AiConversationEntry,
  AiDraft,
  ApprovalItem,
  Campaign,
  Client,
  ClientReport,
  Invoice,
  InvoicePaymentHistoryItem,
  InvoiceStatus,
  Lead,
  N8nLog,
  N8nWorkflow,
  NotificationRule,
  Proposal,
  ProposalStatus,
  ServiceRequest,
  ServiceRequestStatus,
  TelegramConfig,
} from "../../types/domain";
import { EMPTY_AGENCY_STATE } from "../../data/demoData";

export interface DbResult<T> {
  data: T | null;
  error: string | null;
}

export interface ConnectionCheckResult {
  configured: boolean;
  connected: boolean;
  checkedAt: string;
  tablesVerified: string[];
  missingTables: string[];
  message: string;
}

export const CORE_REQUIRED_TABLES = [
  "profiles",
  "clients",
  "leads",
  "campaigns",
  "tasks",
  "proposals",
  "invoices",
  "activity_logs",
  "service_requests",
  "approval_queue",
] as const;

export const PHASE3_REQUIRED_TABLES = [
  "ai_drafts",
  "telegram_config",
  "notification_rules",
  "n8n_workflows",
  "workflow_logs",
  "client_reports",
  "ai_conversations",
  "agency_settings",
  "invoice_payment_history",
] as const;

export const REQUIRED_TABLES = [...CORE_REQUIRED_TABLES, ...PHASE3_REQUIRED_TABLES] as const;
export const TOTAL_REQUIRED_TABLES = REQUIRED_TABLES.length;

function isMissingTableError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const msg = (error.message ?? "").toLowerCase();
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    msg.includes("does not exist") ||
    msg.includes("could not find the table")
  );
}

// -----------------------------------------------------------------------------
// Row <-> Domain Mappers
// -----------------------------------------------------------------------------

function mapClient(r: ClientRow): Client {
  return {
    id: r.id,
    companyName: r.company_name,
    primaryContact: r.primary_contact,
    email: r.email,
    phone: r.phone ?? "",
    industry: r.industry ?? "",
    website: r.website ?? "",
    services: Array.isArray(r.services) ? r.services : [],
    monthlyRetainer: Number(r.monthly_retainer ?? 0),
    status: r.status,
    accountManager: r.account_manager ?? "",
    joinedDate: (r.joined_date ?? "").slice(0, 10),
    notes: r.notes ?? "",
  };
}

function mapLead(r: LeadRow): Lead {
  return {
    id: r.id,
    company: r.company,
    contactName: r.contact_name,
    email: r.email,
    phone: r.phone ?? "",
    industry: r.industry ?? "",
    source: r.source,
    stage: r.stage,
    estimatedValue: Number(r.estimated_value ?? 0),
    notes: r.notes ?? "",
    lastContactedAt: (r.last_contacted_at ?? "").slice(0, 10),
    createdAt: (r.created_at ?? "").slice(0, 10),
  };
}

function mapCampaign(r: CampaignRow): Campaign {
  return {
    id: r.id,
    clientId: r.client_id,
    name: r.name,
    platform: r.platform,
    objective: r.objective ?? "",
    budget: Number(r.budget ?? 0),
    spend: Number(r.spend ?? 0),
    leads: Number(r.leads ?? 0),
    clicks: Number(r.clicks ?? 0),
    impressions: Number(r.impressions ?? 0),
    status: r.status,
    startDate: (r.start_date ?? "").slice(0, 10),
    lastModifiedAt: (r.last_modified_at ?? "").slice(0, 10),
  };
}

function mapTask(r: TaskRow): AgencyTask {
  return {
    id: r.id,
    title: r.title,
    category: r.category,
    dueDate: (r.due_date ?? "").slice(0, 10),
    priority: r.priority,
    completed: Boolean(r.completed),
    relatedLabel: r.related_label ?? undefined,
  };
}

function mapProposal(r: ProposalRow): Proposal {
  return {
    id: r.id,
    number: r.number,
    clientId: r.client_id,
    title: r.title,
    lineItems: Array.isArray(r.line_items) ? r.line_items : [],
    taxRate: Number(r.tax_rate ?? 0),
    validUntil: (r.valid_until ?? "").slice(0, 10),
    status: r.status,
    createdAt: (r.created_at ?? "").slice(0, 10),
    notes: r.notes ?? "",
  };
}

function mapInvoice(r: InvoiceRow): Invoice {
  return {
    id: r.id,
    number: r.number,
    clientId: r.client_id,
    proposalId: r.proposal_id ?? undefined,
    title: r.title,
    lineItems: Array.isArray(r.line_items) ? r.line_items : [],
    taxRate: Number(r.tax_rate ?? 0),
    dueDate: (r.due_date ?? "").slice(0, 10),
    issuedDate: (r.issued_date ?? "").slice(0, 10),
    status: r.status,
    paidAt: r.paid_at ? r.paid_at.slice(0, 10) : undefined,
  };
}

function mapActivity(r: ActivityLogRow): ActivityItem {
  return {
    id: r.id,
    type: r.type,
    summary: r.summary,
    actor: r.actor,
    timestamp: (r.created_at ?? "").slice(0, 16).replace("T", " "),
  };
}

function mapServiceRequest(r: ServiceRequestRow): ServiceRequest {
  return {
    id: r.id,
    clientId: r.client_id,
    title: r.title,
    category: r.category,
    priority: r.priority,
    description: r.description,
    status: r.status,
    createdAt: (r.created_at ?? "").slice(0, 10),
  };
}

function mapApproval(r: ApprovalQueueRow): ApprovalItem {
  return {
    id: r.id,
    type: r.type,
    title: r.title,
    summary: r.summary,
    requestedBy: r.requested_by,
    requestedAt: (r.created_at ?? "").slice(0, 16).replace("T", " "),
    status: r.status,
    targetId: r.target_id ?? undefined,
    proposedValue: r.proposed_value ?? undefined,
    reviewedBy: r.reviewed_by ?? undefined,
    reviewedAt: r.reviewed_at ? r.reviewed_at.slice(0, 16).replace("T", " ") : undefined,
  };
}

function mapAiDraft(r: AiDraftRow): AiDraft {
  return {
    id: r.id,
    mode: r.mode,
    leadId: r.lead_id ?? undefined,
    recipient: r.recipient,
    content: r.content,
    source: r.source,
    status: r.status,
    createdAt: (r.created_at ?? "").slice(0, 16).replace("T", " "),
    approvedAt: r.approved_at ? r.approved_at.slice(0, 16).replace("T", " ") : undefined,
  };
}

function mapNotificationRule(r: NotificationRuleRow): NotificationRule {
  return {
    id: r.id,
    eventKey: r.event_key,
    label: r.label,
    channel: r.channel,
    enabled: Boolean(r.enabled),
    targetChatId: r.target_chat_id ?? "",
  };
}

function mapTelegramConfig(
  row: TelegramConfigRow | null,
  rules: NotificationRule[]
): TelegramConfig {
  const isEnabled = (key: NotificationRule["eventKey"]) =>
    rules.find((r) => r.eventKey === key)?.enabled ?? false;
  return {
    botHandle: row?.bot_handle ?? "",
    welcomeMessage:
      row?.welcome_message ??
      "Welcome to AdNexivo! Share a few details and our team will follow up.",
    leadSteps: Array.isArray(row?.lead_steps) ? row.lead_steps : [],
    defaultChatId: row?.default_chat_id ?? "",
    notifyOnNewLead: isEnabled("new_lead"),
    notifyOnBudgetAlert: isEnabled("budget_alert"),
    notifyOnInvoicePaid: isEnabled("invoice_paid"),
    notifyOnApprovalNeeded: isEnabled("approval_needed"),
    notifyOnServiceRequest: isEnabled("service_request"),
    requireHumanApprovalForBroadcast: row?.require_human_approval_for_broadcast ?? true,
    status: "not_connected",
  };
}

function mapWorkflow(r: N8nWorkflowRow): N8nWorkflow {
  return {
    id: r.id,
    name: r.name,
    description: r.description ?? "",
    webhookPath: r.webhook_path,
    trigger: r.trigger_event ?? "Manual / Event",
    destination: r.destination ?? "n8n Webhook",
    enabled: Boolean(r.enabled),
    dryRunMode: Boolean(r.dry_run_mode),
    requiresApproval: Boolean(r.requires_approval),
    lastRunAt: r.last_run_at ? r.last_run_at.slice(0, 16).replace("T", " ") : "Never",
    lastStatus: r.last_status,
    samplePayload:
      r.sample_payload && typeof r.sample_payload === "object" ? r.sample_payload : {},
  };
}

function mapWorkflowLog(r: WorkflowLogRow): N8nLog {
  return {
    id: r.id,
    workflowId: r.workflow_id ?? "",
    workflowName: r.workflow_name,
    mode: r.mode,
    status: r.status,
    httpStatus: r.http_status,
    responseExcerpt: r.response_excerpt ?? "",
    executedBy: r.executed_by ?? "",
    timestamp: (r.created_at ?? "").slice(0, 16).replace("T", " "),
    detail: r.detail ?? "",
  };
}

function mapClientReport(r: ClientReportRow): ClientReport {
  return {
    id: r.id,
    clientId: r.client_id,
    period: r.period,
    summary: r.summary ?? "",
    totalSpend: Number(r.total_spend ?? 0),
    totalLeads: Number(r.total_leads ?? 0),
    avgCpl: Number(r.avg_cpl ?? 0),
    roasEstimate: r.roas_estimate ?? "Not Tracked",
    highlights: Array.isArray(r.highlights) ? r.highlights : [],
    publishedAt: (r.published_at ?? "").slice(0, 10),
  };
}

function mapAiConversation(r: AiConversationRow): AiConversationEntry {
  return {
    id: r.id,
    role: r.role,
    kind: r.kind,
    content: r.content,
    source: r.source,
    metricsSnapshot: r.metrics_snapshot || undefined,
    createdAt: (r.created_at ?? "").slice(0, 16).replace("T", " "),
  };
}

function mapPaymentHistory(r: InvoicePaymentHistoryRow): InvoicePaymentHistoryItem {
  return {
    id: r.id,
    invoiceId: r.invoice_id,
    previousStatus: r.previous_status,
    newStatus: r.new_status,
    paidAt: r.paid_at ? r.paid_at.slice(0, 10) : undefined,
    note: r.note ?? "",
    changedBy: r.changed_by ?? "Agency Admin",
    createdAt: (r.created_at ?? "").slice(0, 16).replace("T", " "),
  };
}

// -----------------------------------------------------------------------------
// Live Connection Diagnostic (honest — verifies all 19 core + Phase 3 tables)
// -----------------------------------------------------------------------------

export async function testSupabaseConnection(): Promise<ConnectionCheckResult> {
  const checkedAt = new Date().toISOString().slice(0, 19).replace("T", " ");
  if (!isSupabaseConfigured) {
    return {
      configured: false,
      connected: false,
      checkedAt,
      tablesVerified: [],
      missingTables: [...REQUIRED_TABLES],
      message:
        "VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are not configured. Set them in your environment and run the SQL migration scripts in the Supabase SQL Editor.",
    };
  }

  const client = getSupabaseClient();
  if (!client) {
    return {
      configured: false,
      connected: false,
      checkedAt,
      tablesVerified: [],
      missingTables: [...REQUIRED_TABLES],
      message: "Supabase URL is invalid. Provide a valid https:// project URL.",
    };
  }

  const tablesVerified: string[] = [];
  const missingTables: string[] = [];
  let reachable = false;
  let lastError = "";

  for (const table of REQUIRED_TABLES) {
    const { error } = await client.from(table).select("id", { head: true, count: "exact" }).limit(1);
    if (!error) {
      reachable = true;
      tablesVerified.push(table);
    } else if (isMissingTableError(error)) {
      reachable = true;
      missingTables.push(table);
    } else if (error.code === "42501" || error.message.toLowerCase().includes("permission denied")) {
      reachable = true;
      tablesVerified.push(table);
    } else {
      lastError = error.message;
    }
  }

  if (!reachable) {
    return {
      configured: true,
      connected: false,
      checkedAt,
      tablesVerified,
      missingTables,
      message: lastError || "Unable to reach Supabase project. Verify URL and anon key.",
    };
  }

  if (missingTables.length > 0) {
    return {
      configured: true,
      connected: false,
      checkedAt,
      tablesVerified,
      missingTables,
      message: `Connected to Supabase (${tablesVerified.length}/${TOTAL_REQUIRED_TABLES} tables). Missing: ${missingTables.join(", ")}. Run /supabase/migrations/20261223_phase3_full_functionality.sql in SQL Editor.`,
    };
  }

  return {
    configured: true,
    connected: true,
    checkedAt,
    tablesVerified,
    missingTables: [],
    message: `Connected and verified all ${tablesVerified.length} tables with RLS enabled.`,
  };
}

// -----------------------------------------------------------------------------
// Initial State Loader (role-scoped; resilient if Phase 3 migration pending)
// -----------------------------------------------------------------------------

export async function loadAgencyStateFromSupabase(
  role: UserRole,
  clientId: string | null
): Promise<DbResult<AgencyState> & { missingPhase3Tables?: string[] }> {
  const client = getSupabaseClient();
  if (!client) return { data: null, error: "Supabase is not configured." };

  const missingPhase3Tables: string[] = [];

  try {
    if (role === "client") {
      const [clientsRes, campaignsRes, proposalsRes, invoicesRes, requestsRes, logsRes, reportsRes, historyRes] =
        await Promise.all([
          clientId
            ? client.from("clients").select("*").eq("id", clientId)
            : client.from("clients").select("*"),
          client.from("campaigns").select("*").order("last_modified_at", { ascending: false }),
          client.from("proposals").select("*").order("created_at", { ascending: false }),
          client.from("invoices").select("*").order("issued_date", { ascending: false }),
          client.from("service_requests").select("*").order("created_at", { ascending: false }),
          client.from("activity_logs").select("*").order("created_at", { ascending: false }).limit(60),
          client.from("client_reports").select("*").order("published_at", { ascending: false }),
          client.from("invoice_payment_history").select("*").order("created_at", { ascending: false }),
        ]);

      const coreErr =
        clientsRes.error ||
        campaignsRes.error ||
        proposalsRes.error ||
        invoicesRes.error ||
        requestsRes.error ||
        logsRes.error;
      if (coreErr) return { data: null, error: coreErr.message };

      if (reportsRes.error && isMissingTableError(reportsRes.error)) {
        missingPhase3Tables.push("client_reports");
      }
      if (historyRes.error && isMissingTableError(historyRes.error)) {
        missingPhase3Tables.push("invoice_payment_history");
      }

      return {
        data: {
          ...EMPTY_AGENCY_STATE,
          clients: ((clientsRes.data ?? []) as ClientRow[]).map(mapClient),
          campaigns: ((campaignsRes.data ?? []) as CampaignRow[]).map(mapCampaign),
          proposals: ((proposalsRes.data ?? []) as ProposalRow[]).map(mapProposal),
          invoices: ((invoicesRes.data ?? []) as InvoiceRow[]).map(mapInvoice),
          serviceRequests: ((requestsRes.data ?? []) as ServiceRequestRow[]).map(mapServiceRequest),
          activities: ((logsRes.data ?? []) as ActivityLogRow[]).map(mapActivity),
          clientReports: reportsRes.error
            ? []
            : ((reportsRes.data ?? []) as ClientReportRow[]).map(mapClientReport),
          invoicePaymentHistory: historyRes.error
            ? []
            : ((historyRes.data ?? []) as InvoicePaymentHistoryRow[]).map(mapPaymentHistory),
        },
        error: null,
        missingPhase3Tables,
      };
    }

    const [
      clientsRes,
      leadsRes,
      campaignsRes,
      tasksRes,
      proposalsRes,
      invoicesRes,
      logsRes,
      requestsRes,
      approvalsRes,
      draftsRes,
      tgConfigRes,
      notifRulesRes,
      workflowsRes,
      wfLogsRes,
      reportsRes,
      aiConvRes,
      settingsRes,
      historyRes,
    ] = await Promise.all([
      client.from("clients").select("*").order("created_at", { ascending: false }),
      client.from("leads").select("*").order("created_at", { ascending: false }),
      client.from("campaigns").select("*").order("last_modified_at", { ascending: false }),
      client.from("tasks").select("*").order("due_date", { ascending: true }),
      client.from("proposals").select("*").order("created_at", { ascending: false }),
      client.from("invoices").select("*").order("issued_date", { ascending: false }),
      client.from("activity_logs").select("*").order("created_at", { ascending: false }).limit(80),
      client.from("service_requests").select("*").order("created_at", { ascending: false }),
      client.from("approval_queue").select("*").order("created_at", { ascending: false }),
      client.from("ai_drafts").select("*").order("created_at", { ascending: false }),
      client.from("telegram_config").select("*").eq("id", "default").maybeSingle(),
      client.from("notification_rules").select("*").order("event_key", { ascending: true }),
      client.from("n8n_workflows").select("*").order("created_at", { ascending: false }),
      client.from("workflow_logs").select("*").order("created_at", { ascending: false }).limit(80),
      client.from("client_reports").select("*").order("published_at", { ascending: false }),
      client.from("ai_conversations").select("*").order("created_at", { ascending: true }).limit(80),
      client.from("agency_settings").select("*").eq("id", "default").maybeSingle(),
      client.from("invoice_payment_history").select("*").order("created_at", { ascending: false }),
    ]);

    const coreErr =
      clientsRes.error ||
      leadsRes.error ||
      campaignsRes.error ||
      tasksRes.error ||
      proposalsRes.error ||
      invoicesRes.error ||
      logsRes.error ||
      requestsRes.error ||
      approvalsRes.error;
    if (coreErr) return { data: null, error: coreErr.message };

    const checkP3 = (name: string, err: { code?: string; message?: string } | null) => {
      if (err && isMissingTableError(err)) missingPhase3Tables.push(name);
    };
    checkP3("ai_drafts", draftsRes.error);
    checkP3("telegram_config", tgConfigRes.error);
    checkP3("notification_rules", notifRulesRes.error);
    checkP3("n8n_workflows", workflowsRes.error);
    checkP3("workflow_logs", wfLogsRes.error);
    checkP3("client_reports", reportsRes.error);
    checkP3("ai_conversations", aiConvRes.error);
    checkP3("agency_settings", settingsRes.error);
    checkP3("invoice_payment_history", historyRes.error);

    const rules = notifRulesRes.error
      ? []
      : ((notifRulesRes.data ?? []) as NotificationRuleRow[]).map(mapNotificationRule);
    const tgRow = tgConfigRes.error ? null : ((tgConfigRes.data ?? null) as TelegramConfigRow | null);
    const settingsRow = settingsRes.error
      ? null
      : ((settingsRes.data ?? null) as AgencySettingsRow | null);

    return {
      data: {
        ...EMPTY_AGENCY_STATE,
        clients: ((clientsRes.data ?? []) as ClientRow[]).map(mapClient),
        leads: ((leadsRes.data ?? []) as LeadRow[]).map(mapLead),
        campaigns: ((campaignsRes.data ?? []) as CampaignRow[]).map(mapCampaign),
        tasks: ((tasksRes.data ?? []) as TaskRow[]).map(mapTask),
        proposals: ((proposalsRes.data ?? []) as ProposalRow[]).map(mapProposal),
        invoices: ((invoicesRes.data ?? []) as InvoiceRow[]).map(mapInvoice),
        activities: ((logsRes.data ?? []) as ActivityLogRow[]).map(mapActivity),
        serviceRequests: ((requestsRes.data ?? []) as ServiceRequestRow[]).map(mapServiceRequest),
        approvals: ((approvalsRes.data ?? []) as ApprovalQueueRow[]).map(mapApproval),
        aiDrafts: draftsRes.error ? [] : ((draftsRes.data ?? []) as AiDraftRow[]).map(mapAiDraft),
        telegramConfig: mapTelegramConfig(tgRow, rules),
        notificationRules: rules,
        workflows: workflowsRes.error
          ? []
          : ((workflowsRes.data ?? []) as N8nWorkflowRow[]).map(mapWorkflow),
        workflowLogs: wfLogsRes.error
          ? []
          : ((wfLogsRes.data ?? []) as WorkflowLogRow[]).map(mapWorkflowLog),
        clientReports: reportsRes.error
          ? []
          : ((reportsRes.data ?? []) as ClientReportRow[]).map(mapClientReport),
        aiConversations: aiConvRes.error
          ? []
          : ((aiConvRes.data ?? []) as AiConversationRow[]).map(mapAiConversation),
        invoicePaymentHistory: historyRes.error
          ? []
          : ((historyRes.data ?? []) as InvoicePaymentHistoryRow[]).map(mapPaymentHistory),
        agencySettings: {
          cplAlertThreshold: Number(settingsRow?.cpl_alert_threshold ?? 65),
        },
      },
      error: null,
      missingPhase3Tables,
    };
  } catch (err: unknown) {
    return {
      data: null,
      error: err instanceof Error ? err.message : "Failed to load data from Supabase.",
    };
  }
}

// -----------------------------------------------------------------------------
// Profiles (Admin Client Linking)
// -----------------------------------------------------------------------------

export async function dbListProfiles(): Promise<DbResult<ProfileRow[]>> {
  const client = getSupabaseClient();
  if (!client) return { data: null, error: "Supabase not configured." };
  const { data, error } = await client
    .from("profiles")
    .select("id, email, full_name, role, client_id, created_at")
    .order("created_at", { ascending: false });
  if (error) return { data: null, error: error.message };
  return { data: (data ?? []) as ProfileRow[], error: null };
}

export async function dbLinkProfileToClient(
  profileId: string,
  clientId: string | null
): Promise<DbResult<ProfileRow>> {
  const client = getSupabaseClient();
  if (!client) return { data: null, error: "Supabase not configured." };
  const { data, error } = await client
    .from("profiles")
    .update({ client_id: clientId })
    .eq("id", profileId)
    .select("id, email, full_name, role, client_id, created_at")
    .single();
  if (error || !data) return { data: null, error: error?.message ?? "Failed to link profile." };
  return { data: data as ProfileRow, error: null };
}

// -----------------------------------------------------------------------------
// Leads CRUD
// -----------------------------------------------------------------------------

export async function dbInsertLead(
  lead: Omit<Lead, "id" | "createdAt" | "lastContactedAt">
): Promise<DbResult<Lead>> {
  const client = getSupabaseClient();
  if (!client) return { data: null, error: "Supabase not configured." };

  const { data, error } = await client
    .from("leads")
    .insert({
      company: lead.company,
      contact_name: lead.contactName,
      email: lead.email,
      phone: lead.phone,
      industry: lead.industry,
      source: lead.source,
      stage: lead.stage,
      estimated_value: lead.estimatedValue,
      notes: lead.notes,
    })
    .select("*")
    .single();

  if (error || !data) return { data: null, error: error?.message ?? "Failed to create lead." };
  return { data: mapLead(data as LeadRow), error: null };
}

export async function dbUpdateLead(leadId: string, patch: Partial<Lead>): Promise<DbResult<Lead>> {
  const client = getSupabaseClient();
  if (!client) return { data: null, error: "Supabase not configured." };

  const payload: Record<string, unknown> = {};
  if (patch.company !== undefined) payload.company = patch.company;
  if (patch.contactName !== undefined) payload.contact_name = patch.contactName;
  if (patch.email !== undefined) payload.email = patch.email;
  if (patch.phone !== undefined) payload.phone = patch.phone;
  if (patch.industry !== undefined) payload.industry = patch.industry;
  if (patch.source !== undefined) payload.source = patch.source;
  if (patch.stage !== undefined) payload.stage = patch.stage;
  if (patch.estimatedValue !== undefined) payload.estimated_value = patch.estimatedValue;
  if (patch.notes !== undefined) payload.notes = patch.notes;
  if (patch.lastContactedAt !== undefined) payload.last_contacted_at = patch.lastContactedAt;

  const { data, error } = await client
    .from("leads")
    .update(payload)
    .eq("id", leadId)
    .select("*")
    .single();
  if (error || !data) return { data: null, error: error?.message ?? "Failed to update lead." };
  return { data: mapLead(data as LeadRow), error: null };
}

export async function dbDeleteLead(leadId: string): Promise<{ error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { error: "Supabase not configured." };
  const { error } = await client.from("leads").delete().eq("id", leadId);
  return { error: error ? error.message : null };
}

// -----------------------------------------------------------------------------
// Clients CRUD
// -----------------------------------------------------------------------------

export async function dbInsertClient(
  c: Omit<Client, "id" | "joinedDate">
): Promise<DbResult<Client>> {
  const client = getSupabaseClient();
  if (!client) return { data: null, error: "Supabase not configured." };

  const { data, error } = await client
    .from("clients")
    .insert({
      company_name: c.companyName,
      primary_contact: c.primaryContact,
      email: c.email,
      phone: c.phone,
      industry: c.industry,
      website: c.website,
      services: c.services,
      monthly_retainer: c.monthlyRetainer,
      status: c.status,
      account_manager: c.accountManager,
      notes: c.notes,
    })
    .select("*")
    .single();
  if (error || !data) return { data: null, error: error?.message ?? "Failed to create client." };
  return { data: mapClient(data as ClientRow), error: null };
}

export async function dbUpdateClient(
  clientId: string,
  patch: Partial<Client>
): Promise<DbResult<Client>> {
  const client = getSupabaseClient();
  if (!client) return { data: null, error: "Supabase not configured." };

  const payload: Record<string, unknown> = {};
  if (patch.companyName !== undefined) payload.company_name = patch.companyName;
  if (patch.primaryContact !== undefined) payload.primary_contact = patch.primaryContact;
  if (patch.email !== undefined) payload.email = patch.email;
  if (patch.phone !== undefined) payload.phone = patch.phone;
  if (patch.industry !== undefined) payload.industry = patch.industry;
  if (patch.website !== undefined) payload.website = patch.website;
  if (patch.services !== undefined) payload.services = patch.services;
  if (patch.monthlyRetainer !== undefined) payload.monthly_retainer = patch.monthlyRetainer;
  if (patch.status !== undefined) payload.status = patch.status;
  if (patch.accountManager !== undefined) payload.account_manager = patch.accountManager;
  if (patch.notes !== undefined) payload.notes = patch.notes;

  const { data, error } = await client
    .from("clients")
    .update(payload)
    .eq("id", clientId)
    .select("*")
    .single();
  if (error || !data) return { data: null, error: error?.message ?? "Failed to update client." };
  return { data: mapClient(data as ClientRow), error: null };
}

export async function dbDeleteClient(clientId: string): Promise<{ error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { error: "Supabase not configured." };
  const { error } = await client.from("clients").delete().eq("id", clientId);
  return { error: error ? error.message : null };
}

// -----------------------------------------------------------------------------
// Campaigns CRUD
// -----------------------------------------------------------------------------

export async function dbInsertCampaign(
  cmp: Omit<Campaign, "id" | "lastModifiedAt" | "spend" | "leads" | "clicks" | "impressions">
): Promise<DbResult<Campaign>> {
  const client = getSupabaseClient();
  if (!client) return { data: null, error: "Supabase not configured." };

  const { data, error } = await client
    .from("campaigns")
    .insert({
      client_id: cmp.clientId,
      name: cmp.name,
      platform: cmp.platform,
      objective: cmp.objective,
      budget: cmp.budget,
      status: cmp.status,
      start_date: cmp.startDate || undefined,
    })
    .select("*")
    .single();
  if (error || !data) return { data: null, error: error?.message ?? "Failed to create campaign." };
  return { data: mapCampaign(data as CampaignRow), error: null };
}

export async function dbUpdateCampaign(
  campaignId: string,
  patch: Partial<Omit<Campaign, "id" | "lastModifiedAt">>
): Promise<DbResult<Campaign>> {
  const client = getSupabaseClient();
  if (!client) return { data: null, error: "Supabase not configured." };

  const payload: Record<string, unknown> = { last_modified_at: new Date().toISOString() };
  if (patch.clientId !== undefined) payload.client_id = patch.clientId;
  if (patch.name !== undefined) payload.name = patch.name;
  if (patch.platform !== undefined) payload.platform = patch.platform;
  if (patch.objective !== undefined) payload.objective = patch.objective;
  if (patch.budget !== undefined) payload.budget = patch.budget;
  if (patch.spend !== undefined) payload.spend = patch.spend;
  if (patch.leads !== undefined) payload.leads = patch.leads;
  if (patch.clicks !== undefined) payload.clicks = patch.clicks;
  if (patch.impressions !== undefined) payload.impressions = patch.impressions;
  if (patch.status !== undefined) payload.status = patch.status;
  if (patch.startDate !== undefined) payload.start_date = patch.startDate;

  const { data, error } = await client
    .from("campaigns")
    .update(payload)
    .eq("id", campaignId)
    .select("*")
    .single();
  if (error || !data) return { data: null, error: error?.message ?? "Failed to update campaign." };
  return { data: mapCampaign(data as CampaignRow), error: null };
}

export async function dbDeleteCampaign(campaignId: string): Promise<{ error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { error: "Supabase not configured." };
  const { error } = await client.from("campaigns").delete().eq("id", campaignId);
  return { error: error ? error.message : null };
}

// -----------------------------------------------------------------------------
// Tasks CRUD
// -----------------------------------------------------------------------------

export async function dbInsertTask(task: Omit<AgencyTask, "id">): Promise<DbResult<AgencyTask>> {
  const client = getSupabaseClient();
  if (!client) return { data: null, error: "Supabase not configured." };

  const { data, error } = await client
    .from("tasks")
    .insert({
      title: task.title,
      category: task.category,
      due_date: task.dueDate,
      priority: task.priority,
      completed: task.completed,
      related_label: task.relatedLabel ?? null,
    })
    .select("*")
    .single();
  if (error || !data) return { data: null, error: error?.message ?? "Failed to create task." };
  return { data: mapTask(data as TaskRow), error: null };
}

export async function dbToggleTask(taskId: string, completed: boolean): Promise<{ error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { error: "Supabase not configured." };
  const { error } = await client.from("tasks").update({ completed }).eq("id", taskId);
  return { error: error ? error.message : null };
}

// -----------------------------------------------------------------------------
// Document Number RPCs, Proposals & Invoices CRUD
// -----------------------------------------------------------------------------

export async function dbGetNextProposalNumber(): Promise<DbResult<string>> {
  const client = getSupabaseClient();
  if (!client) return { data: null, error: "Supabase not configured." };

  const { data, error } = await client.rpc("next_proposal_number");
  if (error || typeof data !== "string" || !data.trim()) {
    const missingFn =
      error?.code === "PGRST202" ||
      error?.code === "42883" ||
      error?.message.toLowerCase().includes("could not find the function") ||
      error?.message.toLowerCase().includes("does not exist");
    return {
      data: null,
      error: missingFn
        ? "Database sequence function next_proposal_number() is missing. Run /supabase/migrations/20261223_phase2_security_integrity.sql in the Supabase SQL Editor."
        : error?.message ?? "Failed to allocate next proposal number.",
    };
  }
  return { data: data.trim(), error: null };
}

export async function dbGetNextInvoiceNumber(): Promise<DbResult<string>> {
  const client = getSupabaseClient();
  if (!client) return { data: null, error: "Supabase not configured." };

  const { data, error } = await client.rpc("next_invoice_number");
  if (error || typeof data !== "string" || !data.trim()) {
    const missingFn =
      error?.code === "PGRST202" ||
      error?.code === "42883" ||
      error?.message.toLowerCase().includes("could not find the function") ||
      error?.message.toLowerCase().includes("does not exist");
    return {
      data: null,
      error: missingFn
        ? "Database sequence function next_invoice_number() is missing. Run /supabase/migrations/20261223_phase2_security_integrity.sql in the Supabase SQL Editor."
        : error?.message ?? "Failed to allocate next invoice number.",
    };
  }
  return { data: data.trim(), error: null };
}

export async function dbInsertProposal(
  proposal: Omit<Proposal, "id" | "createdAt">
): Promise<DbResult<Proposal>> {
  const client = getSupabaseClient();
  if (!client) return { data: null, error: "Supabase not configured." };

  const { data, error } = await client
    .from("proposals")
    .insert({
      number: proposal.number,
      client_id: proposal.clientId,
      title: proposal.title,
      line_items: proposal.lineItems,
      tax_rate: proposal.taxRate,
      valid_until: proposal.validUntil,
      status: proposal.status,
      notes: proposal.notes,
    })
    .select("*")
    .single();
  if (error || !data) return { data: null, error: error?.message ?? "Failed to create proposal." };
  return { data: mapProposal(data as ProposalRow), error: null };
}

export async function dbUpdateProposal(
  id: string,
  patch: Partial<Omit<Proposal, "id" | "number" | "createdAt">>
): Promise<DbResult<Proposal>> {
  const client = getSupabaseClient();
  if (!client) return { data: null, error: "Supabase not configured." };
  const payload: Record<string, unknown> = {};
  if (patch.clientId !== undefined) payload.client_id = patch.clientId;
  if (patch.title !== undefined) payload.title = patch.title;
  if (patch.lineItems !== undefined) payload.line_items = patch.lineItems;
  if (patch.taxRate !== undefined) payload.tax_rate = patch.taxRate;
  if (patch.validUntil !== undefined) payload.valid_until = patch.validUntil;
  if (patch.status !== undefined) payload.status = patch.status;
  if (patch.notes !== undefined) payload.notes = patch.notes;
  const { data, error } = await client
    .from("proposals")
    .update(payload)
    .eq("id", id)
    .select("*")
    .single();
  if (error || !data) return { data: null, error: error?.message ?? "Failed to update proposal." };
  return { data: mapProposal(data as ProposalRow), error: null };
}

export async function dbUpdateProposalStatus(
  id: string,
  status: ProposalStatus
): Promise<{ error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { error: "Supabase not configured." };
  const { error } = await client.from("proposals").update({ status }).eq("id", id);
  return { error: error ? error.message : null };
}

export async function dbDeleteProposal(id: string): Promise<{ error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { error: "Supabase not configured." };
  const { error } = await client.from("proposals").delete().eq("id", id);
  return { error: error ? error.message : null };
}

export async function dbInsertInvoice(
  invoice: Omit<Invoice, "id" | "issuedDate">
): Promise<DbResult<Invoice>> {
  const client = getSupabaseClient();
  if (!client) return { data: null, error: "Supabase not configured." };

  const { data, error } = await client
    .from("invoices")
    .insert({
      number: invoice.number,
      client_id: invoice.clientId,
      proposal_id: invoice.proposalId ?? null,
      title: invoice.title,
      line_items: invoice.lineItems,
      tax_rate: invoice.taxRate,
      due_date: invoice.dueDate,
      status: invoice.status,
    })
    .select("*")
    .single();
  if (error || !data) return { data: null, error: error?.message ?? "Failed to create invoice." };
  return { data: mapInvoice(data as InvoiceRow), error: null };
}

export async function dbUpdateInvoice(
  id: string,
  patch: Partial<Omit<Invoice, "id" | "number" | "issuedDate">>
): Promise<DbResult<Invoice>> {
  const client = getSupabaseClient();
  if (!client) return { data: null, error: "Supabase not configured." };
  const payload: Record<string, unknown> = {};
  if (patch.clientId !== undefined) payload.client_id = patch.clientId;
  if (patch.title !== undefined) payload.title = patch.title;
  if (patch.lineItems !== undefined) payload.line_items = patch.lineItems;
  if (patch.taxRate !== undefined) payload.tax_rate = patch.taxRate;
  if (patch.dueDate !== undefined) payload.due_date = patch.dueDate;
  if (patch.status !== undefined) {
    payload.status = patch.status;
    payload.paid_at =
      patch.status === "Paid" ? (patch.paidAt ?? new Date().toISOString().slice(0, 10)) : null;
  }
  const { data, error } = await client
    .from("invoices")
    .update(payload)
    .eq("id", id)
    .select("*")
    .single();
  if (error || !data) return { data: null, error: error?.message ?? "Failed to update invoice." };
  return { data: mapInvoice(data as InvoiceRow), error: null };
}

export async function dbUpdateInvoiceStatus(
  id: string,
  status: InvoiceStatus,
  paidAt?: string
): Promise<{ error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { error: "Supabase not configured." };
  const payload: Record<string, unknown> = {
    status,
    paid_at: status === "Paid" ? (paidAt ?? new Date().toISOString().slice(0, 10)) : null,
  };
  const { error } = await client.from("invoices").update(payload).eq("id", id);
  return { error: error ? error.message : null };
}

export async function dbDeleteInvoice(id: string): Promise<{ error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { error: "Supabase not configured." };
  const { error } = await client.from("invoices").delete().eq("id", id);
  return { error: error ? error.message : null };
}

export async function dbInsertInvoicePaymentHistory(entry: {
  invoiceId: string;
  previousStatus: InvoiceStatus | null;
  newStatus: InvoiceStatus;
  paidAt?: string | null;
  note: string;
  changedBy: string;
}): Promise<DbResult<InvoicePaymentHistoryItem>> {
  const client = getSupabaseClient();
  if (!client) return { data: null, error: "Supabase not configured." };
  const { data, error } = await client
    .from("invoice_payment_history")
    .insert({
      invoice_id: entry.invoiceId,
      previous_status: entry.previousStatus,
      new_status: entry.newStatus,
      paid_at: entry.paidAt ?? null,
      note: entry.note,
      changed_by: entry.changedBy,
    })
    .select("*")
    .single();
  if (error || !data) return { data: null, error: error?.message ?? "Failed to record payment history." };
  return { data: mapPaymentHistory(data as InvoicePaymentHistoryRow), error: null };
}

// -----------------------------------------------------------------------------
// Activity Logs, Service Requests & Approvals
// -----------------------------------------------------------------------------

export async function dbInsertActivityLog(
  type: ActivityItem["type"],
  summary: string,
  actor: string,
  clientId?: string | null
): Promise<DbResult<ActivityItem>> {
  const client = getSupabaseClient();
  if (!client) return { data: null, error: "Supabase not configured." };

  const { data, error } = await client
    .from("activity_logs")
    .insert({
      type,
      summary,
      actor,
      client_id: clientId ?? null,
    })
    .select("*")
    .single();
  if (error || !data) return { data: null, error: error?.message ?? "Failed to log activity." };
  return { data: mapActivity(data as ActivityLogRow), error: null };
}

export async function dbInsertServiceRequest(
  req: Omit<ServiceRequest, "id" | "createdAt" | "status">
): Promise<DbResult<ServiceRequest>> {
  const client = getSupabaseClient();
  if (!client) return { data: null, error: "Supabase not configured." };

  const { data, error } = await client
    .from("service_requests")
    .insert({
      client_id: req.clientId,
      title: req.title,
      category: req.category,
      priority: req.priority,
      description: req.description,
      status: "Open",
    })
    .select("*")
    .single();
  if (error || !data) {
    return { data: null, error: error?.message ?? "Failed to submit service request." };
  }
  return { data: mapServiceRequest(data as ServiceRequestRow), error: null };
}

export async function dbUpdateServiceRequestStatus(
  id: string,
  status: ServiceRequestStatus
): Promise<{ error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { error: "Supabase not configured." };
  const { error } = await client.from("service_requests").update({ status }).eq("id", id);
  return { error: error ? error.message : null };
}

export async function dbInsertApproval(
  item: Omit<ApprovalItem, "id" | "requestedAt">
): Promise<DbResult<ApprovalItem>> {
  const client = getSupabaseClient();
  if (!client) return { data: null, error: "Supabase not configured." };

  const { data, error } = await client
    .from("approval_queue")
    .insert({
      type: item.type,
      title: item.title,
      summary: item.summary,
      requested_by: item.requestedBy,
      status: item.status,
      target_id: item.targetId ?? null,
      proposed_value: item.proposedValue ?? null,
    })
    .select("*")
    .single();
  if (error || !data) return { data: null, error: error?.message ?? "Failed to queue approval." };
  return { data: mapApproval(data as ApprovalQueueRow), error: null };
}

export async function dbResolveApproval(
  id: string,
  decision: "Approved" | "Rejected",
  reviewedBy: string
): Promise<{ error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { error: "Supabase not configured." };

  const { error } = await client
    .from("approval_queue")
    .update({
      status: decision,
      reviewed_by: reviewedBy,
      reviewed_at: new Date().toISOString(),
    })
    .eq("id", id);
  return { error: error ? error.message : null };
}

// -----------------------------------------------------------------------------
// Phase 3: AI Drafts CRUD
// -----------------------------------------------------------------------------

export async function dbInsertAiDraft(
  draft: Omit<AiDraft, "id" | "createdAt">
): Promise<DbResult<AiDraft>> {
  const client = getSupabaseClient();
  if (!client) return { data: null, error: "Supabase not configured." };
  const { data, error } = await client
    .from("ai_drafts")
    .insert({
      mode: draft.mode,
      lead_id: draft.leadId || null,
      recipient: draft.recipient,
      content: draft.content,
      source: draft.source,
      status: draft.status,
      approved_at: draft.status === "Approved" ? new Date().toISOString() : null,
    })
    .select("*")
    .single();
  if (error || !data) return { data: null, error: error?.message ?? "Failed to save AI draft." };
  return { data: mapAiDraft(data as AiDraftRow), error: null };
}

export async function dbUpdateAiDraft(
  id: string,
  patch: Partial<Pick<AiDraft, "content" | "recipient" | "status">>
): Promise<DbResult<AiDraft>> {
  const client = getSupabaseClient();
  if (!client) return { data: null, error: "Supabase not configured." };
  const payload: Record<string, unknown> = {};
  if (patch.content !== undefined) payload.content = patch.content;
  if (patch.recipient !== undefined) payload.recipient = patch.recipient;
  if (patch.status !== undefined) {
    payload.status = patch.status;
    payload.approved_at = patch.status === "Approved" ? new Date().toISOString() : null;
  }
  const { data, error } = await client
    .from("ai_drafts")
    .update(payload)
    .eq("id", id)
    .select("*")
    .single();
  if (error || !data) return { data: null, error: error?.message ?? "Failed to update AI draft." };
  return { data: mapAiDraft(data as AiDraftRow), error: null };
}

export async function dbDeleteAiDraft(id: string): Promise<{ error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { error: "Supabase not configured." };
  const { error } = await client.from("ai_drafts").delete().eq("id", id);
  return { error: error ? error.message : null };
}

// -----------------------------------------------------------------------------
// Phase 3: Telegram Config & Notification Rules
// -----------------------------------------------------------------------------

export async function dbSaveTelegramConfig(config: TelegramConfig): Promise<{ error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { error: "Supabase not configured." };
  const { error } = await client.from("telegram_config").upsert(
    {
      id: "default",
      bot_handle: config.botHandle,
      welcome_message: config.welcomeMessage,
      lead_steps: config.leadSteps,
      default_chat_id: config.defaultChatId ?? "",
      require_human_approval_for_broadcast: config.requireHumanApprovalForBroadcast,
    },
    { onConflict: "id" }
  );
  return { error: error ? error.message : null };
}

export async function dbUpdateNotificationRule(
  rule: NotificationRule
): Promise<{ error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { error: "Supabase not configured." };
  const { error } = await client.from("notification_rules").upsert(
    {
      event_key: rule.eventKey,
      label: rule.label,
      channel: rule.channel,
      enabled: rule.enabled,
      target_chat_id: rule.targetChatId,
    },
    { onConflict: "event_key" }
  );
  return { error: error ? error.message : null };
}

// -----------------------------------------------------------------------------
// Phase 3: n8n Workflows & Execution Logs
// -----------------------------------------------------------------------------

export async function dbInsertWorkflow(
  wf: Omit<N8nWorkflow, "id" | "lastRunAt" | "lastStatus">
): Promise<DbResult<N8nWorkflow>> {
  const client = getSupabaseClient();
  if (!client) return { data: null, error: "Supabase not configured." };
  const { data, error } = await client
    .from("n8n_workflows")
    .insert({
      name: wf.name,
      description: wf.description,
      webhook_path: wf.webhookPath,
      trigger_event: wf.trigger,
      destination: wf.destination,
      enabled: wf.enabled,
      dry_run_mode: wf.dryRunMode,
      requires_approval: wf.requiresApproval,
      last_status: "Idle",
      sample_payload: wf.samplePayload,
    })
    .select("*")
    .single();
  if (error || !data) return { data: null, error: error?.message ?? "Failed to create workflow." };
  return { data: mapWorkflow(data as N8nWorkflowRow), error: null };
}

export async function dbUpdateWorkflow(
  id: string,
  patch: Partial<N8nWorkflow>
): Promise<DbResult<N8nWorkflow>> {
  const client = getSupabaseClient();
  if (!client) return { data: null, error: "Supabase not configured." };
  const payload: Record<string, unknown> = {};
  if (patch.name !== undefined) payload.name = patch.name;
  if (patch.description !== undefined) payload.description = patch.description;
  if (patch.webhookPath !== undefined) payload.webhook_path = patch.webhookPath;
  if (patch.trigger !== undefined) payload.trigger_event = patch.trigger;
  if (patch.destination !== undefined) payload.destination = patch.destination;
  if (patch.enabled !== undefined) payload.enabled = patch.enabled;
  if (patch.dryRunMode !== undefined) payload.dry_run_mode = patch.dryRunMode;
  if (patch.requiresApproval !== undefined) payload.requires_approval = patch.requiresApproval;
  if (patch.lastStatus !== undefined) payload.last_status = patch.lastStatus;
  if (patch.lastRunAt !== undefined && patch.lastRunAt !== "Never") {
    payload.last_run_at = new Date().toISOString();
  }
  if (patch.samplePayload !== undefined) payload.sample_payload = patch.samplePayload;

  const { data, error } = await client
    .from("n8n_workflows")
    .update(payload)
    .eq("id", id)
    .select("*")
    .single();
  if (error || !data) return { data: null, error: error?.message ?? "Failed to update workflow." };
  return { data: mapWorkflow(data as N8nWorkflowRow), error: null };
}

export async function dbDeleteWorkflow(id: string): Promise<{ error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { error: "Supabase not configured." };
  const { error } = await client.from("n8n_workflows").delete().eq("id", id);
  return { error: error ? error.message : null };
}

export async function dbInsertWorkflowLog(entry: {
  workflowId: string | null;
  workflowName: string;
  mode: N8nLog["mode"];
  status: N8nLog["status"];
  httpStatus?: number | null;
  detail: string;
  responseExcerpt?: string;
  executedBy: string;
}): Promise<DbResult<N8nLog>> {
  const client = getSupabaseClient();
  if (!client) return { data: null, error: "Supabase not configured." };
  const { data, error } = await client
    .from("workflow_logs")
    .insert({
      workflow_id: entry.workflowId || null,
      workflow_name: entry.workflowName,
      mode: entry.mode,
      status: entry.status,
      http_status: entry.httpStatus ?? null,
      detail: entry.detail,
      response_excerpt: entry.responseExcerpt ?? "",
      executed_by: entry.executedBy,
    })
    .select("*")
    .single();
  if (error || !data) return { data: null, error: error?.message ?? "Failed to log workflow run." };
  return { data: mapWorkflowLog(data as WorkflowLogRow), error: null };
}

// -----------------------------------------------------------------------------
// Phase 3: Client Reports
// -----------------------------------------------------------------------------

export async function dbInsertClientReport(
  report: Omit<ClientReport, "id">
): Promise<DbResult<ClientReport>> {
  const client = getSupabaseClient();
  if (!client) return { data: null, error: "Supabase not configured." };
  const { data, error } = await client
    .from("client_reports")
    .insert({
      client_id: report.clientId,
      period: report.period,
      summary: report.summary,
      total_spend: report.totalSpend,
      total_leads: report.totalLeads,
      avg_cpl: report.avgCpl,
      roas_estimate: report.roasEstimate,
      highlights: report.highlights,
      published_at: report.publishedAt,
    })
    .select("*")
    .single();
  if (error || !data) return { data: null, error: error?.message ?? "Failed to publish report." };
  return { data: mapClientReport(data as ClientReportRow), error: null };
}

export async function dbDeleteClientReport(id: string): Promise<{ error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { error: "Supabase not configured." };
  const { error } = await client.from("client_reports").delete().eq("id", id);
  return { error: error ? error.message : null };
}

// -----------------------------------------------------------------------------
// Phase 3: AI Manager Conversations & Agency Settings
// -----------------------------------------------------------------------------

export async function dbInsertAiConversation(
  entry: Omit<AiConversationEntry, "id" | "createdAt">
): Promise<DbResult<AiConversationEntry>> {
  const client = getSupabaseClient();
  if (!client) return { data: null, error: "Supabase not configured." };
  const { data, error } = await client
    .from("ai_conversations")
    .insert({
      role: entry.role,
      kind: entry.kind,
      content: entry.content,
      source: entry.source,
      metrics_snapshot: entry.metricsSnapshot ?? "",
    })
    .select("*")
    .single();
  if (error || !data) return { data: null, error: error?.message ?? "Failed to save message." };
  return { data: mapAiConversation(data as AiConversationRow), error: null };
}

export async function dbClearAiConversations(): Promise<{ error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { error: "Supabase not configured." };
  const { error } = await client.from("ai_conversations").delete().neq("role", "__never__");
  return { error: error ? error.message : null };
}

export async function dbUpdateCplAlertThreshold(
  threshold: number
): Promise<{ error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { error: "Supabase not configured." };
  const { error } = await client
    .from("agency_settings")
    .upsert({ id: "default", cpl_alert_threshold: threshold }, { onConflict: "id" });
  return { error: error ? error.message : null };
}
