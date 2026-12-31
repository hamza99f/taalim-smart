# Déploiement / النشر

## Current hosting

- **GitHub Pages** (primary): workflow `.github/workflows/deploy-pages.yml` publishes `./site` as the
  site root at `https://hamza99f.github.io/taalim-smart/` on pushes to `main`.
- **Netlify**: `netlify.toml` (`base = "site"`, `publish = "."`) plus `site/_redirects`.
- **Render**: `render.yaml` (static site, `staticPublishPath: ./site`).

No build command is required: all HTML/CSS/JS files are static and served directly.
`404.html` in `site/` handles unknown routes on GitHub Pages.

## Android (Google Play)

`android/` is a committed Capacitor project; `.github/workflows/build-android.yml` builds and publishes
the debug APK, the release APK and the AAB on every push to `main` (and on demand), verifying the
signature with `apksigner`. Signing is configured exclusively through repository secrets —
`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.
Without them the bundle is **unsigned** and must not be uploaded.

Complete instructions (keystore creation, Play Console steps, deep links, Data Safety, content rating):
`docs/play-store/README.md`.

## Validation

`.github/workflows/validate.yml` runs on pushes to `main` and on pull requests:

1. `python3 scripts/validate.py` — checks JS syntax, local links/anchors, required control IDs, and absence of server secrets.
2. `npm ci && npm test` — DOM interaction tests with a mocked Supabase client.

## Required owner configuration (Supabase dashboard)

The database was not directly accessible from the development sandbox. Before production use:

1. Apply `supabase/migrations/20261231000001_extend_institution_and_contact.sql` (see `supabase/README.md`).
2. Add the deployed origin to **Authentication → URL Configuration → Redirect URLs**:
   `https://hamza99f.github.io/taalim-smart/**` (plus Netlify/Render origins if used).
3. Verify the `public-school` Edge Function is deployed with its server-side secrets.
4. Configure **Authentication → Emails → SMTP** and **URL Configuration** exactly as described in
   [docs/EMAIL_DELIVERY.md](docs/EMAIL_DELIVERY.md), then send one controlled test and record the four
   evidence states. Email delivery cannot be verified from this repository.
5. Verify RLS by testing two separate institution accounts.

## Deployment steps for this branch

1. Open a pull request from `arena/1b0fa9f8-taalim-smart` to `main` (do not force-push `main`).
2. After CI passes, merge the PR; the Pages workflow publishes `./site` automatically.
3. Verify `https://hamza99f.github.io/taalim-smart/` and the `/login.html`, `/register.html`,
   `/confirm-email.html`, `/register-institution.html`, `/dashboard.html`, `/student.html` and `404.html` routes.
4. Confirm the browser tab, header, footer and metadata all display **Taalim Smart** (no "AI").
