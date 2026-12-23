-- =============================================================================
-- AdNexivo OS — Phase 2 Security & Database Integrity Migration (Idempotent)
-- =============================================================================
-- Safe to re-run on an existing database. Does NOT delete or reset any data.
-- Run in Supabase Dashboard -> SQL Editor.
-- =============================================================================

-- 1. Tighten client service_requests INSERT policy: force status = 'Open'
drop policy if exists "service_requests_client_insert_own" on public.service_requests;
create policy "service_requests_client_insert_own" on public.service_requests
  for insert
  with check (
    client_id is not null
    and client_id = public.current_client_id()
    and status = 'Open'
  );

-- 2. Tighten public website lead INSERT policy with field bounds and email format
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

-- 3. Concurrency- & deletion-safe sequences for proposal and invoice numbers
create sequence if not exists public.proposal_number_seq start with 44 increment by 1;
create sequence if not exists public.invoice_number_seq start with 113 increment by 1;

-- Advance sequences past any existing numeric suffix without resetting backwards
do $$
declare
  max_prp bigint;
  max_inv bigint;
begin
  select coalesce(max(nullif(regexp_replace(number, '.*-([0-9]+)$', '\1'), number)::bigint), 43)
    into max_prp
    from public.proposals
    where number ~ '-[0-9]+$';

  if max_prp >= coalesce((select last_value from public.proposal_number_seq), 1) then
    perform setval('public.proposal_number_seq', max_prp, true);
  end if;

  select coalesce(max(nullif(regexp_replace(number, '.*-([0-9]+)$', '\1'), number)::bigint), 112)
    into max_inv
    from public.invoices
    where number ~ '-[0-9]+$';

  if max_inv >= coalesce((select last_value from public.invoice_number_seq), 1) then
    perform setval('public.invoice_number_seq', max_inv, true);
  end if;
end $$;

-- Admin-only RPCs returning unique, sequential proposal/invoice numbers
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
