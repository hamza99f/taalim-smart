# Taalim Smart

منصة ويب لإدارة المؤسسات التعليمية ومراكز اللغات والتكوين، متصلة بمشروع Supabase حالي.
Plateforme web de gestion des établissements d'enseignement et de formation, connectée à Supabase.

## Architecture

- **Static client (no build step)**: `site/` is published as the web root on GitHub Pages
  (`https://hamza99f.github.io/taalim-smart/`), Netlify (`base = "site"`) and Render (`./site`).
- **Shared design system**: `site/assets/css/app.css` (RTL-first, responsive, bilingual AR/FR).
- **Shared runtime**: `site/assets/js/config.js`, `supabase-loader.js`, `i18n.js`, `core.js`.
- **Page logic**: `site/assets/js/pages/*.js`.
- **Backend**: existing Supabase Auth + Postgres (RLS) + Edge Function `public-school`.
- **Migrations**: `supabase/migrations/` (safe, idempotent; must be applied by the owner).

## Pages

| Route | Purpose |
| --- | --- |
| `index.html` | Home / landing |
| `about.html` | About |
| `services.html` | Services |
| `login.html` | Email/password login |
| `register.html` | Student/institution account registration + confirmation resend |
| `confirm-email.html` | Confirmation-pending page: resend with cooldown, Gmail/Spam guidance |
| `reset-password.html` | Password recovery and update |
| `register-institution.html` | Institution registration (owner-linked) |
| `dashboard.html` | Protected institution dashboard (stats, courses, leads, academic data — students/teachers/lessons/exams/enrollments, settings) |
| `student.html` | Student portal: institution lookup & public registration links |
| `Taalim_Smart_AI_Public.html?slug=...` | Public institution courses & lead form (Edge Function) |
| `profile.html` | Protected profile & password management |
| `contact.html` | Contact form (requires `contact_messages` migration) |
| `help.html` | Searchable FAQ |
| `privacy.html`, `terms.html` | Legal pages (AR/FR) |
| `404.html` | Not-found page |

Legacy `/Taalim_Smart_AI_Connected.html`, root `Taalim_Smart_AI_Connected.html`, root
`Taalim_Smart_AI_Public.html` and `/site/*` paths redirect to the current pages so existing links work.
`Taalim_Smart_AI_Demo_v2.html` is an offline prototype kept for reference only and is not linked from the platform.

## Branding

The only displayed product name is **Taalim Smart**. Legacy technical file names and paths
(`Taalim_Smart_AI_Public.html`, `Taalim_Smart_AI_Connected.html`, `Taalim_Smart_AI_Demo_v2.html`,
repository, Supabase project ref) are intentionally unchanged so existing links and integrations keep
working.

## Email confirmation

See **[docs/EMAIL_DELIVERY.md](docs/EMAIL_DELIVERY.md)** for the confirmation/recovery diagnosis, the
four-state evidence model (request accepted → SMTP attempted → SMTP accepted → delivery confirmed),
Gmail SMTP limits, and free/low-cost alternatives (Resend, Brevo, SendGrid, Mailgun, SES) with the exact
configuration the project owner must apply. Email confirmation is **never** disabled in this codebase.

## Local development & tests

```bash
python3 scripts/validate.py           # JS syntax, local links, secrets, required controls
npm ci                                # installs jsdom for DOM interaction tests
npm test                              # runs tests/app.test.mjs + tests/audit.test.mjs (Node test runner)
python3 -m http.server 8080 --directory site   # local preview at http://localhost:8080
```

## Android app (Capacitor)

The same static client ships as a native Android app — no duplicated code base.

> **Test build:** [latest Android release](https://github.com/hamza99f/taalim-smart/releases/latest) →
> download `taalim-smart-<version>-debug.apk` and install it (Android 7.0+). Evidence and limits:
> [docs/ANDROID_EVIDENCE.md](docs/ANDROID_EVIDENCE.md).

| Item | Value |
| --- | --- |
| Application ID | `com.hamza99f.taalimsmart` |
| App name | Taalim Smart |
| Native project | `android/` (Capacitor 8, Java 21, minSdk 24, targetSdk 36) |
| Web assets | `site/` copied by `npx cap sync android` |
| Native bridge | `site/assets/js/native.js` — back button, deep links, offline banner, external links, status bar, splash |
| Icons & splash | generated for every density by `scripts/android-assets.py` |
| Store assets | `store/play/icon-512.png`, `store/play/feature-graphic-1024x500.png` |
| CI build | `.github/workflows/build-android.yml` → debug APK, release APK, AAB, signature verification, GitHub Release |

```bash
npm run cap:sync          # copy site/ + plugins into android/
npm run android:assets    # regenerate launcher icons and splash screens
npm run test:android      # native bridge + Android project tests
cd android && ./gradlew assembleDebug   # requires JDK 21 + Android SDK
```

Email-confirmation deep link: `com.hamza99f.taalimsmart://auth-callback` (must be allow-listed in
Supabase → Authentication → URL Configuration). Full publishing runbook, signing steps, Data Safety and
content-rating answers: **[docs/play-store/README.md](docs/play-store/README.md)**.

## Testing & audit

- `tests/app.test.mjs` — 24 workflow tests (registration, confirmation, login, dashboard CRUD, public leads, FAQ, legal pages).
- `tests/audit.test.mjs` — 37 functional-audit tests: every page loads error-free, links/nav/footer resolve, language switch localises titles and direction, forms validate, protected pages redirect, dashboard/CRUD/logout, course editing and conversion rate, academic-data CRUD (students/teachers/lessons/exams/enrollments) and read-only enforcement, public course → application path (logo, e-mail/message/preferences payload), student portal (slug and `?id=` links), institution onboarding and draft restore, contact form, accessibility landmarks.
- `tests/android.test.mjs` — 17 tests: Capacitor config, manifest/permissions/deep link, Gradle signing rules, committed-icon coverage, CI workflow, owner keystore-generation script, and the native bridge (back button, deep links, offline banner, external links, splash/status bar) in a real DOM with mocked plugins.
- `tests/edge.test.mjs` — 18 tests: the `public-school` validation/whitelisting protocol (honeypot, course ownership, legacy `preferred_contact_time` alias, language whitelist, LIKE-pattern escaping, schema-drift fallback, fail-closed env guards, course ordering), hosting redirect parity (GitHub Pages/Netlify/Render), and the deployment contract for both Edge Functions.
- `docs/FUNCTIONAL_AUDIT.md` — page-by-page results with PASS / FAIL / BLOCKED / NOT TESTED statuses and the defects repaired.
- `docs/play-store/` — Play listing (AR/FR), Data Safety, content rating, reviewer access, screenshots guide.

Real-browser and live-Supabase checks cannot run in the build sandbox and are marked BLOCKED / NOT TESTED in that report.

## Security

- Only the Supabase **publishable** key is in `site/assets/js/config.js`; no server-side credentials are committed.
- All dashboard queries are scoped by `organization_id` and protected by Supabase RLS.
- `next` redirects are validated against the site origin; user content is escaped before HTML rendering.
- See `supabase/README.md` for the migration and dashboard settings that require owner action.

---

## 👨‍💻 Developer & Project Owner

**Developer:** [@hamza99f](https://github.com/hamza99f)  
**Project:** Taalim Smart  
**Copyright:** © 2027 hamza99f  
**All Rights Reserved.**

Built with passion ❤️
