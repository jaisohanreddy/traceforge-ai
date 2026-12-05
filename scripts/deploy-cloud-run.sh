#!/usr/bin/env bash
# Build the container with Cloud Build, deploy it to Cloud Run, then verify
# the live service.
#
# Required:  GCP_PROJECT_ID  Google Cloud project to deploy into
# Optional:  GCP_REGION      Cloud Run region        (default: us-central1)
#            SERVICE_NAME    Cloud Run service name  (default: traceforge-ai)
#
# Prerequisites: the Google Cloud CLI, `gcloud auth login`, and a project
# with billing enabled. No credentials are stored in this repository and the
# service needs no runtime secrets.
set -euo pipefail

: "${GCP_PROJECT_ID:?Set GCP_PROJECT_ID to your Google Cloud project ID}"
REGION="${GCP_REGION:-us-central1}"
SERVICE="${SERVICE_NAME:-traceforge-ai}"

cd "$(dirname "$0")/.."

fail() { echo "error: $*" >&2; exit 1; }

# --- Preflight -------------------------------------------------------------
command -v gcloud >/dev/null || fail "Google Cloud CLI not found. Install it: https://cloud.google.com/sdk/docs/install"
ACCOUNT="$(gcloud auth list --filter=status:ACTIVE --format='value(account)' 2>/dev/null || true)"
[ -n "$ACCOUNT" ] || fail "No active gcloud account. Run: gcloud auth login"
gcloud projects describe "$GCP_PROJECT_ID" --format='value(projectId)' >/dev/null 2>&1 \
  || fail "Project '$GCP_PROJECT_ID' not found or not accessible to $ACCOUNT."
echo "Deploying '$SERVICE' to project '$GCP_PROJECT_ID' ($REGION) as $ACCOUNT"

# APIs used by source deployments (idempotent; fails clearly if billing is off).
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com \
  --project "$GCP_PROJECT_ID"

# --- Deploy ----------------------------------------------------------------
gcloud run deploy "$SERVICE" \
  --project "$GCP_PROJECT_ID" \
  --region "$REGION" \
  --source . \
  --port 8080 \
  --memory 512Mi \
  --cpu 1 \
  --min-instances 0 \
  --max-instances 3 \
  --concurrency 80 \
  --allow-unauthenticated \
  --quiet

# --- Verify ----------------------------------------------------------------
URL="$(gcloud run services describe "$SERVICE" --project "$GCP_PROJECT_ID" --region "$REGION" --format='value(status.url)')"
[ -n "$URL" ] || fail "Deployment finished but no service URL was returned."
echo "Service URL: $URL"

status=0
for path in / /demo/payment-errors.log /demo/auth-signing-keys.md; do
  code="$(curl -s -o /dev/null -w '%{http_code}' "$URL$path")"
  printf '  %-26s %s\n' "$path" "$code"
  [ "$code" = "200" ] || status=1
done
if curl -sI "$URL/" | grep -qi "^content-security-policy:.*connect-src 'self'"; then
  echo "  CSP header                 present"
else
  echo "  CSP header                 MISSING"; status=1
fi
[ "$status" -eq 0 ] || fail "Smoke checks failed against $URL"
echo "Deployment verified: $URL"
