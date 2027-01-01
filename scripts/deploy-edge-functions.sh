#!/usr/bin/env bash
# Deploy the two Taalim Smart Supabase Edge Functions.
#
# Requires the Supabase CLI and an owner session — the coding agent cannot run this (no project
# access, and no credentials are ever stored in the repository).
#
#   supabase login          # once, opens a browser and stores a token locally
#   bash scripts/deploy-edge-functions.sh
#
# Environment:
#   SUPABASE_PROJECT_REF   default: joixktocuvosaophirnw
set -euo pipefail

REF="${SUPABASE_PROJECT_REF:-joixktocuvosaophirnw}"

if ! command -v supabase >/dev/null 2>&1; then
  cat <<'MSG'
The Supabase CLI is not installed.

  macOS:  brew install supabase/tap/supabase
  Linux:  https://github.com/supabase/cli/releases (download the binary) or
          npm install -g supabase
  Docker: docker run --rm -v "$PWD":/app -w /app supabase/cli --help

Then run:  supabase login && bash scripts/deploy-edge-functions.sh
MSG
  exit 1
fi

echo "Project: $REF"
echo

echo "1/2  public-school (public endpoint, no JWT required — it authenticates itself)"
supabase functions deploy public-school --project-ref "$REF" --no-verify-jwt

echo
echo "2/2  delete-account (JWT required — deletes only the caller's own account)"
supabase functions deploy delete-account --project-ref "$REF"

echo
echo "Deployed functions:"
supabase functions list --project-ref "$REF" || true

echo
echo "Verify the public endpoint (replace SLUG with a real institution slug):"
echo "  curl -s 'https://$REF.supabase.co/functions/v1/public-school?slug=SLUG' | head -c 400"
