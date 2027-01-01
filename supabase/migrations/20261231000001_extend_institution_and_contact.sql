-- Taalim Smart — idempotent, non-destructive migration
-- Date: 2026-12-31
-- Purpose:
--   1. Add optional institution profile columns used by register-institution.html / dashboard.html.
--   2. Add helpful indexes on existing tables (no table or data is dropped).
--   3. Add a secure contact_messages table for contact.html.
--   4. Add a public-read / owner-write storage bucket for institution logos.
--   5. Add uniquely named RLS policies for the new objects and owner-only organization updates.
--   6. Add the public-lead columns (email, message, preferred_time, preferred_language, consent_at).
--
-- IMPORTANT: This file has NOT been applied to the live Supabase project by the coding agent.
-- The repository owner must review and apply it via the Supabase SQL Editor or `supabase db push`.
-- It assumes the existing schema: organizations, organization_members, courses, leads,
-- and the RPC create_organization(org_name, org_city, org_phone, org_email).

begin;

-- 1. Optional columns on organizations -------------------------------------------------
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'organizations' and column_name = 'institution_type') then
    alter table public.organizations add column institution_type text;
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'organizations' and column_name = 'address') then
    alter table public.organizations add column address text;
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'organizations' and column_name = 'description') then
    alter table public.organizations add column description text;
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'organizations' and column_name = 'logo_url') then
    alter table public.organizations add column logo_url text;
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'organizations' and column_name = 'updated_at') then
    alter table public.organizations add column updated_at timestamptz not null default now();
  end if;
end $$;

-- Optional columns used by the dashboard (course description, lead audit timestamp).
do $$
begin
  if exists (select 1 from information_schema.tables
             where table_schema = 'public' and table_name = 'courses')
     and not exists (select 1 from information_schema.columns
                     where table_schema = 'public' and table_name = 'courses' and column_name = 'description') then
    alter table public.courses add column description text;
  end if;
  if exists (select 1 from information_schema.tables
             where table_schema = 'public' and table_name = 'leads')
     and not exists (select 1 from information_schema.columns
                     where table_schema = 'public' and table_name = 'leads' and column_name = 'updated_at') then
    alter table public.leads add column updated_at timestamptz not null default now();
  end if;
end $$;

-- Keep updated_at fresh when the owner edits institution details.
create or replace function public.taalim_touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists taalim_organizations_touch on public.organizations;
create trigger taalim_organizations_touch
  before update on public.organizations
  for each row execute function public.taalim_touch_updated_at();

-- Helper used by RLS policies (SECURITY DEFINER avoids recursive RLS evaluation).
create or replace function public.taalim_is_org_admin(target_org uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.organization_members m
    where m.organization_id = target_org
      and m.user_id = auth.uid()
      and lower(coalesce(m.role, '')) in ('owner', 'admin')
  );
$$;

revoke all on function public.taalim_is_org_admin(uuid) from public;
grant execute on function public.taalim_is_org_admin(uuid) to authenticated;

-- 2. RLS policies for organization read/update (uniquely named; existing policies untouched)
alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;

drop policy if exists taalim_organizations_member_select on public.organizations;
create policy taalim_organizations_member_select on public.organizations
  for select to authenticated
  using (exists (
    select 1 from public.organization_members m
    where m.organization_id = organizations.id and m.user_id = auth.uid()
  ));

drop policy if exists taalim_organizations_admin_update on public.organizations;
create policy taalim_organizations_admin_update on public.organizations
  for update to authenticated
  using (public.taalim_is_org_admin(id))
  with check (public.taalim_is_org_admin(id));

drop policy if exists taalim_members_self_select on public.organization_members;
create policy taalim_members_self_select on public.organization_members
  for select to authenticated
  using (user_id = auth.uid());

-- 3. Indexes on existing tables (if not already present) --------------------------------
create index if not exists taalim_leads_org_created_idx on public.leads (organization_id, created_at desc);
create index if not exists taalim_leads_org_status_idx on public.leads (organization_id, status);
create index if not exists taalim_courses_org_idx on public.courses (organization_id);
create index if not exists taalim_members_user_idx on public.organization_members (user_id);

-- 4. Contact messages -------------------------------------------------------------------
create table if not exists public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 100),
  email text not null check (email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]{2,}$'),
  subject text not null check (char_length(trim(subject)) between 3 and 140),
  message text not null check (char_length(trim(message)) between 10 and 2000),
  created_at timestamptz not null default now()
);

alter table public.contact_messages enable row level security;

-- Anyone can submit a message; only the service role (Supabase dashboard) can read them.
drop policy if exists taalim_contact_insert on public.contact_messages;
create policy taalim_contact_insert on public.contact_messages
  for insert to anon, authenticated
  with check (true);

-- 5. Public-read / owner-write logo storage --------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('institution-logos', 'institution-logos', true, 2097152,
        array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists taalim_logo_public_read on storage.objects;
create policy taalim_logo_public_read on storage.objects
  for select to public
  using (bucket_id = 'institution-logos');

drop policy if exists taalim_logo_owner_write on storage.objects;
create policy taalim_logo_owner_write on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'institution-logos'
    and (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    and public.taalim_is_org_admin(((storage.foldername(name))[1])::uuid)
  );

drop policy if exists taalim_logo_owner_update on storage.objects;
create policy taalim_logo_owner_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'institution-logos'
    and (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    and public.taalim_is_org_admin(((storage.foldername(name))[1])::uuid)
  );

-- 6. Public-lead columns collected by the public-school Edge Function ---------------------
-- Without these, email/message/preferred time & language submitted on the public page are
-- silently dropped by the schema-drift retry in the Edge Function. Added only when missing.
do $$
begin
  if exists (select 1 from information_schema.tables
             where table_schema = 'public' and table_name = 'leads') then
    if not exists (select 1 from information_schema.columns
                   where table_schema = 'public' and table_name = 'leads' and column_name = 'email') then
      alter table public.leads add column email text;
    end if;
    if not exists (select 1 from information_schema.columns
                   where table_schema = 'public' and table_name = 'leads' and column_name = 'message') then
      alter table public.leads add column message text;
    end if;
    if not exists (select 1 from information_schema.columns
                   where table_schema = 'public' and table_name = 'leads' and column_name = 'preferred_time') then
      alter table public.leads add column preferred_time text;
    end if;
    if not exists (select 1 from information_schema.columns
                   where table_schema = 'public' and table_name = 'leads' and column_name = 'preferred_language') then
      alter table public.leads add column preferred_language text
        check (preferred_language is null or preferred_language in ('ar', 'fr', 'en'));
    end if;
    if not exists (select 1 from information_schema.columns
                   where table_schema = 'public' and table_name = 'leads' and column_name = 'consent_at') then
      alter table public.leads add column consent_at timestamptz;
    end if;
  end if;
end $$;

commit;
