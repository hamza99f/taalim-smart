# Google Play — Data safety answers (mapped to the actual code)

Declare exactly what the app does. Nothing below is aspirational: each item points to the code that
collects it.

| Question | Answer | Evidence |
| --- | --- | --- |
| Does your app collect or share user data? | **Yes — collects, does not share** | Supabase Auth + Postgres used only by the app operator |
| Data types collected | **Email address**, **Name**, **Phone number**, **User IDs**, **Other info** (institution details, course/level preferences, message content) | `site/assets/js/pages/auth-register.js`, `register-institution.js`, `public-school.js`, `contact.js` |
| Is the data shared with third parties? | **No** (processors only: Supabase hosting, e-mail delivery provider) | `docs/EMAIL_DELIVERY.md`, privacy policy §6 |
| Is data collected for advertising/marketing? | **No** | no ad SDK, no analytics in `site/` |
| Is data encrypted in transit? | **Yes** (HTTPS only; cleartext blocked in the Android manifest) | `android/app/src/main/res/xml/network_security_config.xml`, `android:usesCleartextTraffic="false"` |
| Can users request that data be deleted? | **Yes** | `site/profile.html` → « طلب حذف حسابي », `supabase/functions/delete-account`, privacy policy §8 |
| Account creation | **Yes**, email + password (password hashed by Supabase) | `auth-register.js`, `register-institution.js` |
| Location, contacts, camera, microphone, photos | **Not collected** | No such permissions in `AndroidManifest.xml` |
| Files and documents | **Optional logo upload** by the institution admin only (public-read bucket) | `register-institution.js`, `dashboard.js` |
| Health, financial info, messages (SMS), browsing history | **Not collected** | — |
| Data used for app functionality vs. analytics | **100% app functionality** | — |
| Prominent disclosure required? | **No** (no sensitive data, no background collection) | — |

## Security practices section

- Data encrypted in transit — **Yes**.
- Users can request deletion — **Yes** (in-app button + contact page; 30-day processing).
- Committed to the Play Families policy — **No** (target audience 18+ / professionals).
- Independent security review — **No**.

> If you deploy the `delete-account` Edge Function, mark deletion as **in-app**. If you do not, mark it
> as **web request** and point to the privacy policy / contact page.
