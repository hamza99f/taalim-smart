# Taalim Smart Android app

This repository keeps the existing website in `site/`. Capacitor packages those same
pages and assets into an Android application; the Supabase project remains the backend.

## App identity

- Display name: Taalim Smart
- Android application ID: `com.hamza99f.taalimsmart`
- Web assets: `site/`
- Backend: existing Supabase project

The application ID is intended to be permanent. Do not change it after publishing.

## Build in GitHub Actions

1. Open the repository's **Actions** tab.
2. Select **Build Taalim Smart Android**.
3. Choose **Run workflow**.
4. When the run succeeds, open the run and download the artifact named
   `taalim-smart-android-<run number>`.
5. The artifact contains a debug APK for device installation and a release AAB.

The AAB produced by the initial workflow is an **unsigned release bundle**. It is a
build/test artifact, not yet ready for Play Console upload. A release signing key must
be created and protected before producing the signed upload bundle.

## Before public release

- Test installation, navigation, registration, login, email confirmation, password
  recovery, institution onboarding, dashboard operations and logout on real Android devices.
- Verify Supabase Auth redirect URLs and email-confirmation behavior in the installed app.
  The current website uses its web URL for confirmation redirects; a native deep-link
  handoff must be implemented and tested before claiming the mobile auth flow is complete.
- Confirm database migrations, RLS policies, storage bucket and Edge Function in the live
  Supabase project.
- Create a private Android upload keystore, keep a secure backup, and configure signing
  in the release build. Never commit the keystore or passwords to Git.
- Prepare the Play Store listing, screenshots, privacy policy, Data safety form, content
  rating and app access instructions.

## Local Android build

Requires Node.js, Java 21, Android Studio and Android SDK.

```bash
npm ci
npm install --no-save --package-lock=false @capacitor/cli @capacitor/core @capacitor/android
npx cap add android
npx cap sync android
npx cap open android
```

In Android Studio, test on a physical device before generating the signed release bundle.
