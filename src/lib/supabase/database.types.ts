export type UserRole = "admin" | "client";

export interface ProfileRow {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  client_id: string | null;
  created_at: string;
}

export interface ClientRow {
  id: string;
  company_name: string;
  primary_contact: string;
  email: string;
  phone: string;
  industry: string;
  website: string;
  services: string[];
  monthly_retainer: number;
  status: "Active" | "Onboarding" | "Paused" | "At Risk";
  account_manager: string;
  notes: string;
  joined_date: string;
}

export interface LeadRow {
  id: string;
  company: string;
  contact_name: string;
  email: string;
  phone: string;
  industry: string;
  source:
    | "Website Form"
    | "Meta Lead Form"
    | "Telegram Bot"
    | "Referral"
    | "LinkedIn Outreach"
    | "Cold Email";
  stage:
    | "New"
    | "Contacted"
    | "Interested"
    | "Meeting"
    | "Proposal"
    | "Won"
    | "Lost";
  estimated_value: number;
  notes: string;
  last_contacted_at: string;
  created_at: string;
}

export interface CampaignRow {
  id: string;
  client_id: string;
  name: string;
  platform: "Meta Ads" | "Google Ads" | "LinkedIn Ads" | "TikTok Ads";
  objective: string;
  budget: number;
  spend: number;
  leads: number;
  clicks: number;
  impressions: number;
  status: "Active" | "Paused" | "Draft" | "Pending Approval";
  start_date: string;
  last_modified_at: string;
}

export interface TaskRow {
  id: string;
  client_id: string | null;
  title: string;
  category: "Sales" | "Campaign" | "Client" | "Billing" | "Automation";
  due_date: string;
  priority: "Low" | "Medium" | "High";
  completed: boolean;
  related_label: string | null;
}

export interface ProposalRow {
  id: string;
  number: string;
  client_id: string;
  title: string;
  line_items: Array<{ id: string; description: string; quantity: number; unitPrice: number }>;
  tax_rate: number;
  valid_until: string;
  status: "Draft" | "Sent" | "Accepted" | "Declined";
  notes: string;
  created_at: string;
}

export interface InvoiceRow {
  id: string;
  number: string;
  client_id: string;
  proposal_id: string | null;
  title: string;
  line_items: Array<{ id: string; description: string; quantity: number; unitPrice: number }>;
  tax_rate: number;
  due_date: string;
  issued_date: string;
  status: "Draft" | "Pending" | "Paid" | "Overdue";
  paid_at: string | null;
}

export interface ActivityLogRow {
  id: string;
  client_id: string | null;
  type: "lead" | "campaign" | "approval" | "billing" | "client" | "automation" | "ai";
  summary: string;
  actor: string;
  created_at: string;
}

export interface ServiceRequestRow {
  id: string;
  client_id: string;
  title: string;
  category: "Creative Refresh" | "Budget Review" | "Landing Page" | "Tracking & Analytics" | "Other";
  priority: "Low" | "Medium" | "High";
  description: string;
  status: "Open" | "In Progress" | "Completed";
  created_at: string;
}

export interface ApprovalQueueRow {
  id: string;
  type: "outreach_send" | "campaign_launch" | "budget_change" | "workflow_live";
  title: string;
  summary: string;
  requested_by: string;
  status: "Pending" | "Approved" | "Rejected";
  target_id: string | null;
  proposed_value: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
}

export interface AiDraftRow {
  id: string;
  mode: "outreach" | "followup" | "script" | "audit";
  lead_id: string | null;
  recipient: string;
  content: string;
  source: "live_gemini" | "demo_sample";
  status: "Pending Approval" | "Approved" | "Discarded";
  approved_at: string | null;
  created_at: string;
}

export interface TelegramConfigRow {
  id: string;
  bot_handle: string;
  welcome_message: string;
  lead_steps: Array<{
    id: string;
    prompt: string;
    field: "name" | "company" | "email" | "budget" | "goal";
    enabled: boolean;
  }>;
  default_chat_id: string;
  require_human_approval_for_broadcast: boolean;
}

export interface NotificationRuleRow {
  id: string;
  event_key: "new_lead" | "budget_alert" | "invoice_paid" | "approval_needed" | "service_request";
  label: string;
  channel: "telegram" | "internal";
  enabled: boolean;
  target_chat_id: string;
}

export interface N8nWorkflowRow {
  id: string;
  name: string;
  description: string;
  webhook_path: string;
  trigger_event: string;
  destination: string;
  enabled: boolean;
  dry_run_mode: boolean;
  requires_approval: boolean;
  last_run_at: string | null;
  last_status: "Idle" | "Success (Live)" | "Failed" | "Success (Demo)" | "Pending Approval";
  sample_payload: Record<string, string | number | boolean>;
  created_at: string;
}

export interface WorkflowLogRow {
  id: string;
  workflow_id: string | null;
  workflow_name: string;
  mode: "Dry Run (Demo)" | "Queued Approval" | "Live Execution";
  status: "Succeeded" | "Failed" | "Waiting Approval" | "Skipped";
  http_status: number | null;
  detail: string;
  response_excerpt: string;
  executed_by: string;
  created_at: string;
}

export interface ClientReportRow {
  id: string;
  client_id: string;
  period: string;
  summary: string;
  total_spend: number;
  total_leads: number;
  avg_cpl: number;
  roas_estimate: string;
  highlights: string[];
  published_at: string;
}

export interface AiConversationRow {
  id: string;
  role: "user" | "assistant";
  kind: "chat" | "executive_brief";
  content: string;
  source: "live_gemini" | "demo_sample" | "user";
  metrics_snapshot: string;
  created_at: string;
}

export interface AgencySettingsRow {
  id: string;
  cpl_alert_threshold: number;
}

export interface InvoicePaymentHistoryRow {
  id: string;
  invoice_id: string;
  previous_status: "Draft" | "Pending" | "Paid" | "Overdue" | null;
  new_status: "Draft" | "Pending" | "Paid" | "Overdue";
  paid_at: string | null;
  note: string;
  changed_by: string;
  created_at: string;
}
