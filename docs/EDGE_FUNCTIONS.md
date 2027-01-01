# Supabase Edge Functions (Taalim Smart)

Two functions live in this repository. Both are **owner-deployed**: the coding agent has no access to
the live Supabase project, and no key or token is ever stored in the repository.

| Function | Purpose | Auth mode | Deploy command |
| --- | --- | --- | --- |
| `public-school` | Serves the public institution page (read one institution + its courses) and stores public lead submissions. | `--no-verify-jwt` (pupils have no session; the function authenticates itself with the service role and validates everything) | `supabase functions deploy public-school --project-ref joixktocuvosaophirnw --no-verify-jwt` |
| `delete-account` | Google Play account deletion: removes the caller's own account and membership. | JWT required | `supabase functions deploy delete-account --project-ref joixktocuvosaophirnw` |

Quick path:

```bash
supabase login
bash scripts/deploy-edge-functions.sh
curl -s 'https://joixktocuvosaophirnw.supabase.co/functions/v1/public-school?slug=YOUR-SLUG' | head -c 400
```

## `public-school`

* `GET ?slug=<slug>` or `GET ?id=<uuid>` → `{ organization: {…public fields…}, courses: [{id, name, price, currency, description}] }`
* `POST` with `{ slug, full_name, phone, email?, course_id?, current_level?, message?, preferred_time?, preferred_language? (ar|fr|en), consent: true }`
  → `201 { ok: true, message: "lead_saved" }`. The legacy field name `preferred_contact_time` is still
  accepted as an alias of `preferred_time` so already-shared pages never lose a value; non-whitelisted
  languages are dropped rather than stored raw.
* Errors: `400` validation (`invalid_name`, `invalid_phone`, `invalid_email`, `consent_required`,
  `missing_slug`, `invalid_slug`), `404 not_found`, `429 rate_limited`, `500 save_failed`/`server_error`.
* Protections: honeypot field `website`, 8 submissions per IP / 10 minutes, duplicate phone for the same
  institution within 60 s ignored, course id must belong to that institution, and only whitelisted
  institution fields are returned (`supabase/functions/public-school/validate.mjs`).
* Schema tolerance: if the optional migration is not applied, the insert is retried with the base
  columns only (no error shown to the pupil).

The pure validation/whitelisting helpers are unit-tested by Node in `tests/edge.test.mjs`, so the
protocol is verified even where Deno cannot run.

## Before deploying

1. Run the optional migration `supabase/migrations/20261231000001_extend_institution_and_contact.sql`
   (idempotent, non-destructive) if you want logo/description/address, the contact form, and the
   public-lead columns (`email`, `message`, `preferred_time`, `preferred_language`, `consent_at`) to
   persist. Re-running it is safe; already-present columns are left untouched.
2. `public-school` requires an institution with a `slug` (the dashboard hides the share link when the
   slug is empty, and the public page explains the problem instead of failing silently).
3. `delete-account` refuses to delete an account that still administers an institution (HTTP 409).

## What the browser does when a function is missing

`site/assets/js/pages/public-school.js` maps a 404 to a bilingual message
(“الخدمة غير مفعّلة بعد… / Le formulaire public n’est pas encore activé…”) plus a link to the contact
page, instead of showing a raw error. `student.html` shows the same warning when saving an institution.
