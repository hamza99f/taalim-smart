-- Taalim Smart — RLS isolation check (OWNER-RUN, read-only)
--
-- Why this file exists: the coding agent cannot reach the live Supabase project (outbound network is
-- blocked in its build sandbox), so row-level security is verified by *this* script, which the project
-- owner pastes into Supabase → SQL Editor. It changes nothing: everything runs in a transaction that is
-- rolled back at the end.
--
-- Result: the SQL Editor log ends with either
--     NOTICE: RLS CHECK PASSED
-- or
--     ERROR:  RLS CHECK FAILED: <the exact leak>
--
-- Requirements: at least two institutions with two different members (create a second test
-- institution from the app if needed). If that is missing, the script aborts with a clear message
-- instead of pretending to pass.

begin;

do $$
declare
  a_org uuid; a_user uuid;
  b_org uuid; b_user uuid;
  n bigint;
  leaks text[] := '{}';
begin
  select m.organization_id, m.user_id into a_org, a_user
    from public.organization_members m order by m.organization_id limit 1;

  select m.organization_id, m.user_id into b_org, b_user
    from public.organization_members m
    where m.organization_id <> a_org and m.user_id <> a_user
    order by m.organization_id limit 1;

  if a_org is null or b_org is null then
    raise exception 'RLS CHECK ABORTED: two institutions with different members are required (found A=% B=%)', a_org, b_org;
  end if;

  raise notice 'Institutions: A=% (user %), B=% (user %)', a_org, a_user, b_org, b_user;

  -- ---------------------------------------------------------------- act as a member of institution A
  perform set_config('request.jwt.claims', json_build_object('sub', a_user, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';

  select count(*) into n from public.organizations;
  raise notice 'member of A sees % organization(s)', n;
  if n <> 1 then leaks := leaks || format('member of A sees % institutions (expected 1)', n); end if;

  select count(*) into n from public.organizations where id = b_org;
  if n <> 0 then leaks := leaks || 'institution B is readable by a member of A'; end if;

  select count(*) into n from public.leads where organization_id = b_org;
  if n <> 0 then leaks := leaks || format('% lead(s) of institution B readable by a member of A', n); end if;

  select count(*) into n from public.courses where organization_id = b_org;
  if n <> 0 then leaks := leaks || format('% course(s) of institution B readable by a member of A', n); end if;

  update public.organizations set name = name where id = b_org;
  get diagnostics n = row_count;
  if n <> 0 then leaks := leaks || 'institution B was updatable by a member of A'; end if;

  delete from public.leads where organization_id = b_org;
  get diagnostics n = row_count;
  if n <> 0 then leaks := leaks || format('% lead(s) of institution B deleted by a member of A', n); end if;

  -- Writing into another institution must be refused by RLS (SQLSTATE 42501).
  begin
    insert into public.leads (organization_id, full_name, phone)
    values (b_org, 'RLS probe', '0600000000');
    leaks := leaks || 'a member of A could insert a lead into institution B';
  exception when insufficient_privilege then
    raise notice 'cross-institution insert blocked by RLS (expected)';
  end;

  execute 'reset role';

  -- ------------------------------------------------------------------------------ anonymous visitor
  perform set_config('request.jwt.claims', '', true);
  execute 'set local role anon';

  begin
    select count(*) into n from public.organizations;
    if n <> 0 then leaks := leaks || format('anonymous visitors can read % institution(s) directly', n); end if;
  exception when insufficient_privilege then
    raise notice 'anonymous read of organizations blocked by RLS (expected)';
  end;

  begin
    select count(*) into n from public.leads;
    if n <> 0 then leaks := leaks || format('anonymous visitors can read % lead(s)', n); end if;
  exception when insufficient_privilege then
    raise notice 'anonymous read of leads blocked by RLS (expected)';
  end;

  execute 'reset role';

  if cardinality(leaks) > 0 then
    raise exception 'RLS CHECK FAILED: %', array_to_string(leaks, ' | ');
  end if;

  raise notice 'RLS CHECK PASSED';
end $$;

rollback;
