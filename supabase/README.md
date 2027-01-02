# Supabase configuration & schema notes

> **Verification status:** The coding sandbox only has outbound access to GitHub/npm/PyPI, so the live
> Supabase project (`https://joixktocuvosaophirnw.supabase.co`) could **not** be queried or modified.
> Table/column names below are **inferred from the existing client code** in this repository, not from
> a direct schema dump. Do not assume they are complete until verified in the Supabase dashboard.

## Existing objects referenced by the application

| Object | Evidence in existing code |
| --- | --- |
| `organizations` (`id`, `name`, `slug`, `city`, `phone`, likely `email`) | `loadOrg()` selects `name,slug`; `create_organization` RPC takes `org_name`, `org_city`, `org_phone`, `org_email` |
| `organization_members` (`user_id`, `organization_id`, `role`) | `loadOrg()` queries membership by `user_id` |
| `courses` (`id`, `organization_id`, `name`, `price`, `currency`, `created_at`) | `loadDashboard()` and `addCourseBtn` |
| `leads` (`id`, `organization_id`, `course_id`, `full_name`, `phone`, `current_level`, `status`, `consent`, `consent_at`, `source`, `created_at`, `updated_at`) | `loadDashboard()`, `renderLeadRows()`, `addLeadBtn` |
| `students`, `teachers`, `lessons`, `exams`, `enrollments` (each `organization_id` + entity columns exist only in the live schema; no DDL for them is in this repo) | Live RLS migration `20270102122444` (member SELECT / owner-admin write); dashboard academic-data tab (`dashboard.js` ENTITIES) reads/writes them schema-tolerantly |
| RPC `create_organization(org_name, org_city, org_phone, org_email)` | `createOrgBtn` |
| Edge Function `public-school` | `Taalim_Smart_AI_Public.html` (GET `?slug=`, POST lead payload) |

The frontend uses only the **publishable** key `sb_publishable_...`. Server-side secrets must stay in
Supabase Edge Function environment variables.

## Migration to apply (owner action)

`migrations/20261231000001_extend_institution_and_contact.sql` is idempotent and non-destructive:

1. Adds optional columns to `organizations`: `institution_type`, `address`, `description`, `logo_url`, `updated_at`;
   optional `courses.description` and `leads.updated_at` are added when those tables exist.
2. Adds uniquely named RLS policies for member read / owner-admin update of `organizations`, and self-read of `organization_members` (existing policies are not dropped).
3. Adds indexes on `leads`, `courses`, `organization_members`.
4. Creates `contact_messages` with RLS (insert allowed, read restricted to service role).
5. Creates the `institution-logos` storage bucket (public read, owner/admin write under `<org_id>/`).
6. Adds the public-lead columns the `public-school` Edge Function writes when missing: `leads.email`,
   `leads.message`, `leads.preferred_time`, `leads.preferred_language` (`ar|fr|en` check), `leads.consent_at`.
   Without them those visitor-supplied values are silently dropped by the function's schema-drift retry.

Apply it in **Supabase Dashboard → SQL Editor** (paste and run) or via the Supabase CLI (`supabase db push`).
The app degrades gracefully if it has not been applied: core institution creation, courses, leads and
public registration continue to work; extended institution fields, logos and contact form return a clear notice.

## Dashboard settings requiring owner approval / configuration

1. **Authentication → URL Configuration → Redirect URLs**: add
   - `https://hamza99f.github.io/taalim-smart/**`
   - `https://hamza99f.github.io/taalim-smart/login.html`
   - `https://hamza99f.github.io/taalim-smart/register-institution.html`
   - `https://hamza99f.github.io/taalim-smart/reset-password.html`
   (and any Netlify/Render preview origins in use).
2. **Authentication → Email**: confirm whether *Confirm email* is enabled; set the site URL to
   `https://hamza99f.github.io/taalim-smart/` and customize confirmation / recovery templates.
3. **Authentication → Providers → Email**: ensure the email provider is enabled.
4. **Authentication → Logs → SMTP errors**: confirm the Gmail SMTP connection/auth/limits — see
   `docs/EMAIL_DELIVERY.md`. Add `https://hamza99f.github.io/taalim-smart/**` to Redirect URLs.
5. **Edge Functions**: deploy with `bash scripts/deploy-edge-functions.sh` (see `docs/EDGE_FUNCTIONS.md`):
   `public-school` with `--no-verify-jwt`, `delete-account` with JWT verification. Confirm the public
   endpoint accepts the fields sent by `Taalim_Smart_AI_Public.html` (`preferred_time`,
   `preferred_language`, optional `email`/`message`).
6. **Database → Policies**: after applying the migration, run a two-account test to confirm organization A
   cannot read or modify organization B's `leads`, `courses` or `organizations` rows.
