-- Taalim Smart: enforce owner/admin writes in Postgres, not only in the UI.
-- Staff members retain read access to their own organisation but cannot mutate records.

create or replace function private.is_org_admin(target_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.organization_members m
    where m.organization_id = target_org
      and m.user_id = (select auth.uid())
      and lower(coalesce(m.role, '')) in ('owner', 'admin')
  );
$function$;

grant usage on schema private to authenticated;
revoke all on function private.is_org_admin(uuid) from public, anon;
grant execute on function private.is_org_admin(uuid) to authenticated;

-- Replace broad "any member can manage" policies with read-for-members,
-- write-for-owner/admin policies. Existing data is untouched.
drop policy if exists "Members can manage courses" on public.courses;
drop policy if exists courses_org_access on public.courses;
drop policy if exists "Members can manage leads" on public.leads;
drop policy if exists leads_org_access on public.leads;
drop policy if exists enrollments_org_access on public.enrollments;
drop policy if exists exams_org_access on public.exams;
drop policy if exists lessons_org_access on public.lessons;
drop policy if exists students_org_access on public.students;
drop policy if exists teachers_org_access on public.teachers;

do $policy$
declare
  tbl text;
begin
  foreach tbl in array array['courses','leads','enrollments','exams','lessons','students','teachers']
  loop
    execute format(
      'create policy %I on public.%I for select to authenticated using (private.is_org_member(organization_id))',
      tbl || '_member_select', tbl
    );
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (private.is_org_admin(organization_id))',
      tbl || '_admin_insert', tbl
    );
    execute format(
      'create policy %I on public.%I for update to authenticated using (private.is_org_admin(organization_id)) with check (private.is_org_admin(organization_id))',
      tbl || '_admin_update', tbl
    );
    execute format(
      'create policy %I on public.%I for delete to authenticated using (private.is_org_admin(organization_id))',
      tbl || '_admin_delete', tbl
    );
  end loop;
end
$policy$;

-- Keep organisation reads available to members, but restrict updates to admins.
drop policy if exists taalim_organizations_admin_update on public.organizations;
create policy taalim_organizations_admin_update
on public.organizations
for update
to authenticated
using (private.is_org_admin(id))
with check (private.is_org_admin(id));

-- The old helper is no longer referenced by policies or the client API.
revoke all on function public.taalim_is_org_admin(uuid) from public, anon, authenticated;
