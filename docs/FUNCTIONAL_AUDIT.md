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
python3 scripts/validate.py        # 24 HTML / 15 JS files, links, anchors, secrets
npm test                           # 48 tests: app.test.mjs + audit.test.mjs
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
