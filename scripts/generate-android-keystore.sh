#!/usr/bin/env bash
# Taalim Smart — one-time Android upload-keystore generation (OWNER-run).
#
# The keystore is the identity of the app: lose it and existing installs cannot be updated
# (unless Play App Signing + Google's key-reset flow is used). This script:
#   * refuses to overwrite an existing keystore,
#   * generates an RSA 4096 / 10000-day JKS exactly as documented in docs/play-store/README.md §3,
#   * prints the exact commands to store the four GitHub Actions secrets (it never uploads
#     anything itself and never prints your passwords).
#
# Requirements: a JDK (`keytool` on PATH). Run it ONCE, then back the .jks up offline.
#
# Usage:
#   bash scripts/generate-android-keystore.sh [output-path]
#   ANDROID_KEYSTORE_PASSWORD=... ANDROID_KEY_PASSWORD=... bash scripts/generate-android-keystore.sh
#
# The output path defaults to android/taalim-upload.jks, which is covered by .gitignore
# (*.jks) and must never be committed.
set -euo pipefail

OUT="${1:-android/taalim-upload.jks}"
ALIAS="${ANDROID_KEY_ALIAS:-taalim-upload}"

if [ -e "$OUT" ]; then
  echo "Refusing to overwrite existing keystore: $OUT" >&2
  echo "Move it aside or pick another path — overwriting would orphan every installed app." >&2
  exit 1
fi

if ! command -v keytool >/dev/null 2>&1; then
  cat <<'MSG' >&2
keytool not found. Install a JDK 21 first, e.g.:
  macOS:  brew install --cask zulu@21        (or temurin@21)
  Linux:  sudo apt install openjdk-21-jdk   (or download from adoptium.net)
Then re-run this script.
MSG
  exit 1
fi

mkdir -p "$(dirname "$OUT")"

KEYTOOL_ARGS=(-genkeypair -v -keystore "$OUT" -alias "$ALIAS" -keyalg RSA -keysize 4096 -validity 10000 -storetype JKS)
if [ -n "${ANDROID_KEYSTORE_PASSWORD:-}" ]; then
  KEYTOOL_ARGS+=(-storepass "$ANDROID_KEYSTORE_PASSWORD")
  if [ -n "${ANDROID_KEY_PASSWORD:-}" ] && [ "$ANDROID_KEY_PASSWORD" != "$ANDROID_KEYSTORE_PASSWORD" ]; then
    KEYTOOL_ARGS+=(-keypass "$ANDROID_KEY_PASSWORD")
  fi
fi

echo "Generating upload keystore: $OUT (alias: $ALIAS)"
# Without env passwords keytool prompts interactively (recommended).
keytool "${KEYTOOL_ARGS[@]}"

chmod 600 "$OUT"
echo
echo "Keystore created. Certificate fingerprint:"
keytool -list -v -keystore "$OUT" -alias "$ALIAS" ${ANDROID_KEYSTORE_PASSWORD:+-storepass "$ANDROID_KEYSTORE_PASSWORD"} 2>/dev/null | grep -i "SHA256:" || true

cat <<MSG

Next steps (run them yourself; passwords are entered at the prompts, never printed):
  base64 -w0 "$OUT" | gh secret set ANDROID_KEYSTORE_BASE64 --repo hamza99f/taalim-smart
  gh secret set ANDROID_KEYSTORE_PASSWORD --repo hamza99f/taalim-smart
  gh secret set ANDROID_KEY_ALIAS --repo hamza99f/taalim-smart --body "$ALIAS"
  gh secret set ANDROID_KEY_PASSWORD --repo hamza99f/taalim-smart

Then push to main (or re-run the Android workflow): the release APK and AAB will be signed and
`apksigner verify --print-certs` output will appear in the workflow log.

CRITICAL: back up "$OUT" and both passwords in a password manager / offline storage NOW.
Never commit the .jks (it is gitignored) and never share the passwords.
MSG
