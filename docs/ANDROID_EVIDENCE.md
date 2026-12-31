# Phase 6 — Android / Google Play evidence report

Date: 31 December 2026 · Branch merged: `arena/1b0fa9f8-taalim-smart` → `main` · PRs: #6, #7, #8
Latest release: https://github.com/hamza99f/taalim-smart/releases/tag/android-v1.0.0-10

Everything in the PASS rows was executed in this project (local sandbox or GitHub Actions).
Rows marked **BLOCKED** were impossible here and say exactly why and who must finish them.

---

## 1. Build & CI

| Step | Command / run | Result | Evidence |
| --- | --- | --- | --- |
| Website static validation | `python3 scripts/validate.py` | **PASS** | “Static smoke checks passed (24 HTML, 16 JS files)” |
| Full automated suite | `npm test` | **PASS** | 67 tests / 67 pass / 0 fail (24 app + 27 audit + 16 android) |
| Capacitor sync | `npx cap sync android` | **PASS** | 5 plugins registered (app, browser, network, splash-screen, status-bar) |
| Android debug build (CI) | Actions run [`53039875561`](https://github.com/hamza99f/taalim-smart/actions/runs/53039875561) (build 10) | **PASS** | `assembleDebug` produced a signed debug APK; `apksigner verify` passed |
| Android release build (CI) | same run | **PASS** | `assembleRelease` + `bundleRelease`; AAB 3,675,527 bytes |
| Artifact/release publication | same run | **PASS** | Release `android-v1.0.0-10` with APK, release APK, AAB and `SHA256SUMS` |
| Pages deployment after merge | Actions `Deploy Taalim Smart to GitHub Pages` | **PASS** | Deploy workflow green after each merge |
| Local Gradle build | `./gradlew assembleDebug` | **BLOCKED** | No JDK/Android SDK in the agent sandbox; the same build runs in CI |
| Install on device/emulator | `adb install …` | **BLOCKED** | No device, no emulator, no KVM in the sandbox |

### Packaged app facts (from CI, `aapt2 dump badging`, build 10)

```
package: name='com.hamza99f.taalimsmart.debug' versionCode='10' versionName='1.0.0-debug'
         compileSdkVersion='36'
targetSdkVersion:'36'
uses-permission: android.permission.INTERNET
uses-permission: android.permission.ACCESS_NETWORK_STATE
application-label:'Taalim Smart'   (also -ar / -fr)
Web assets bundled in the APK: 42 files under assets/public/
```

This proves the APK contains the real website, the right application id, the Arabic-capable label,
target SDK 36 and **only** the two permissions the app needs.

---

## 2. Feature / page matrix (Android packaging perspective)

| Page / feature | Test | Result | Problem found | Repair |
| --- | --- | --- | --- | --- |
| App shell loads site | jsdom load of all 17 published pages with the native bridge injected | **PASS** | `native.js` was missing everywhere | Injected after `core.js` in 17 pages |
| Hardware back button | `tests/android.test.mjs` — drawer → history → `minimizeApp` | **PASS** | No back handling existed; Android would exit the app mid-navigation | Implemented priority chain in `native.js` |
| Deep link e-mail confirmation | simulated `appUrlOpen` with `#access_token…&type=signup` | **PASS** | No deep link existed; confirmation dead-ended in the browser | `setSession` → `login.html?confirmed=1`; manifest intent filter for `com.hamza99f.taalimsmart://auth-callback` |
| Deep link password recovery | simulated `#…type=recovery` and `?code=` (PKCE) | **PASS** | Reset page always showed the “link expired” state | `exchangeCodeForSession` + `?recovery=1` handling in `auth-reset.js` |
| Deep link error | `error_description` in the callback URL | **PASS** | Errors were silent | Localised toast, session untouched |
| External links | click on an `https://` anchor inside the app | **PASS** | Links would replace the WebView and trap the user | `Browser.open` via module-registered listener |
| Offline state | Network `offline`/`online` events | **PASS** | Blank screen with no explanation | Bilingual `native.offline` banner, `.native-offline` styles |
| Splash & status bar | plugin init assertions | **PASS** | White flash on cold start | Navy splash (`drawable*/splash.png`) + `setStyle({style:'DARK'})` |
| App name / icon | dimension assertions on every mipmap, label from `strings.xml` | **PASS** | Capacitor default icon and “Taalim Smart AI” label | Branded icons (48→192 px + adaptive foreground) and label “Taalim Smart” |
| Multiple screen sizes | responsive layout rules + splash for all densities | **PASS** (static) / **BLOCKED** (physical) | — | Layouts use fluid grids; real-device check still required |
| Account deletion (Play policy) | profile button + mocked Edge Function (3 paths), privacy sections 1–10 AR/FR | **PASS** | No deletion path existed | Button + `delete-account` function; honest fallback to the contact page; privacy policy extended |
| Signup / login / RLS / real e-mail delivery | — | **BLOCKED** | The Supabase host is unreachable from the sandbox (`SSL_ERROR_SYSCALL`) and GitHub Pages is unreachable (`HTTP 000`) | Owner must run the live signup→confirm→login test and the RLS isolation test |
| Play Console upload | — | **BLOCKED** | No Play Console account, no keystore | Runbook in `docs/play-store/README.md` |

---

## 3. Google Play deliverables

| Deliverable | Status | Where |
| --- | --- | --- |
| Test APK (installable) | **PASS** | Release asset [`taalim-smart-1.0.0-debug.apk`](https://github.com/hamza99f/taalim-smart/releases/download/android-v1.0.0-10/taalim-smart-1.0.0-debug.apk) (4,901,050 bytes, sha256 `4fde18ef…343cd8`) |
| Release APK | **PASS** | `taalim-smart-1.0.0-release-unsigned.apk` (3,867,862 bytes, unsigned until secrets exist) |
| AAB | **PASS (unsigned)** | `taalim-smart-1.0.0.aab` (3,675,527 bytes, sha256 `aee9b5c7…8e049`) |
| Signed AAB | **BLOCKED** | Requires the four signing secrets; workflow signs automatically when present |
| App icon 512 / feature graphic 1024×500 | **PASS** | `store/play/icon-512.png`, `store/play/feature-graphic-1024x500.png` |
| Privacy policy URL | **PASS** | https://hamza99f.github.io/taalim-smart/privacy.html (10 sections, AR + FR) |
| Store description AR + FR | **PASS** | `docs/play-store/listing-ar.md`, `listing-fr.md` |
| Data safety answers | **PASS** | `docs/play-store/data-safety.md` |
| Content rating answers | **PASS** | `docs/play-store/content-rating.md` |
| Test-account instructions | **PASS (procedure)** | `docs/play-store/reviewer-access.md` — account must be created by the owner; no password in the repo |
| Screenshots | **NOT PRODUCED** | `docs/play-store/screenshots-guide.md` — needs a real device |
| Publishing steps | **PASS** | `docs/play-store/README.md` |
| No secrets in the client or CI | **PASS** | `tests/android.test.mjs` scans the tree for keystores/service-role keys; `.gitignore` blocks `*.jks`, `*.keystore`, `keystore.properties` |

---

## 4. Defects discovered and repaired during this phase

1. **`native.js` was missing from every page** → the Android shell had no back button, no deep links,
   no offline feedback. Fixed by injecting the script into 17 pages (the 18th, a redirect stub, has no
   `core.js`).
2. **Capacitor 9 requires Node ≥ 24** in the sandbox → pinned the 8.7.2 line so CI and local runs match.
3. **`android-actions/setup-android@v3` failed on the runner** → replaced with explicit SDK detection,
   licence acceptance and conditional installation of platform 36 / build-tools 36.
4. **The release APK never reached the artifacts** (first release had only the debug APK and AAB)
   → Gradle names the unsigned output `app-release-unsigned.apk`; the workflow now globs the output,
   names the file honestly and fails loudly when it is missing.
5. **Password-recovery deep links landed on “link expired”** → the reset page now reads `?recovery=1`
   and accepts PKCE `?code=` exchanges.
6. **No account-deletion path** (a Play policy requirement) → profile action + Edge Function +
   documented fallback + privacy sections.

---

## 5. Honest status of the remaining owner actions

| # | Action | Why it is not done here |
| --- | --- | --- |
| 1 | Add the four signing secrets | Requires the private keystore you must create and keep |
| 2 | Deploy `delete-account` Edge Function | Requires the Supabase service-role context (owner login) |
| 3 | Allow-list `com.hamza99f.taalimsmart://auth-callback` + Pages URLs in Supabase Auth | Owner dashboard change |
| 4 | Run the live signup → confirm → login → RLS tests | Network to Supabase is blocked in the sandbox |
| 5 | Install the APK on a phone, capture screenshots | No device/emulator available |
| 6 | Create the Play Console account and upload the AAB | No account yet; steps documented |

Nothing above was claimed as done. Every PASS row is backed by a command output, a test name or a CI
run recorded in this repository.
