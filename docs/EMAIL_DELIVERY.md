# Email confirmation & transactional email — diagnosis and owner actions

> **Honest status:** the coding agent has **no access** to the Supabase dashboard, the project's Auth
> logs, or the Google account behind the Gmail SMTP credentials, and the live project
> (`https://joixktocuvosaophirnw.supabase.co`) is not reachable from the build sandbox.
> Therefore **email delivery itself is NOT TESTED / BLOCKED** here. What *was* implemented and tested
> is the application side: signup, confirmation-pending UX, resend with cooldown, duplicate-account
> handling, confirmation and recovery links built on the deployed GitHub Pages URL, and honest
> four-state reporting (request accepted → SMTP attempted → SMTP accepted → delivery confirmed).

## 1. How to read the evidence (four distinct states)

| State | Where to see it | What it proves |
| --- | --- | --- |
| **1. Request accepted** | `signUp()` / `resend()` returns no error in the browser | Supabase accepted the HTTP call. Nothing about email. |
| **2. SMTP send attempted** | Supabase Dashboard → **Logs → Auth** (or `Auth Logs`) around the request time | Auth tried to hand the message to `smtp.gmail.com`. |
| **3. SMTP accepted** | Same log line has **no** `error` field (no `535`, `421`, `550`, timeout) | Gmail accepted the message for delivery. |
| **4. Delivery confirmed** | The message actually appears in the recipient's Gmail (Inbox **or** Spam/Promotions/All Mail) | Only this counts as "email delivered". |

An HTTP 200 from `signUp` **never** proves delivery. The app UI was reworded so it never claims delivery:
it says the request was sent and to check Inbox/Spam.

## 2. Most likely root causes (ranked) — verify in Logs → Auth

1. **Gmail rejected the credentials (535 `Username and Password not accepted`).**
   Google only accepts an **App Password** (16 characters, entered without spaces) and only when
   2-Step Verification is enabled on that Google account. App Passwords are invalidated when the
   account password changes, 2FA is reset, or the password is revoked from
   <https://myaccount.google.com/apppasswords>.
2. **Port / TLS blocked or wrong mode.** Supabase custom SMTP: host `smtp.gmail.com`,
   port **465 with SSL** or **587 with STARTTLS**. Some hosts block outbound 587; if the log shows
   `connection timed out`, switch to 465/SSL.
3. **Gmail sending limits / abuse throttling.** A free `@gmail.com` account is limited to roughly
   **500 recipients per day** (paid Google Workspace: ~2,000). Exceeding it produces
   `421 4.7.0` / `550 5.4.5 Daily user sending limit exceeded`. Gmail is not a transactional-email
   provider and may also silently drop or spam-filter messages.
4. **Recipient-side filtering.** `gmail.com` recipients often file automated messages under
   **Spam / Promotions / All Mail**; the sender domain has no SPF/DKIM alignment because the message
   is sent through Gmail's servers with a `@gmail.com` From address.
5. **Wrong redirect / Site URL (breaks the *link*, not the *send*).**
   **Authentication → URL Configuration**: Site URL must be
   `https://hamza99f.github.io/taalim-smart/` and Redirect URLs must include
   `https://hamza99f.github.io/taalim-smart/**`. If they point at `localhost`, the email arrives but
   the link is dead.
6. **Supabase built-in email service limits.** If custom SMTP is not actually saved/enabled, Supabase's
   built-in SMTP is heavily throttled (a few messages per hour) and only usable for testing.

`To` field hygiene matters too: typos, plus-addressing, and institutional spam gateways all look like
"no email".

## 3. What the repository now does (application-side repairs)

- **`site/register.html` + `pages/auth-register.js`**: account type (student / institution), validation,
  `signUp()` with `emailRedirectTo = <site>/login.html?confirmed=1`, real duplicate-account handling
  (Supabase returns an obfuscated user with zero identities), friendly messages for rate limits, and
  redirect to the new confirmation page when a session is not created.
- **`site/confirm-email.html` + `pages/confirm-email.js`** (new): confirmation-pending page showing the
  address, a **resend** button with a 60-second cooldown persisted in `localStorage`, Gmail
  Inbox/Spam/Promotions guidance, and a clear explanation that SMTP delivery is a platform-owner setting.
- **`site/login.html` + `pages/auth-login.js`**: shows a success banner for `?confirmed=1`, a dedicated
  "email not confirmed" message with a link to the confirmation page, rate-limit handling, and prefills
  the last pending address.
- **`pages/auth-reset.js`**: password recovery uses `resetPasswordForEmail({ redirectTo: <site>/reset-password.html })`,
  handles `PASSWORD_RECOVERY`, expired/invalid link errors, then signs out and returns to
  `login.html?reset=1`.
- **`core.js`**: `auth.flowType` is now **`implicit`** so a confirmation/recovery link works even when the
  email is opened on a **different device or mail client** (PKCE requires the verifier stored in the
  browser that started the flow, which is the usual cause of "invalid link" on phones). Fragments are
  cleaned with `history.replaceState` after the session is established.
- **`pages/register-institution.js`**: institution signup stores `account_type: 'institution'`,
  handles already-registered addresses, routes to the confirmation page, and never creates a second
  organization for an account that already has one.

## 4. Owner actions required (cannot be done from this repository)

1. Open **Supabase → Authentication → Logs** and trigger one signup. Read the exact SMTP error line.
2. **Authentication → Emails → SMTP Settings**: host `smtp.gmail.com`, port `465` (SSL) or `587`
   (STARTTLS), username = full Gmail address, password = 16-character **App Password** (no spaces),
   sender email = same Gmail address, sender name = **Taalim Smart**. Save and use **Send test email**.
3. **Authentication → URL Configuration**: Site URL `https://hamza99f.github.io/taalim-smart/`;
   Redirect URLs `https://hamza99f.github.io/taalim-smart/**` (add Netlify/Render preview origins if used).
   Without this, confirmation links land on the wrong origin.
4. **Authentication → Providers → Email**: keep *Confirm email* **enabled** (never disable it as a
   workaround). Optionally raise the "email OTP / confirmation" rate limits.
5. **Authentication → Email Templates**: set the sender identity to Taalim Smart in the confirmation and
   recovery templates; keep `{{ .ConfirmationURL }}` / `{{ .RecoveryURL }}` intact.
6. Send one controlled test to a Gmail address you own and confirm arrival in Inbox **and** Spam; record
   the four states above. Only then can email be marked **PASS**.

## 5. If Gmail SMTP is not reliable — recommended alternatives

Gmail SMTP is acceptable for a handful of manual tests but is **not** a dependable transactional
provider (daily recipient limits, aggressive abuse throttling, no DKIM for your own domain, no delivery
webhooks, no bounce handling). Recommended free/low-cost options, all directly supported by Supabase
custom SMTP (host / port / username / password from the provider):

| Provider | Free tier (at time of writing) | SMTP | Notes |
| --- | --- | --- | --- |
| **Resend** | 3,000 emails/month, 100/day | `smtp.resend.com`, port `465`/`587`, username `resend`, password = API key | Best developer experience; verify your domain for DKIM/SPF |
| **Brevo (ex-Sendinblue)** | 300 emails/day | `smtp-relay.brevo.com`, port `587`, username = account login, password = SMTP key | Good Gmail deliverability, simple UI |
| **SendGrid** | 100 emails/day | `smtp.sendgrid.net`, port `587`, username `apikey`, password = API key | Mature, heavier setup |
| **Mailgun** | 100 emails/day (trial) | `smtp.mailgun.org`, port `587` | Requires domain verification |
| **Amazon SES** | 3,000 message charges/month (first 12 months) | `email-smtp.<region>.amazonaws.com`, port `587` | Cheap at scale, sandbox mode until verified |

Migration steps: create the provider account → verify the sending domain (SPF + DKIM DNS records) →
copy SMTP host/port/user/password into **Supabase → Authentication → Emails → SMTP Settings** → set the
sender name to **Taalim Smart** and the sender address to a mailbox on the verified domain → send a test
→ repeat the four-state verification. Changing provider requires **no code change** in this repository.

## 6. What is verified vs. not verified

- **Verified (automated, mocked Supabase):** signup validation and `signUp` payload, duplicate-account
  handling, confirmation-pending redirect, resend cooldown flow, login error branches, password reset
  request and update, confirmation page rendering. See `tests/app.test.mjs`.
- **Not verified:** actual SMTP connection, Gmail acceptance, inbox delivery, Auth-log content, live
  redirect URL configuration. These require the project owner and are reported as **BLOCKED** in the
  delivery report.
