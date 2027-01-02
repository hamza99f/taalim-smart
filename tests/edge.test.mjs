/**
 * Edge Function contract suite.
 *
 * The Deno functions cannot be executed here (no Deno runtime, no Supabase project), so the pure
 * validation/whitelisting logic they share lives in `supabase/functions/public-school/validate.mjs`
 * and is unit-tested for real below. The remaining assertions guard the deployment contract that
 * would silently break the public page (JWT mode, service-role usage, CORS, secret hygiene).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  clean,
  escapeLikePattern,
  isValidKey,
  isUnknownColumnError,
  parseLead,
  publicCourse,
  publicOrg,
  withoutOptionalColumns,
} from '../supabase/functions/public-school/validate.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (...parts) => fs.readFileSync(path.join(ROOT, ...parts), 'utf8');

const validLead = {
  slug: 'british-language-academy',
  full_name: '  Youssef   El Amrani ',
  phone: '0612345678',
  email: 'youssef@example.com',
  consent: true,
};

test('public lead validation accepts a normal submission and normalises the text', () => {
  const parsed = parseLead(validLead, ['c1', 'c2']);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.key, 'british-language-academy');
  assert.equal(parsed.lead.full_name, 'Youssef El Amrani');
  assert.equal(parsed.lead.status, 'new');
  assert.equal(parsed.lead.source, 'public');
  assert.equal(parsed.lead.consent, true);
  assert.match(parsed.lead.consent_at, /^\d{4}-\d{2}-\d{2}T/);
});

test('public lead validation rejects missing/invalid fields with stable error codes', () => {
  assert.equal(parseLead({ ...validLead, slug: '' }).error, 'missing_slug');
  assert.equal(parseLead({ ...validLead, full_name: 'A' }).error, 'invalid_name');
  assert.equal(parseLead({ ...validLead, phone: '123' }).error, 'invalid_phone');
  assert.equal(parseLead({ ...validLead, phone: '<script>' }).error, 'invalid_phone');
  assert.equal(parseLead({ ...validLead, email: 'not-an-email' }).error, 'invalid_email');
  assert.equal(parseLead({ ...validLead, consent: false }).error, 'consent_required');
  assert.equal(parseLead({ ...validLead, consent: 'on' }).ok, true);
});

test('honeypot submissions are ignored and never produce a lead', () => {
  const parsed = parseLead({ ...validLead, website: 'http://spam.example' });
  assert.deepEqual(parsed, { ignore: true });
});

test('a course that does not belong to the institution is dropped from the lead', () => {
  const foreign = parseLead({ ...validLead, course_id: 'some-other-org-course' }, ['c1']);
  assert.equal(foreign.lead.course_id, null);
  const own = parseLead({ ...validLead, course_id: 'c1' }, ['c1']);
  assert.equal(own.lead.course_id, 'c1');
});

test('lead payload never carries privileged fields supplied by the browser', () => {
  const parsed = parseLead({
    ...validLead,
    organization_id: 'attacker-chosen-org',
    status: 'enrolled',
    id: 'forged-id',
    created_at: '2000-01-01',
    role: 'owner',
  }, []);
  assert.equal(parsed.lead.organization_id, undefined);
  assert.equal(parsed.lead.id, undefined);
  assert.equal(parsed.lead.created_at, undefined);
  assert.equal(parsed.lead.status, 'new');
});

test('public organisation payload is a strict whitelist of public fields', () => {
  const org = publicOrg({
    id: 'o1',
    name: 'British Language Academy',
    city: 'Settat',
    slug: 'bla',
    description: 'Centre de langues',
    owner_id: 'user-secret',
    service_role_note: 'do not leak',
    email: 'contact@bla.ma',
  });
  assert.deepEqual(Object.keys(org).sort(), ['city', 'description', 'email', 'id', 'name', 'slug']);
  assert.equal(org.owner_id, undefined);
  assert.equal(org.service_role_note, undefined);
});

test('public course payload exposes price/currency/description only', () => {
  const course = publicCourse({ id: 'c1', name: 'IELTS', price: 2000, currency: 'MAD', description: 'Prep', organization_id: 'o1', is_active: true });
  assert.deepEqual(course, { id: 'c1', name: 'IELTS', price: 2000, currency: 'MAD', description: 'Prep' });
  assert.equal(publicCourse({ id: 'c2', name: 'TOEFL' }).price, undefined);
});

test('schema-drift fallback retries without the optional columns only', () => {
  const payload = { organization_id: 'o1', full_name: 'X', phone: '0612345678', email: 'a@b.co', message: 'hi', preferred_time: 'soir', consent_at: 'now', status: 'new', source: 'public', consent: true, current_level: 'B1' };
  const base = withoutOptionalColumns(payload);
  assert.equal(base.email, undefined);
  assert.equal(base.message, undefined);
  assert.equal(base.preferred_time, undefined);
  assert.equal(base.consent_at, undefined);
  assert.equal(base.organization_id, 'o1');
  assert.equal(base.current_level, 'B1', 'base column is kept so staff keep the level');
  assert.equal(isUnknownColumnError({ code: '42703' }), true);
  assert.equal(isUnknownColumnError({ message: 'column leads.email does not exist' }), true);
  assert.equal(isUnknownColumnError({ code: '23505' }), false);
});

test('legacy preferred_contact_time name and preferred_language are preserved, unknown languages dropped', () => {
  const parsed = parseLead({
    ...validLead,
    preferred_contact_time: 'evening',
    preferred_language: 'FR',
    message: '  Je veux des infos  ',
  }, []);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.lead.preferred_time, 'evening', 'legacy field name must not lose the value');
  assert.equal(parsed.lead.preferred_language, 'fr', 'language is normalised to the whitelist');
  assert.equal(parsed.lead.message, 'Je veux des infos');
  const canonical = parseLead({ ...validLead, preferred_time: 'morning', preferred_language: 'ar' }, []);
  assert.equal(canonical.lead.preferred_time, 'morning');
  assert.equal(canonical.lead.preferred_language, 'ar');
  const junk = parseLead({ ...validLead, preferred_language: '<script>' }, []);
  assert.equal(junk.lead.preferred_language, undefined, 'non-whitelisted language is never stored');
  const base = withoutOptionalColumns({ ...parsed.lead, organization_id: 'o1' });
  assert.equal(base.preferred_language, undefined, 'schema-drift fallback drops the optional column');
  assert.equal(base.preferred_time, undefined);
});

test('LIKE patterns are escaped so slug underscores cannot match a different institution', () => {
  assert.equal(escapeLikePattern('british_language'), 'british\\_language');
  assert.equal(escapeLikePattern('a%b\\c'), 'a\\%b\\\\c');
  assert.equal(escapeLikePattern('plain-slug'), 'plain-slug');
  const src = read('supabase/functions/public-school/index.ts');
  assert.match(src, /ilike\("slug", escapeLikePattern\(key\)\)/, 'GET lookup escapes LIKE wildcards');
});

test('the migration creates the public-lead columns the function writes', () => {
  const sql = read('supabase/migrations/20261231000001_extend_institution_and_contact.sql');
  for (const col of ['email', 'message', 'preferred_time', 'preferred_language', 'consent_at']) {
    assert.match(sql, new RegExp(`column_name = '${col}'`), `migration adds leads.${col} when missing`);
  }
  assert.match(sql, /preferred_language in \('ar', 'fr', 'en'\)/, 'language restricted by a check constraint');
});

test('slug/id keys are validated before touching the database', () => {
  assert.equal(isValidKey('british-language-academy'), true);
  assert.equal(isValidKey('5c1f3a2e-8a1b-4c5d-9e0f-1234567890ab'), true);
  assert.equal(isValidKey('<script>'), false);
  assert.equal(isValidKey("x'; drop table organizations; --"), false);
  assert.equal(clean('  a   b  ', 10), 'a b');
});

test('public-school function trusts no caller input and uses the service role from the environment', () => {
  const src = read('supabase/functions/public-school/index.ts');
  assert.match(src, /Deno\.serve/);
  assert.match(src, /Deno\.env\.get\("SUPABASE_SERVICE_ROLE_KEY"\)/);
  assert.match(src, /Access-Control-Allow-Origin/);
  assert.match(src, /req\.method === "OPTIONS"/);
  assert.match(src, /rateLimited\(/);
  assert.match(src, /parseLead\(/);
  assert.match(src, /insertLead\(/);
  assert.doesNotMatch(src, /sb_publishable_/, 'the publishable key must not be embedded');
  assert.doesNotMatch(src, /service_role"\s*:\s*"[A-Za-z0-9._-]{20,}/, 'no hard-coded service key');
  assert.doesNotMatch(src, /eyJ[A-Za-z0-9_-]{20,}\./, 'no hard-coded JWT');
});

test('RLS coverage: every organisation table is member-read/admin-write and definer functions pin search_path', () => {
  const mig1 = read('supabase/migrations/20261231000001_extend_institution_and_contact.sql');
  const mig2 = read('supabase/migrations/20270101162722_add_missing_public_lead_fields.sql');
  const mig3 = read('supabase/migrations/20270102122444_enforce_org_admin_write_permissions.sql');
  const all = mig1 + mig2 + mig3;

  // Core tables explicitly RLS-enabled in the base migration.
  for (const t of ['organizations', 'organization_members', 'contact_messages']) {
    assert.match(all, new RegExp(`alter table public\\.${t} enable row level security`), `${t} has RLS enabled`);
  }
  // The seven organisation-scoped tables are recreated in the live hardening migration as
  // member-SELECT plus owner/admin INSERT/UPDATE/DELETE.
  for (const t of ['courses', 'leads', 'students', 'teachers', 'lessons', 'exams', 'enrollments']) {
    assert.match(mig3, new RegExp(`'${t}'`), `${t} is covered by the admin-write hardening`);
  }
  for (const suffix of ['_member_select', '_admin_insert', '_admin_update', '_admin_delete']) {
    assert.match(mig3, new RegExp(suffix), `policy ${suffix} is created`);
  }
  assert.match(mig3, /private\.is_org_admin\(organization_id\)/, 'writes check owner/admin membership server-side');
  assert.match(mig1, /taalim_organizations_admin_update/, 'organisation edits are admin-only');

  // Contact messages: exactly one policy in the repo migrations, and it is insert-only
  // (reading stays service-role-only, matching the dashboard-only client usage).
  const contactPolicies = [...mig1.matchAll(/create policy (\w+) on public\.contact_messages([\s\S]*?);/g)];
  assert.equal(contactPolicies.length, 1, 'contact_messages has exactly one policy');
  assert.match(contactPolicies[0][2], /for insert/, 'that policy is insert-only');

  // Storage logos: public read, owner/admin write scoped by org folder.
  assert.match(mig1, /taalim_logo_public_read/, 'logo bucket is publicly readable');
  assert.match(mig1, /taalim_logo_owner_write/, 'logo writes are owner/admin-only');

  // Every SECURITY DEFINER function must pin search_path (SQL injection via search_path guard).
  // Count the attribute on its own line so the explanatory comment mentioning it is not miscounted.
  const definers = (all.match(/^[ \t]*security definer[ \t]*$/gim) || []).length;
  const searchPaths = (all.match(/set search_path/gi) || []).length;
  assert.ok(definers >= 2, `expected the known definer helpers, found ${definers}`);
  assert.equal(searchPaths, definers, 'every SECURITY DEFINER function sets search_path');
});

test('all three hosting configs expose the same clean-URL redirects', () => {
  const fromRedirects = read('site/_redirects').split('\n')
    .filter((l) => l.trim() && !l.startsWith('#')).map((l) => l.trim().split(/\s+/)[0]);
  const netlify = [...read('netlify.toml').matchAll(/from\s*=\s*"([^"]+)"/g)].map((m) => m[1]);
  const render = [...read('render.yaml').matchAll(/source:\s*(\/\S+)/g)].map((m) => m[1]);
  assert.ok(fromRedirects.length >= 10, `sanity: _redirects parsed (${fromRedirects.length})`);
  for (const src of fromRedirects) {
    assert.ok(netlify.includes(src), `netlify.toml is missing redirect ${src} (site/_redirects has it)`);
    assert.ok(render.includes(src), `render.yaml is missing route ${src} (site/_redirects has it)`);
  }
});

test('edge functions fail closed with a JSON 500 when platform secrets are missing', () => {
  const pub = read('supabase/functions/public-school/index.ts');
  assert.match(pub, /if \(!supabaseUrl \|\| !serviceKey\) return json\(\{ error: "server_error" \}, 500\)/, 'public-school guards missing env instead of crashing');
  assert.match(pub, /\.order\("created_at", \{ ascending: true \}\)/, 'public courses are returned in a stable chronological order');
  const del = read('supabase/functions/delete-account/index.ts');
  assert.match(del, /SUPABASE_PUBLISHABLE_KEY/, 'delete-account accepts the newer publishable-key env name');
  assert.match(del, /if \(!url \|\| !anonKey \|\| !serviceKey\) return json\(\{ error: "server_misconfigured" \}, 500\)/, 'delete-account fails closed without env');
});

test('delete-account deletes only the caller and refuses institution owners', () => {
  const src = read('supabase/functions/delete-account/index.ts');
  assert.match(src, /auth\.getUser\(\)/);
  assert.match(src, /admin\.auth\.admin\.deleteUser\(user\.id\)/);
  assert.match(src, /account_owns_organization/);
  assert.match(src, /409/);
  assert.doesNotMatch(src, /req\.json\(\)[^]*userId/, 'must not accept a caller-supplied user id');
  assert.doesNotMatch(src, /sb_publishable_/);
});

test('the deploy script publishes the public endpoint without JWT verification', () => {
  const script = read('scripts/deploy-edge-functions.sh');
  assert.match(script, /functions deploy public-school[^]*--no-verify-jwt/);
  const deleteLine = script.split('\n').find((line) => line.includes('functions deploy delete-account'));
  assert.ok(deleteLine, 'delete-account is deployed too');
  assert.doesNotMatch(deleteLine, /--no-verify-jwt/, 'account deletion must keep JWT verification');
  assert.match(read('docs/EDGE_FUNCTIONS.md'), /public-school/);
  assert.ok(fs.statSync(path.join(ROOT, 'scripts/deploy-edge-functions.sh')).mode & 0o111, 'script is executable');
});

test('the RLS check script simulates a member of another institution and anonymous access', () => {
  const sql = read('supabase/tests/rls_isolation.sql');
  assert.match(sql, /set local role authenticated/);
  assert.match(sql, /set local role anon/);
  assert.match(sql, /request\.jwt\.claims/);
  assert.match(sql, /institution B is readable by a member of A/);
  assert.match(sql, /could insert a lead into institution B/);
  assert.match(sql, /anon/);
  assert.match(sql, /RLS CHECK PASSED/);
  assert.match(sql, /rollback;/i, 'the check never modifies data');
  assert.doesNotMatch(sql, /delete from public\.leads where organization_id = b_org;\s*commit/i);
});
