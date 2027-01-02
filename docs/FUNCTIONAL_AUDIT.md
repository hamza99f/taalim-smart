# Taalim Smart — Phase 5 functional audit

**Date:** 2026-12-31 · **Scope:** `https://hamza99f.github.io/taalim-smart/` (static client + Supabase backend)
**Method:** every published page loaded in a real DOM (jsdom) with a mocked Supabase client; each control was
clicked/submitted and the resulting navigation, RPC, database call or error message was observed.
Automated suites: `tests/app.test.mjs` (24 tests) and `tests/audit.test.mjs` (24 tests).
Static checks: `python3 scripts/validate.py`.

## Status legend

- **PASS** — executed and observed working (evidence: named automated test / HTTP check).
- **FAIL** — executed and broken (see “Problem” and “Repair”).
- **BLOCKED** — needs the project owner, credentials, or a live service that is unreachable from the build sandbox.
- **NOT TESTED** — no verification possible in this environment.

## Page / feature audit

| Page / Feature | Test performed | Result | Problem found | Repair |
| --- | --- | --- | --- | --- |
| `index.html` (home) | Load, console errors, nav/footer links, CTA targets, mobile drawer, FR switch, title localisation | **PASS** | none | — |
| `about.html` | Load, nav/footer links, FR switch | **PASS** | none | — |
| `services.html` | Load, nav/footer links, skip-link + `aria-current`, FR switch | **PASS** | no skip link / no `aria-current` (a11y) | Skip link + `aria-current="page"` + `<main id="main">` added to all pages |
| `contact.html` | Empty submit, valid submit (DB insert), missing-table path | **PASS** (client) / **BLOCKED** (live DB) | Live insert depends on owner applying `contact_messages` migration | Migration already provided; UI shows an honest “not configured” warning |
| `help.html` (FAQ) | Render, search hit, search miss, category filter | **PASS** | none | FAQ entry about missing confirmation emails added |
| `login.html` | Empty submit, invalid credentials, valid login, `next=` redirect, unconfirmed address, `?confirmed=1` banner | **PASS** (mock) / **BLOCKED** (live) | Unconfirmed address previously gave a generic error; no confirmation banner | Dedicated “email not confirmed” message with link to the confirmation page; success banner on `?confirmed=1` |
| `register.html` (student) | Empty submit, password mismatch, short password, consent, `signUp` payload + `emailRedirectTo`, duplicate account | **PASS** (mock) / **BLOCKED** (live) | No account type, no pending state, no duplicate handling | Account type selector, `emailRedirectTo=/login.html?confirmed=1`, duplicate/rate-limit handling, redirect to the pending page |
| `confirm-email.html` | Load, email prefill, empty submit, resend, cooldown | **PASS** (mock) / **BLOCKED** (delivery) | Page did not exist in Phase 2 | New page with resend + 60 s cooldown + Gmail guidance |
| `reset-password.html` | Request link (redirect URL), recovery fragment, password update, mismatch, expired link | **PASS** (mock) / **BLOCKED** (live delivery) | Submit button used the page title as its label; expired/invalid link silent | `auth.sendReset` label, expired-link error, sign-out + redirect to `login.html?reset=1` |
| `register-institution.html` | Empty submit, invalid phone/email, logged-in flow → `create_organization`, unconfirmed flow → pending + resend, draft storage/restore | **PASS** | Entered institution data was lost when email confirmation was required | Draft saved in `sessionStorage`, restored after confirmation, inline resend button |
| `dashboard.html` (institution) | Auth guard, tabs, metrics, course create, lead create/search/filter/status/delete, CSV export, copy public link, institution update, logout, no-org state, missing-slug state | **PASS** (mock) / **BLOCKED** (live RLS) | `updated_at` update failed on base schema; missing slug produced `?slug=undefined`; description silently dropped | Fallbacks + explicit warnings; public link disabled and explained when no slug |
| `student.html` | Guest panel, signed-in panel, lookup validation, saved institutions, course deep links, logout | **PASS** | No account panel; saved institutions showed raw slugs only | Account panel + named institutions + per-course deep links |
| `profile.html` | Account data, name update, password validation, unverified state, resend, logout | **PASS** | No way to resend confirmation for an unverified account | “Resend confirmation” action shown only when unverified |
| `Taalim_Smart_AI_Public.html` (public institution page) | Slug lookup, course list, `?course=` preselect, per-course apply button, lead submit payload, success message, missing slug | **PASS** (client) / **BLOCKED** (Edge Function live) | `?course=` deep link was ignored; no course → application path; document title never named the institution | Preselect + “Demander ce cours” buttons + form focus; title set to the institution name |
| `privacy.html`, `terms.html` | Load, AR/FR content and direction | **PASS** | none | — |
| `404.html` | Load, working home link, FR switch | **PASS** | none | — |
| Legacy `/Taalim_Smart_AI_Connected.html`, root stubs | Redirect behaviour | **PASS** | none | — |
| Email **delivery** (Gmail SMTP) | Supabase Auth logs, SMTP handshake, inbox arrival | **BLOCKED** | Project host unreachable from the sandbox, no owner credentials | Runbook + alternatives in `docs/EMAIL_DELIVERY.md` |
| Live signup / login / confirmation / reset | Real accounts against `joixktocuvosaophirnw` | **BLOCKED** | Same as above | Owner checklist in `docs/EMAIL_DELIVERY.md` §4 |
| Live RLS isolation (org A vs org B) | Two real accounts | **BLOCKED** | Requires live project + owner-created test users | Policy review done statically; two-account test documented |
| Live logo upload / `institution-logos` bucket | Real upload | **BLOCKED** | Bucket is created by the owner-applied migration | Upload code path covered by mocked storage test |
| Real browser rendering (Chrome/Safari/Firefox), real mobile devices | Visual + touch testing | **NOT TESTED** | No browser engine in the sandbox (jsdom is not a renderer) | Responsive CSS reviewed; viewport/charset/layout assertions added |

## Defects found and repaired in this phase

1. **Dead `?course=` parameter** — `T.publicUrl(slug, courseId)` produced a deep link that the public page ignored. Now the course is preselected, highlighted, and reachable through per-course apply buttons.
2. **No course → application path** — the public course list was read-only. Each course now has an apply action that selects it, scrolls to the form and focuses the first field.
3. **Institution data loss on confirmation** — institution details typed before e-mail confirmation were discarded. Drafts are stored and restored, with a resend action on the same screen.
4. **Unverified profile had no recovery action** — added “resend confirmation” scoped to unverified accounts.
5. **Missing organization slug produced a broken public link** — the dashboard now disables the copy button, hides the open link and explains why.
6. **`leads.updated_at` update failed on the base schema** — status changes retry without `updated_at`.
7. **`courses.description` dropped silently** — an explicit warning is shown when the optional column is not present.
8. **Password-recovery submit button mislabelled** — now “Envoyer le lien de réinitialisation / إرسال رابط الاستعادة”.
9. **Document titles did not follow the language** — page titles are localised from `<body data-page>` for AR/FR.
10. **Accessibility gaps** — skip link, `<main id="main">`, `aria-current="page"` on the active nav item, `aria-expanded` verified on the mobile menu.
11. **Student portal could not discover courses** — saved institutions now expose their courses as deep links.

## Evidence commands

```bash
python3 scripts/validate.py        # 24 HTML / 16 JS files + Edge Function logic, links, anchors, secrets
npm test                           # 98 tests: app (24) + audit (37) + android (18) + edge (19)
python3 -m http.server 8080 --directory site   # local smoke test of every route
```

## What is explicitly *not* claimed

- “HTTP 200” is not treated as proof of e-mail delivery; only the four states in `docs/EMAIL_DELIVERY.md` count.
- No live Supabase query, RLS check, Edge Function call or SMTP handshake was executed from this environment.
- No real mobile device or browser engine was available; responsive behaviour was reviewed in CSS and asserted structurally, not visually.


## Phase 6 — Android / Google Play

See [ANDROID_EVIDENCE.md](ANDROID_EVIDENCE.md) for the Android packaging matrix, packaged-app facts,
defects repaired and the list of owner actions that remain (signing, Play Console upload, live
device/Supabase verification).

## Phase 7 — public-lead contract completion (2027-01-01)

Found by tracing every field from the public form → Edge Function → `leads` table → dashboard.
Automated suites now total **90 tests** (app 24 · audit 34 · android 16 · edge 16), all passing.

| # | Defect found | Repair |
| --- | --- | --- |
| 1 | Public form submitted `preferred_contact_time` but the Edge Function only reads `preferred_time` — the preferred contact time was silently dropped | Form now sends the canonical `preferred_time`; the server also accepts the legacy name as an alias (`validate.mjs` + tests) |
| 2 | `preferred_language` was collected by the form but ignored by the server and never stored | Server validates it against the `ar|fr|en` whitelist and stores it; the migration adds the column with a check constraint |
| 3 | The server accepted optional `email`/`message`, but the form had no fields for them and the dashboard never showed them | Optional e-mail + message fields added to the public form (with client validation); the dashboard leads table shows e-mail, message, preferred time/language; CSV export includes them and exports the filtered view |
| 4 | The documented migration never created `leads.email/message/preferred_time/preferred_language/consent_at`, so even after applying it those values were dropped forever by the schema-drift retry | Migration §6 adds the columns idempotently; owner must re-run the migration (safe, additive) |
| 5 | Slug lookup used unescaped `ilike`, where `_` in a slug is a single-character wildcard and could match a different institution | `escapeLikePattern()` escapes `\`, `%`, `_` before the query (unit-tested) |
| 6 | The institution logo uploaded in the dashboard was returned by the Edge Function but never rendered on the public page | Public hero renders `logo_url` (https-validated) and shows address/e-mail alongside city/phone |
| 7 | Services page promised course editing (“عدّلها أو احذفها”); only create/delete existed | Dashboard courses gain an edit action (pre-filled form, update scoped by organisation, description fallback, cancel); the `setBusy` label-restore bug it exposed is fixed |
| 8 | `dash.conversion` existed in both languages but no metric was rendered | Overview shows the enrolment conversion rate (enrolled ÷ total, `—` when there are no leads) |
| 9 | Student portal extracted the page filename (`Taalim_Smart_AI_Public`) as a fake slug from pasted links without `?slug=` | `?id=` links are honoured; bare `.html` page URLs are rejected with the invalid-slug message |
| 10 | Read-only members saw the generic “failed to load” message in institution settings | Dedicated `dash.readOnly` AR/FR message |
| 11 | Contact form had no bot protection while the public lead form did | Same honeypot field added to `contact.html` (silently ignored server-side by omission) |
| 12 | No favicon, no Open Graph tags, no `robots.txt`/`sitemap.xml`; the public page had no meta description | `site/assets/favicon.svg` + `icon-512.png` linked from every page, OG tags, `robots.txt` (auth/dashboard pages disallowed) and `sitemap.xml` for the public pages |

Still **BLOCKED** (owner-only, unchanged): applying the migration and deploying the Edge Functions in
the live Supabase project, SMTP/email delivery, live RLS verification with two real accounts, and real
browser/device rendering. The code paths for all of them are covered by the mocked suites above.

## Phase 8 — final hardening (2027-01-01)

| # | Defect found | Repair |
| --- | --- | --- |
| 1 | Dashboard members with a read-only role (e.g. `member`) could still see and use course/lead edit, delete and status controls; only the institution save button was disabled | `canManage()` mirrors the server rule (`owner`/`admin`, as in `taalim_is_org_admin`): mutating buttons are not rendered, forms and handlers refuse read-only submits with the bilingual `dash.readOnly` message; RLS stays authoritative (covered by a dedicated audit test) |
| 2 | Both Edge Functions crashed with a platform HTML 500 if `SUPABASE_URL`/service key env vars were absent | Fail-closed JSON 500 guards (`server_error` / `server_misconfigured`) before any client creation (unit-asserted) |
| 3 | `delete-account` required the legacy `SUPABASE_ANON_KEY` env name; newer projects inject `SUPABASE_PUBLISHABLE_KEY` | Accept either env name |
| 4 | Public course list had no `ORDER BY`, so display order was whatever Postgres returned | Chronological `created_at` ascending order in `public-school` GET |
| 5 | Legacy nested redirect stubs under `site/site/` had no favicon | Favicon linked; `validate.py` confirms the target exists |

Verification this phase: `python3 scripts/validate.py` PASS · `npm test` **92/92** (app 24 · audit 35 ·
android 16 · edge 17) · `npx cap sync android` PASS (packaged web assets contain the current pages;
no JDK/Android SDK exists in this sandbox, so the Gradle build itself remains CI-evidenced) ·
merge of Phase 7 into `main` rebuilt and re-released successfully (Pages deploy, Android build and
Validate all green on `main`; release `android-v1.0.0-15` carries debug APK, unsigned release APK,
AAB and `SHA256SUMS`). The live site and the Supabase host are unreachable from this sandbox
(`SSL_ERROR_SYSCALL`, HTTP 000), so live-database verification remains **BLOCKED** for the owner:
apply the migration (§6 included), deploy both Edge Functions, configure SMTP + redirect URLs, then
run the two-account RLS check in `supabase/tests/rls_isolation.sql`.


## Phase 9 — database-enforced read-only staff permissions (2027-01-02)

A live Supabase policy inspection found that the Phase 8 UI guard was not sufficient:
the previous `ALL` policies on organisation-scoped tables still allowed any member,
including `staff`, to write directly through the Data API.

Applied migration `20270102122444_enforce_org_admin_write_permissions` to the live
project `joixktocuvosaophirnw` and committed the identical migration to GitHub
(`fix/org-admin-write-permissions`, PR #14, merged to `main`).

- Members retain SELECT access to their own organisation's courses, leads, students,
  teachers, lessons, exams and enrollments.
- INSERT, UPDATE and DELETE on those seven tables now require owner/admin membership.
- Organisation updates also require owner/admin membership.
- The admin predicate is in the non-exposed `private` schema; execute permission
  for the obsolete public helper was revoked.
- Verification: migration history includes the new version; a direct `pg_policies`
  query confirms member SELECT and admin-only mutation policies on all seven tables.
- Supabase security checks now report only the intentional authenticated
  `create_organization` SECURITY DEFINER RPC (it checks `auth.uid()` and validates
  the organisation name). Leaked-password protection remains disabled and needs
  enabling in Supabase Auth settings.
- A two-account live test (owner/admin versus staff) is still pending; no test users
  or production records were created or modified for this check.

## Phase 10 — hosting parity, schema contract and signing readiness (2027-01-02)

Re-audit on top of the merged Phase 7–9 state of `main` (suites now **94 tests**:
app 24 · audit 35 · android 17 · edge 18).

| # | Defect found | Repair |
| --- | --- | --- |
| 1 | Hosting drift: `site/_redirects` defines 11 clean-URL redirects, but Netlify (`netlify.toml`) had only 6 and Render (`render.yaml`) only 7 — `/public`, `/confirm-email`, `/reset-password`, `/help`, `/contact` 404'd on those hosts | All three configs now expose the same source→destination map (parity asserted by a unit test that parses all three files) |
| 2 | No machine check that the tables/RPC/functions the code calls match the documented schema — silent drift like the Phase 7 lead-columns bug could recur | `scripts/validate.py` now extracts every `.from('…')`, `.rpc('…')` and `.invoke('…')` target from the client + Edge Functions (7 objects) and fails unless each is documented in `supabase/README.md` or created by a migration |
| 3 | Android signing was fully wired in CI but creating the upload keystore was a manual copy-paste step | `scripts/generate-android-keystore.sh` (owner-run): refuses to overwrite an existing keystore (verified live in this session), creates RSA-4096/10000-day JKS matching the runbook, chmod 600, prints the exact `gh secret set` commands without ever printing passwords |

Notes verified during this phase (no code change needed):

- The live-tracked migration `20270101162722` adds `leads.email/message/preferred_time`;
  `preferred_language`/`consent_at` are covered by §6 of `20261231000001` in the repository
  chain, and the Edge Function's schema-drift retry drops them gracefully if the live column
  is absent. Applied migrations were not edited retroactively.
- The orphan branch `feature-branch` has no merge base with `main` (standalone initial upload)
  and was left untouched; all other branches are either merged history or this branch.
- Evidence limits in this sandbox: artifact/APK/log downloads from `*.blob.core.windows.net` /
  `release-assets.githubusercontent.com` fail with EOF (egress allow-list), and the live site /
  Supabase hosts return HTTP 000, so published-artifact checks rely on GitHub API metadata
  (run conclusions, release asset names/sizes) plus a local `npx cap sync android` — the exact
  command CI runs — whose packaged assets were verified to contain the current pages
  (`og:title` present, dashboard `canManage` present) before the generated folder was removed.

## Final phase — academic data management (2027-01-02)

The live schema contains `students`, `teachers`, `lessons`, `exams` and `enrollments` (member
SELECT / owner-admin write per the Phase 9 RLS migration), but the client had no UI for them.
Their exact columns exist only in the live project — no DDL for them is in this repository — so
the new dashboard tab follows the codebase's schema-tolerance pattern instead of guessing a
fixed DDL client:

- **Generic manager** (`dashboard.js` ENTITIES + `MGR_TABLES`): entity switcher, dynamic form
  (text/email/phone-ish fields, teacher/lesson/student/course selects populated from real rows,
  status choices for enrollments), org-scoped list with human-readable names (enrollments show
  student + course), create/edit/delete for owner/admin roles only.
- **Schema-drift safety**: lists render whatever columns Postgres returns; inserts/updates retry
  without any column the database reports as missing (PostgREST/PG error parsing), so a column
  mismatch degrades to a partial save with the known columns instead of a hard failure.
- **Read-only parity**: members without owner/admin see the lists but no mutating controls, and
  forged submits are refused client-side (RLS remains authoritative server-side).
- **Contract**: `scripts/validate.py` now also captures `MGR_TABLES`, so all 12 referenced
  objects (7 core + 5 academic tables) must stay documented in `supabase/README.md`/migrations.
- FAQ still describes courses/leads; no public page changes. Suites now **96 tests**
  (app 24 · audit 37 · android 17 · edge 18), including list → create → edit → delete across all
  five entities and the read-only refusal, all org-scoped.

Remaining owner-only items are unchanged (see Phase 8/10): live two-account RLS test, leaked-
password protection toggle, Android signing secrets (script ready), and — if the academic
tables' live columns differ from the manager's field keys — the graceful retry above keeps saves
working with the columns that do exist; aligning `ENTITIES` keys to the live columns is a
one-line-per-field change once a schema dump is shared.

## Final release hardening (2027-01-02)

| Area | Evidence gathered this phase | Status |
| --- | --- | --- |
| Android signing | Latest release `android-v1.0.0-22` body states `Release signing: false` — the four signing secrets are absent. Pipeline re-verified: Gradle reads the keystore path/passwords from env only (no hard-coded values), CI decodes base64 to a `chmod 600` file, prints certificates with `apksigner verify --print-certs` when signing is on, enables no shell tracing, and writes secret values only inside the `$GITHUB_ENV` block (GitHub-masked), never to stdout — all now unit-asserted. Owner keystore script verified incl. its refuse-to-overwrite guard | **BLOCKED on owner secrets** — run `scripts/generate-android-keystore.sh` once and set the 4 secrets; the next CI release then signs automatically. Signed output is explicitly **not** claimed until then |
| Supabase RLS (10 tables + logo storage) | Fresh probe: `https://joixktocuvosaophirnw.supabase.co/auth/v1/health` → `SSL_ERROR_SYSCALL` / HTTP 000 from this sandbox (2027-01-02), so no live query was possible here. Static coverage is now regression-tested: the 7 organisation tables are member-SELECT/admin-write in `20270102122444`, core tables have RLS enabled in `20261231`, `contact_messages` is insert-only, logo storage is public-read/owner-write, and every SECURITY DEFINER function in the migrations pins `search_path` (the unit test initially miscounted a comment mentioning SECURITY DEFINER — fixed to count the attribute line). The owner's live `pg_policies` verification from Phase 9 stands; `supabase/tests/rls_isolation.sql` remains the owner-run two-account check | **Live two-account test BLOCKED here** (owner pastes the SQL; no test users were created by the agent) |
| Leaked password protection | Still disabled per Phase 9 owner notes; enabling it is a dashboard toggle (Authentication settings) that does not affect existing accounts, subject to the free-plan limit recorded in commit `316ec5e`. No Supabase credential exists in this sandbox to flip it via API | **Owner action** (one toggle) |
| Academic schema match | Forensic attempt on the orphan `feature-branch` archive `Taalim-Smart-AI-clean.zip`: the file was corrupted by GitHub's web-upload UTF-8 mangling (central directory destroyed, local headers garbled; only a `qa-e2e.mjs` path fragment is readable), so no live DDL could be recovered. `ENTITIES` therefore keeps the standard field keys plus the drift-retry; aligning to a real schema dump remains a one-line-per-field change when one is shared | **BLOCKED on a schema dump** — CRUD verified against realistic mocked rows; no column invention claimed as live fact |

Suites now **98 tests** (app 24 · audit 37 · android 18 · edge 19), including the new
RLS-coverage and signing-contract security tests. `validate.py` (with the 12-object schema
contract) passes. Nothing production-facing was changed beyond tests/docs in this phase, so no
new Pages/Android release was triggered by it.
