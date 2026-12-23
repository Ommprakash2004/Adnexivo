export type AppSurface = "public" | "admin" | "portal";

export type AdminModule =
  | "dashboard"
  | "crm"
  | "clients"
  | "ai-sales"
  | "campaigns"
  | "telegram"
  | "automation"
  | "billing"
  | "analytics"
  | "ai-manager";

export type LeadStage =
  | "New"
  | "Contacted"
  | "Interested"
  | "Meeting"
  | "Proposal"
  | "Won"
  | "Lost";

export const LEAD_STAGES: LeadStage[] = [
  "New",
  "Contacted",
  "Interested",
  "Meeting",
  "Proposal",
  "Won",
  "Lost",
];

export type LeadSource =
  | "Website Form"
  | "Meta Lead Form"
  | "Telegram Bot"
  | "Referral"
  | "LinkedIn Outreach"
  | "Cold Email";

export interface Lead {
  id: string;
  company: string;
  contactName: string;
  email: string;
  phone: string;
  industry: string;
  source: LeadSource;
  stage: LeadStage;
  estimatedValue: number;
  notes: string;
  lastContactedAt: string;
  createdAt: string;
}

export type ClientStatus = "Active" | "Onboarding" | "Paused" | "At Risk";

export interface Client {
  id: string;
  companyName: string;
  primaryContact: string;
  email: string;
  phone: string;
  industry: string;
  website: string;
  services: string[];
  monthlyRetainer: number;
  status: ClientStatus;
  accountManager: string;
  joinedDate: string;
  notes: string;
}

export type CampaignPlatform = "Meta Ads" | "Google Ads" | "LinkedIn Ads" | "TikTok Ads";

export type CampaignStatus = "Active" | "Paused" | "Draft" | "Pending Approval";

export interface Campaign {
  id: string;
  clientId: string;
  name: string;
  platform: CampaignPlatform;
  objective: string;
  budget: number;
  spend: number;
  leads: number;
  clicks: number;
  impressions: number;
  status: CampaignStatus;
  startDate: string;
  lastModifiedAt: string;
}

export interface LineItem {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
}

export type ProposalStatus = "Draft" | "Sent" | "Accepted" | "Declined";

export interface Proposal {
  id: string;
  number: string;
  clientId: string;
  title: string;
  lineItems: LineItem[];
  taxRate: number;
  validUntil: string;
  status: ProposalStatus;
  createdAt: string;
  notes: string;
}

export type InvoiceStatus = "Draft" | "Pending" | "Paid" | "Overdue";

export interface Invoice {
  id: string;
  number: string;
  clientId: string;
  proposalId?: string;
  title: string;
  lineItems: LineItem[];
  taxRate: number;
  dueDate: string;
  issuedDate: string;
  status: InvoiceStatus;
  paidAt?: string;
}

export type ServiceRequestStatus = "Open" | "In Progress" | "Completed";

export interface ServiceRequest {
  id: string;
  clientId: string;
  title: string;
  category: "Creative Refresh" | "Budget Review" | "Landing Page" | "Tracking & Analytics" | "Other";
  priority: "Low" | "Medium" | "High";
  description: string;
  status: ServiceRequestStatus;
  createdAt: string;
}

export interface AgencyTask {
  id: string;
  title: string;
  category: "Sales" | "Campaign" | "Client" | "Billing" | "Automation";
  dueDate: string;
  priority: "Low" | "Medium" | "High";
  completed: boolean;
  relatedLabel?: string;
}

export interface ActivityItem {
  id: string;
  type: "lead" | "campaign" | "approval" | "billing" | "client" | "automation" | "ai";
  summary: string;
  actor: string;
  timestamp: string;
}

export type ApprovalType = "outreach_send" | "campaign_launch" | "budget_change" | "workflow_live";

export type ApprovalStatus = "Pending" | "Approved" | "Rejected";

export interface ApprovalItem {
  id: string;
  type: ApprovalType;
  title: string;
  summary: string;
  requestedBy: string;
  requestedAt: string;
  status: ApprovalStatus;
  targetId?: string;
  proposedValue?: string;
  reviewedBy?: string;
  reviewedAt?: string;
}

export interface AiDraft {
  id: string;
  mode: "outreach" | "followup" | "script" | "audit";
  leadId?: string;
  recipient: string;
  content: string;
  source: "live_gemini" | "demo_sample";
  status: "Pending Approval" | "Approved" | "Discarded";
  createdAt: string;
  approvedAt?: string;
}

export interface TelegramLeadStep {
  id: string;
  prompt: string;
  field: "name" | "company" | "email" | "budget" | "goal";
  enabled: boolean;
}

export interface TelegramConfig {
  botHandle: string;
  welcomeMessage: string;
  leadSteps: TelegramLeadStep[];
  defaultChatId?: string;
  notifyOnNewLead: boolean;
  notifyOnBudgetAlert: boolean;
  notifyOnInvoicePaid: boolean;
  notifyOnApprovalNeeded: boolean;
  notifyOnServiceRequest?: boolean;
  requireHumanApprovalForBroadcast: boolean;
  status: "not_connected" | "connected";
}

export interface NotificationRule {
  id: string;
  eventKey: "new_lead" | "budget_alert" | "invoice_paid" | "approval_needed" | "service_request";
  label: string;
  channel: "telegram" | "internal";
  enabled: boolean;
  targetChatId: string;
}

export interface N8nWorkflow {
  id: string;
  name: string;
  description: string;
  webhookPath: string;
  trigger: string;
  destination: string;
  enabled: boolean;
  dryRunMode: boolean;
  requiresApproval: boolean;
  lastRunAt: string;
  lastStatus: "Success (Demo)" | "Success (Live)" | "Failed" | "Pending Approval" | "Idle";
  samplePayload: Record<string, string | number | boolean>;
}

export interface N8nLog {
  id: string;
  workflowId: string;
  workflowName: string;
  mode: "Dry Run (Demo)" | "Queued Approval" | "Live Execution";
  status: "Succeeded" | "Failed" | "Waiting Approval" | "Skipped";
  httpStatus?: number | null;
  responseExcerpt?: string;
  executedBy?: string;
  timestamp: string;
  detail: string;
}

export interface ClientReport {
  id: string;
  clientId: string;
  period: string;
  summary: string;
  totalSpend: number;
  totalLeads: number;
  avgCpl: number;
  roasEstimate: string;
  highlights: string[];
  publishedAt: string;
}

export interface AiConversationEntry {
  id: string;
  role: "user" | "assistant";
  kind: "chat" | "executive_brief";
  content: string;
  source: "live_gemini" | "demo_sample" | "user";
  metricsSnapshot?: string;
  createdAt: string;
}

export interface InvoicePaymentHistoryItem {
  id: string;
  invoiceId: string;
  previousStatus: InvoiceStatus | null;
  newStatus: InvoiceStatus;
  paidAt?: string;
  note: string;
  changedBy: string;
  createdAt: string;
}

export interface AgencySettings {
  cplAlertThreshold: number;
}

export interface RevenuePoint {
  month: string;
  retainer: number;
  performance: number;
  adSpendManaged: number;
  activeClients: number;
  churnedClients: number;
}

export interface IntegrationStatusMap {
  gemini: "configured" | "not_configured" | "unknown";
  supabase: "configured" | "not_configured";
  metaAds: "credentials_present" | "not_connected";
  telegram: "credentials_present" | "not_connected";
  n8n: "credentials_present" | "not_connected";
}

export interface AgencyState {
  leads: Lead[];
  clients: Client[];
  campaigns: Campaign[];
  proposals: Proposal[];
  invoices: Invoice[];
  serviceRequests: ServiceRequest[];
  tasks: AgencyTask[];
  activities: ActivityItem[];
  approvals: ApprovalItem[];
  aiDrafts: AiDraft[];
  telegramConfig: TelegramConfig;
  notificationRules: NotificationRule[];
  workflows: N8nWorkflow[];
  workflowLogs: N8nLog[];
  clientReports: ClientReport[];
  aiConversations: AiConversationEntry[];
  invoicePaymentHistory: InvoicePaymentHistoryItem[];
  agencySettings: AgencySettings;
  revenueHistory: RevenuePoint[];
}
