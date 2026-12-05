#!/usr/bin/env bash
# Build the container with Cloud Build and deploy it to Cloud Run.
#
# Required:  GCP_PROJECT_ID  Google Cloud project to deploy into
# Optional:  GCP_REGION      Cloud Run region        (default: us-central1)
#            SERVICE_NAME    Cloud Run service name  (default: traceforge-ai)
#
# Authenticate first with `gcloud auth login`. No credentials are stored in
# this repository, and the service needs no runtime secrets.
set -euo pipefail

: "${GCP_PROJECT_ID:?Set GCP_PROJECT_ID to your Google Cloud project ID}"
REGION="${GCP_REGION:-us-central1}"
SERVICE="${SERVICE_NAME:-traceforge-ai}"

cd "$(dirname "$0")/.."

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
  --allow-unauthenticated
