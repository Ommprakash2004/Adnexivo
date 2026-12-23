-- =============================================================================
-- AdNexivo OS — Complete Supabase PostgreSQL Schema & Row Level Security (RLS)
-- =============================================================================
-- Run this entire script once in the Supabase SQL Editor (Database -> SQL Editor).
-- Safe to re-run: uses IF NOT EXISTS / DROP POLICY IF EXISTS / CREATE OR REPLACE.
--
-- After running:
--   1. Create your first user in Authentication -> Users (or Sign Up in the app).
--   2. Promote your account to admin using SQL (replace the email below):
--        update public.profiles
--        set role = 'admin', client_id = null
--        where email = 'you@youragency.com';
--   3. For each client login, create a row in public.clients, then link their profile:
--        update public.profiles
--        set role = 'client', client_id = '<CLIENT_UUID>'
--        where email = 'client@company.com';
-- =============================================================================

create extension if not exists "pgcrypto";

-- -----------------------------------------------------------------------------
-- 1. Tables
-- -----------------------------------------------------------------------------

create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  company_name text not null,
  primary_contact text not null,
  email text not null,
  phone text not null default '',
  industry text not null default '',
  website text not null default '',
  services text[] not null default '{}',
  monthly_retainer numeric(12,2) not null default 0 check (monthly_retainer >= 0),
  status text not null default 'Onboarding' check (status in ('Active', 'Onboarding', 'Paused', 'At Risk')),
  account_manager text not null default '',
  notes text not null default '',
  joined_date date not null default current_date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null default '',
  full_name text not null default '',
  role text not null default 'client' check (role in ('admin', 'client')),
  client_id uuid references public.clients (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  company text not null,
  contact_name text not null,
  email text not null,
  phone text not null default '',
  industry text not null default 'Inbound Enquiry',
  source text not null default 'Website Form' check (
    source in ('Website Form', 'Meta Lead Form', 'Telegram Bot', 'Referral', 'LinkedIn Outreach', 'Cold Email')
  ),
  stage text not null default 'New' check (
    stage in ('New', 'Contacted', 'Interested', 'Meeting', 'Proposal', 'Won', 'Lost')
  ),
  estimated_value numeric(12,2) not null default 0 check (estimated_value >= 0),
  notes text not null default '',
  last_contacted_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.campaigns (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  name text not null,
  platform text not null check (platform in ('Meta Ads', 'Google Ads', 'LinkedIn Ads', 'TikTok Ads')),
  objective text not null default '',
  budget numeric(12,2) not null default 0 check (budget >= 0),
  spend numeric(12,2) not null default 0 check (spend >= 0),
  leads integer not null default 0 check (leads >= 0),
  clicks integer not null default 0 check (clicks >= 0),
  impressions integer not null default 0 check (impressions >= 0),
  status text not null default 'Draft' check (status in ('Active', 'Paused', 'Draft', 'Pending Approval')),
  start_date date not null default current_date,
  last_modified_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.clients (id) on delete set null,
  title text not null,
  category text not null default 'Campaign' check (
    category in ('Sales', 'Campaign', 'Client', 'Billing', 'Automation')
  ),
  due_date date not null default current_date,
  priority text not null default 'Medium' check (priority in ('Low', 'Medium', 'High')),
  completed boolean not null default false,
  related_label text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.proposals (
  id uuid primary key default gen_random_uuid(),
  number text unique not null,
  client_id uuid not null references public.clients (id) on delete cascade,
  title text not null,
  line_items jsonb not null default '[]'::jsonb,
  tax_rate numeric(5,2) not null default 0 check (tax_rate >= 0 and tax_rate <= 100),
  valid_until date not null,
  status text not null default 'Draft' check (status in ('Draft', 'Sent', 'Accepted', 'Declined')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  number text unique not null,
  client_id uuid not null references public.clients (id) on delete cascade,
  proposal_id uuid references public.proposals (id) on delete set null,
  title text not null,
  line_items jsonb not null default '[]'::jsonb,
  tax_rate numeric(5,2) not null default 0 check (tax_rate >= 0 and tax_rate <= 100),
  due_date date not null,
  issued_date date not null default current_date,
  status text not null default 'Draft' check (status in ('Draft', 'Pending', 'Paid', 'Overdue')),
  paid_at date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.clients (id) on delete set null,
  type text not null check (type in ('lead', 'campaign', 'approval', 'billing', 'client', 'automation', 'ai')),
  summary text not null,
  actor text not null default 'Agency Admin',
  created_at timestamptz not null default now()
);

create table if not exists public.service_requests (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  title text not null,
  category text not null default 'Other' check (
    category in ('Creative Refresh', 'Budget Review', 'Landing Page', 'Tracking & Analytics', 'Other')
  ),
  priority text not null default 'Medium' check (priority in ('Low', 'Medium', 'High')),
  description text not null,
  status text not null default 'Open' check (status in ('Open', 'In Progress', 'Completed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.approval_queue (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('outreach_send', 'campaign_launch', 'budget_change', 'workflow_live')),
  title text not null,
  summary text not null,
  requested_by text not null default 'Agency Admin',
  status text not null default 'Pending' check (status in ('Pending', 'Approved', 'Rejected')),
  target_id text,
  proposed_value text,
  reviewed_by text,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- 2. Indexes
-- -----------------------------------------------------------------------------

create index if not exists idx_profiles_client_id on public.profiles (client_id);
create index if not exists idx_leads_stage on public.leads (stage);
create index if not exists idx_campaigns_client_id on public.campaigns (client_id);
create index if not exists idx_tasks_due_date on public.tasks (due_date);
create index if not exists idx_proposals_client_id on public.proposals (client_id);
create index if not exists idx_invoices_client_id on public.invoices (client_id);
create index if not exists idx_activity_logs_created_at on public.activity_logs (created_at desc);
create index if not exists idx_service_requests_client_id on public.service_requests (client_id);
create index if not exists idx_approval_queue_status on public.approval_queue (status);

-- -----------------------------------------------------------------------------
-- 3. Utility Triggers (updated_at & auto-create profile on signup)
-- -----------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_clients_updated_at on public.clients;
create trigger trg_clients_updated_at before update on public.clients
  for each row execute function public.set_updated_at();

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_leads_updated_at on public.leads;
create trigger trg_leads_updated_at before update on public.leads
  for each row execute function public.set_updated_at();

drop trigger if exists trg_campaigns_updated_at on public.campaigns;
create trigger trg_campaigns_updated_at before update on public.campaigns
  for each row execute function public.set_updated_at();

drop trigger if exists trg_tasks_updated_at on public.tasks;
create trigger trg_tasks_updated_at before update on public.tasks
  for each row execute function public.set_updated_at();

drop trigger if exists trg_proposals_updated_at on public.proposals;
create trigger trg_proposals_updated_at before update on public.proposals
  for each row execute function public.set_updated_at();

drop trigger if exists trg_invoices_updated_at on public.invoices;
create trigger trg_invoices_updated_at before update on public.invoices
  for each row execute function public.set_updated_at();

drop trigger if exists trg_service_requests_updated_at on public.service_requests;
create trigger trg_service_requests_updated_at before update on public.service_requests
  for each row execute function public.set_updated_at();

drop trigger if exists trg_approval_queue_updated_at on public.approval_queue;
create trigger trg_approval_queue_updated_at before update on public.approval_queue
  for each row execute function public.set_updated_at();

-- Automatically insert a safe 'client' profile when a user signs up.
-- Admin role CANNOT be self-assigned via signup metadata — promote via SQL Editor.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, role, client_id)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(coalesce(new.email, ''), '@', 1)),
    'client',
    null
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- -----------------------------------------------------------------------------
-- 4. Row Level Security (RLS) Helpers
-- -----------------------------------------------------------------------------

create or replace function public.is_admin()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

create or replace function public.current_client_id()
returns uuid
language sql
security definer
stable
set search_path = public
as $$
  select client_id from public.profiles where id = auth.uid();
$$;

-- Enable RLS on every table
alter table public.profiles enable row level security;
alter table public.clients enable row level security;
alter table public.leads enable row level security;
alter table public.campaigns enable row level security;
alter table public.tasks enable row level security;
alter table public.proposals enable row level security;
alter table public.invoices enable row level security;
alter table public.activity_logs enable row level security;
alter table public.service_requests enable row level security;
alter table public.approval_queue enable row level security;

-- -----------------------------------------------------------------------------
-- 5. RLS Policies
-- -----------------------------------------------------------------------------

-- PROFILES: users read their own profile; only admins manage roles/client links
drop policy if exists "profiles_select_self_or_admin" on public.profiles;
create policy "profiles_select_self_or_admin" on public.profiles
  for select using (id = auth.uid() or public.is_admin());

drop policy if exists "profiles_update_self_safe" on public.profiles;
create policy "profiles_update_self_safe" on public.profiles
  for update
  using (id = auth.uid())
  with check (
    id = auth.uid()
    and role = (select p.role from public.profiles p where p.id = auth.uid())
    and client_id is not distinct from (select p.client_id from public.profiles p where p.id = auth.uid())
  );

drop policy if exists "profiles_admin_all" on public.profiles;
create policy "profiles_admin_all" on public.profiles
  for all using (public.is_admin()) with check (public.is_admin());

-- CLIENTS: admins full access; clients can only read their own linked client row
drop policy if exists "clients_admin_all" on public.clients;
create policy "clients_admin_all" on public.clients
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "clients_select_own" on public.clients;
create policy "clients_select_own" on public.clients
  for select using (id = public.current_client_id());

-- LEADS: admins full access; public website visitors may INSERT new Website Form enquiries only
drop policy if exists "leads_admin_all" on public.leads;
create policy "leads_admin_all" on public.leads
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "leads_public_insert_enquiry" on public.leads;
create policy "leads_public_insert_enquiry" on public.leads
  for insert
  with check (
    source = 'Website Form'
    and stage = 'New'
    and char_length(trim(company)) between 2 and 160
    and char_length(trim(contact_name)) between 2 and 120
    and char_length(trim(email)) between 5 and 254
    and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'
    and char_length(coalesce(phone, '')) <= 40
    and char_length(coalesce(industry, '')) <= 100
    and char_length(coalesce(notes, '')) <= 2000
    and estimated_value >= 0
    and estimated_value <= 1000000
  );

-- CAMPAIGNS: admins full access; clients read only their own campaigns
drop policy if exists "campaigns_admin_all" on public.campaigns;
create policy "campaigns_admin_all" on public.campaigns
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "campaigns_client_select_own" on public.campaigns;
create policy "campaigns_client_select_own" on public.campaigns
  for select using (client_id = public.current_client_id());

-- TASKS: admins full access
drop policy if exists "tasks_admin_all" on public.tasks;
create policy "tasks_admin_all" on public.tasks
  for all using (public.is_admin()) with check (public.is_admin());

-- PROPOSALS: admins full access; clients read only their own proposals
drop policy if exists "proposals_admin_all" on public.proposals;
create policy "proposals_admin_all" on public.proposals
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "proposals_client_select_own" on public.proposals;
create policy "proposals_client_select_own" on public.proposals
  for select using (client_id = public.current_client_id());

-- INVOICES: admins full access; clients read only their own invoices
drop policy if exists "invoices_admin_all" on public.invoices;
create policy "invoices_admin_all" on public.invoices
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "invoices_client_select_own" on public.invoices;
create policy "invoices_client_select_own" on public.invoices
  for select using (client_id = public.current_client_id());

-- ACTIVITY_LOGS: admins full access; clients read logs scoped to their own client_id
drop policy if exists "activity_logs_admin_all" on public.activity_logs;
create policy "activity_logs_admin_all" on public.activity_logs
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "activity_logs_client_select_own" on public.activity_logs;
create policy "activity_logs_client_select_own" on public.activity_logs
  for select using (client_id is not null and client_id = public.current_client_id());

-- SERVICE_REQUESTS: admins full access; clients can view and create Open requests for their own client_id
drop policy if exists "service_requests_admin_all" on public.service_requests;
create policy "service_requests_admin_all" on public.service_requests
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "service_requests_client_select_own" on public.service_requests;
create policy "service_requests_client_select_own" on public.service_requests
  for select using (client_id = public.current_client_id());

drop policy if exists "service_requests_client_insert_own" on public.service_requests;
create policy "service_requests_client_insert_own" on public.service_requests
  for insert
  with check (
    client_id is not null
    and client_id = public.current_client_id()
    and status = 'Open'
  );

-- APPROVAL_QUEUE: admins full access only
drop policy if exists "approval_queue_admin_all" on public.approval_queue;
create policy "approval_queue_admin_all" on public.approval_queue
  for all using (public.is_admin()) with check (public.is_admin());

-- -----------------------------------------------------------------------------
-- 6. Concurrency- & Deletion-Safe Document Number Sequences & Admin RPCs
-- -----------------------------------------------------------------------------

create sequence if not exists public.proposal_number_seq start with 44 increment by 1;
create sequence if not exists public.invoice_number_seq start with 113 increment by 1;

create or replace function public.next_proposal_number()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  seq_val bigint;
  yr text;
begin
  if not public.is_admin() then
    raise exception 'Forbidden: admin role required';
  end if;
  seq_val := nextval('public.proposal_number_seq');
  yr := to_char(now() at time zone 'UTC', 'YYYY');
  return 'PRP-' || yr || '-' || lpad(seq_val::text, 4, '0');
end;
$$;

create or replace function public.next_invoice_number()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  seq_val bigint;
  yr text;
begin
  if not public.is_admin() then
    raise exception 'Forbidden: admin role required';
  end if;
  seq_val := nextval('public.invoice_number_seq');
  yr := to_char(now() at time zone 'UTC', 'YYYY');
  return 'INV-' || yr || '-' || lpad(seq_val::text, 4, '0');
end;
$$;

revoke all on function public.next_proposal_number() from public, anon;
revoke all on function public.next_invoice_number() from public, anon;
grant execute on function public.next_proposal_number() to authenticated;
grant execute on function public.next_invoice_number() to authenticated;

-- =============================================================================
-- Phase 3 tables (ai_drafts, telegram_config, notification_rules, n8n_workflows,
-- workflow_logs, client_reports, ai_conversations, agency_settings,
-- invoice_payment_history) are defined in:
--   /supabase/migrations/20261223_phase3_full_functionality.sql
-- Run that file after this base schema script in the Supabase SQL Editor.
--
-- Verify tables with:
--   select table_name from information_schema.tables where table_schema = 'public' order by table_name;
-- =============================================================================
