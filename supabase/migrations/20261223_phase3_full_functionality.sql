-- =============================================================================
-- AdNexivo OS — Phase 3 Full Functionality Migration (Idempotent)
-- =============================================================================
-- Safe to re-run on an existing database. Does NOT delete or reset any data,
-- and preserves all Phase 1 & Phase 2 security/RLS policies and sequences.
-- Run in Supabase Dashboard -> SQL Editor.
-- =============================================================================

create extension if not exists "pgcrypto";

-- -----------------------------------------------------------------------------
-- 1. New Phase 3 Tables
-- -----------------------------------------------------------------------------

-- AI Sales Assistant drafts (admin-only)
create table if not exists public.ai_drafts (
  id uuid primary key default gen_random_uuid(),
  mode text not null check (mode in ('outreach', 'followup', 'script', 'audit')),
  lead_id uuid references public.leads (id) on delete set null,
  recipient text not null,
  content text not null,
  source text not null default 'demo_sample' check (source in ('live_gemini', 'demo_sample')),
  status text not null default 'Pending Approval' check (status in ('Pending Approval', 'Approved', 'Discarded')),
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Telegram Bot non-secret configuration (token stays strictly in server env TELEGRAM_BOT_TOKEN)
create table if not exists public.telegram_config (
  id text primary key default 'default' check (id = 'default'),
  bot_handle text not null default '',
  welcome_message text not null default 'Welcome to AdNexivo! Share a few details and our team will follow up.',
  lead_steps jsonb not null default '[]'::jsonb,
  default_chat_id text not null default '',
  require_human_approval_for_broadcast boolean not null default true,
  updated_at timestamptz not null default now()
);

-- Notification rules (Telegram / internal alerts — admin-only)
create table if not exists public.notification_rules (
  id uuid primary key default gen_random_uuid(),
  event_key text unique not null check (
    event_key in ('new_lead', 'budget_alert', 'invoice_paid', 'approval_needed', 'service_request')
  ),
  label text not null,
  channel text not null default 'telegram' check (channel in ('telegram', 'internal')),
  enabled boolean not null default false,
  target_chat_id text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- n8n workflow definitions (secrets stay strictly in server env N8N_WEBHOOK_BASE_URL / N8N_WEBHOOK_SECRET)
create table if not exists public.n8n_workflows (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text not null default '',
  webhook_path text not null,
  trigger_event text not null default 'Manual / Event',
  destination text not null default 'n8n Webhook',
  enabled boolean not null default false,
  dry_run_mode boolean not null default true,
  requires_approval boolean not null default true,
  last_run_at timestamptz,
  last_status text not null default 'Idle' check (
    last_status in ('Idle', 'Success (Live)', 'Failed', 'Success (Demo)', 'Pending Approval')
  ),
  sample_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- n8n execution audit logs
create table if not exists public.workflow_logs (
  id uuid primary key default gen_random_uuid(),
  workflow_id uuid references public.n8n_workflows (id) on delete set null,
  workflow_name text not null,
  mode text not null check (mode in ('Dry Run (Demo)', 'Queued Approval', 'Live Execution')),
  status text not null check (status in ('Succeeded', 'Failed', 'Waiting Approval', 'Skipped')),
  http_status integer,
  detail text not null default '',
  response_excerpt text not null default '',
  executed_by text not null default 'Agency Admin',
  created_at timestamptz not null default now()
);

-- Client Portal monthly performance reports (tenant-isolated by client_id)
create table if not exists public.client_reports (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  period text not null,
  summary text not null default '',
  total_spend numeric(12,2) not null default 0 check (total_spend >= 0),
  total_leads integer not null default 0 check (total_leads >= 0),
  avg_cpl numeric(12,2) not null default 0 check (avg_cpl >= 0),
  roas_estimate text not null default 'Not Tracked',
  highlights text[] not null default '{}',
  published_at date not null default current_date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- AI Agency Manager conversation & executive brief history (admin-only)
create table if not exists public.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  role text not null check (role in ('user', 'assistant')),
  kind text not null default 'chat' check (kind in ('chat', 'executive_brief')),
  content text not null,
  source text not null default 'demo_sample' check (source in ('live_gemini', 'demo_sample', 'user')),
  metrics_snapshot text not null default '',
  created_at timestamptz not null default now()
);

-- Singleton agency settings (configurable CPL alert threshold)
create table if not exists public.agency_settings (
  id text primary key default 'default' check (id = 'default'),
  cpl_alert_threshold numeric(10,2) not null default 65 check (cpl_alert_threshold > 0 and cpl_alert_threshold <= 100000),
  updated_at timestamptz not null default now()
);

-- Invoice payment status audit history (admin write; clients read own invoices' history)
create table if not exists public.invoice_payment_history (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices (id) on delete cascade,
  previous_status text,
  new_status text not null check (new_status in ('Draft', 'Pending', 'Paid', 'Overdue')),
  paid_at date,
  note text not null default '',
  changed_by text not null default 'Agency Admin',
  created_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- 2. Indexes
-- -----------------------------------------------------------------------------

create index if not exists idx_ai_drafts_lead_id on public.ai_drafts (lead_id);
create index if not exists idx_ai_drafts_status on public.ai_drafts (status);
create index if not exists idx_workflow_logs_workflow_id on public.workflow_logs (workflow_id);
create index if not exists idx_workflow_logs_created_at on public.workflow_logs (created_at desc);
create index if not exists idx_client_reports_client_id on public.client_reports (client_id);
create index if not exists idx_ai_conversations_created_at on public.ai_conversations (created_at desc);
create index if not exists idx_invoice_payment_history_invoice_id on public.invoice_payment_history (invoice_id, created_at desc);

-- -----------------------------------------------------------------------------
-- 3. updated_at Triggers
-- -----------------------------------------------------------------------------

drop trigger if exists trg_ai_drafts_updated_at on public.ai_drafts;
create trigger trg_ai_drafts_updated_at before update on public.ai_drafts
  for each row execute function public.set_updated_at();

drop trigger if exists trg_telegram_config_updated_at on public.telegram_config;
create trigger trg_telegram_config_updated_at before update on public.telegram_config
  for each row execute function public.set_updated_at();

drop trigger if exists trg_notification_rules_updated_at on public.notification_rules;
create trigger trg_notification_rules_updated_at before update on public.notification_rules
  for each row execute function public.set_updated_at();

drop trigger if exists trg_n8n_workflows_updated_at on public.n8n_workflows;
create trigger trg_n8n_workflows_updated_at before update on public.n8n_workflows
  for each row execute function public.set_updated_at();

drop trigger if exists trg_client_reports_updated_at on public.client_reports;
create trigger trg_client_reports_updated_at before update on public.client_reports
  for each row execute function public.set_updated_at();

drop trigger if exists trg_agency_settings_updated_at on public.agency_settings;
create trigger trg_agency_settings_updated_at before update on public.agency_settings
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 4. Row Level Security (RLS)
-- -----------------------------------------------------------------------------

alter table public.ai_drafts enable row level security;
alter table public.telegram_config enable row level security;
alter table public.notification_rules enable row level security;
alter table public.n8n_workflows enable row level security;
alter table public.workflow_logs enable row level security;
alter table public.client_reports enable row level security;
alter table public.ai_conversations enable row level security;
alter table public.agency_settings enable row level security;
alter table public.invoice_payment_history enable row level security;

-- Admin-only configuration & operational tables
drop policy if exists "ai_drafts_admin_all" on public.ai_drafts;
create policy "ai_drafts_admin_all" on public.ai_drafts
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "telegram_config_admin_all" on public.telegram_config;
create policy "telegram_config_admin_all" on public.telegram_config
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "notification_rules_admin_all" on public.notification_rules;
create policy "notification_rules_admin_all" on public.notification_rules
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "n8n_workflows_admin_all" on public.n8n_workflows;
create policy "n8n_workflows_admin_all" on public.n8n_workflows
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "workflow_logs_admin_all" on public.workflow_logs;
create policy "workflow_logs_admin_all" on public.workflow_logs
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "ai_conversations_admin_all" on public.ai_conversations;
create policy "ai_conversations_admin_all" on public.ai_conversations
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "agency_settings_admin_all" on public.agency_settings;
create policy "agency_settings_admin_all" on public.agency_settings
  for all using (public.is_admin()) with check (public.is_admin());

-- Tenant-isolated client reports
drop policy if exists "client_reports_admin_all" on public.client_reports;
create policy "client_reports_admin_all" on public.client_reports
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "client_reports_client_select_own" on public.client_reports;
create policy "client_reports_client_select_own" on public.client_reports
  for select using (client_id is not null and client_id = public.current_client_id());

-- Tenant-isolated invoice payment history
drop policy if exists "invoice_payment_history_admin_all" on public.invoice_payment_history;
create policy "invoice_payment_history_admin_all" on public.invoice_payment_history
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "invoice_payment_history_client_select_own" on public.invoice_payment_history;
create policy "invoice_payment_history_client_select_own" on public.invoice_payment_history
  for select using (
    exists (
      select 1 from public.invoices inv
      where inv.id = invoice_id and inv.client_id = public.current_client_id()
    )
  );

-- -----------------------------------------------------------------------------
-- 5. Safe Default Singleton & Notification Rule Rows (no fake customer data)
-- -----------------------------------------------------------------------------

insert into public.agency_settings (id, cpl_alert_threshold)
values ('default', 65)
on conflict (id) do nothing;

insert into public.telegram_config (id, bot_handle, welcome_message, lead_steps, default_chat_id, require_human_approval_for_broadcast)
values (
  'default',
  '',
  'Welcome to AdNexivo! Share a few details and our team will follow up.',
  '[
    {"id":"st-1","field":"name","prompt":"What is your full name?","enabled":true},
    {"id":"st-2","field":"company","prompt":"What is your company name?","enabled":true},
    {"id":"st-3","field":"email","prompt":"What is the best work email to reach you?","enabled":true},
    {"id":"st-4","field":"budget","prompt":"What monthly ad budget are you planning?","enabled":true}
  ]'::jsonb,
  '',
  true
)
on conflict (id) do nothing;

insert into public.notification_rules (event_key, label, channel, enabled, target_chat_id)
values
  ('new_lead', 'New CRM lead submitted', 'telegram', false, ''),
  ('budget_alert', 'Campaign CPL threshold warning', 'telegram', false, ''),
  ('invoice_paid', 'Invoice marked Paid', 'telegram', false, ''),
  ('approval_needed', 'Item added to Human Approval Queue', 'telegram', false, ''),
  ('service_request', 'New Client Portal service request', 'telegram', false, '')
on conflict (event_key) do nothing;
