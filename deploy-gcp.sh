#!/usr/bin/env bash
set -euo pipefail

# One-command deployment for Meridian Stock Analysis to Google Cloud Run + PostgreSQL + Cloud Scheduler
# Run inside Google Cloud Shell: https://shell.cloud.google.com
#
# Usage:
#   export PROJECT_ID="your-gcp-project-id"
#   export DATABASE_URL="postgres://user:pass@host:5432/meridian?sslmode=require"   # Optional: if omitted, creates Cloud SQL Postgres
#   export GOOGLE_CLIENT_ID="your-google-oauth-client-id"
#   export GOOGLE_CLIENT_SECRET="your-google-oauth-client-secret"
#   ./deploy-gcp.sh

PROJECT_ID="${PROJECT_ID:-$(gcloud config get-value project 2>/dev/null || true)}"
if [[ -z "$PROJECT_ID" || "$PROJECT_ID" == "(unset)" ]]; then
  echo "==> No default GCP project selected. Checking your available GCP projects..."
  gcloud projects list --format="table(projectId,name)"
  DEFAULT_PROJ="$(gcloud projects list --format='value(projectId)' --limit=1 2>/dev/null || true)"
  if [[ -n "$DEFAULT_PROJ" ]]; then
    read -r -p "Enter GCP Project ID [press Enter for ${DEFAULT_PROJ}]: " INPUT_PROJ
    PROJECT_ID="${INPUT_PROJ:-$DEFAULT_PROJ}"
  else
    read -r -p "No existing project found. Enter a new Project ID to create (e.g. meridian-stock-app): " PROJECT_ID
    gcloud projects create "$PROJECT_ID" --name="Meridian Stock Analysis"
  fi
fi

REGION="${REGION:-me-west1}"          # Tel Aviv (change to europe-west1 or us-central1 if preferred)
SERVICE_NAME="${SERVICE_NAME:-meridian-stock-analysis}"
DB_INSTANCE="${DB_INSTANCE:-meridian-pg}"
DB_NAME="${DB_NAME:-meridian}"
DB_USER="${DB_USER:-meridian_app}"
AUTH_SECRET="${AUTH_SECRET:-$(openssl rand -hex 24)}"
CRON_SECRET="${CRON_SECRET:-$(openssl rand -hex 20)}"

if [[ -z "$PROJECT_ID" ]]; then
  echo "ERROR: A GCP Project ID is required."
  exit 1
fi

echo "==> Configuring GCP project: $PROJECT_ID (region: $REGION)"
gcloud config set project "$PROJECT_ID"

echo "==> Enabling Cloud Run, Cloud Build, Artifact Registry, Cloud SQL & Cloud Scheduler APIs..."
gcloud services enable \
  run.googleapis.com \
  cloudbuild.googleapis.com \
  artifactregistry.googleapis.com \
  sqladmin.googleapis.com \
  cloudscheduler.googleapis.com

CLOUD_SQL_FLAG=""
if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "==> No DATABASE_URL provided — provisioning Cloud SQL PostgreSQL ($DB_INSTANCE)..."
  DB_PASS="${DB_PASS:-$(openssl rand -hex 16)}"
  if ! gcloud sql instances describe "$DB_INSTANCE" >/dev/null 2>&1; then
    gcloud sql instances create "$DB_INSTANCE" \
      --database-version=POSTGRES_16 \
      --tier=db-f1-micro \
      --region="$REGION" \
      --storage-size=10GB
  fi
  gcloud sql databases create "$DB_NAME" --instance="$DB_INSTANCE" 2>/dev/null || true
  gcloud sql users create "$DB_USER" --instance="$DB_INSTANCE" --password="$DB_PASS" 2>/dev/null || \
    gcloud sql users set-password "$DB_USER" --instance="$DB_INSTANCE" --password="$DB_PASS"

  CONN_NAME="$(gcloud sql instances describe "$DB_INSTANCE" --format='value(connectionName)')"
  DATABASE_URL="postgresql://${DB_USER}:${DB_PASS}@localhost/${DB_NAME}?host=/cloudsql/${CONN_NAME}"
  CLOUD_SQL_FLAG="--add-cloudsql-instances=${CONN_NAME}"
fi

ENV_VARS="DATABASE_URL=${DATABASE_URL},AUTH_SECRET=${AUTH_SECRET},CRON_SECRET=${CRON_SECRET}"
if [[ -n "${GOOGLE_CLIENT_ID:-}" && -n "${GOOGLE_CLIENT_SECRET:-}" ]]; then
  ENV_VARS="${ENV_VARS},GOOGLE_CLIENT_ID=${GOOGLE_CLIENT_ID},GOOGLE_CLIENT_SECRET=${GOOGLE_CLIENT_SECRET}"
fi

echo "==> Building & deploying $SERVICE_NAME to Cloud Run..."
# shellcheck disable=SC2086
gcloud run deploy "$SERVICE_NAME" \
  --source . \
  --region "$REGION" \
  --platform managed \
  --allow-unauthenticated \
  --memory 1Gi \
  --cpu 1 \
  --timeout 60s \
  --set-env-vars "$ENV_VARS" \
  $CLOUD_SQL_FLAG

SERVICE_URL="$(gcloud run services describe "$SERVICE_NAME" --region "$REGION" --format='value(status.url)')"
echo "==> Deployed live at: $SERVICE_URL"

echo "==> Scheduling Nightly 547-Stock Radar Batch Cron (23:30 Israel / 21:30 UTC Mon-Fri)..."
gcloud scheduler jobs delete meridian-nightly-scan --location "$REGION" --quiet 2>/dev/null || true
gcloud scheduler jobs create http meridian-nightly-scan \
  --location "$REGION" \
  --schedule "30 21 * * 1-5" \
  --time-zone "UTC" \
  --uri "${SERVICE_URL}/api/cron/daily-scan" \
  --http-method GET \
  --headers "Authorization=Bearer ${CRON_SECRET}" || true

echo ""
echo "=================================================================="
echo "Meridian deployed on Google Cloud Run!"
echo "URL: $SERVICE_URL"
echo ""
echo "Remember to add this Authorized Redirect URI in Google Cloud OAuth:"
echo "  ${SERVICE_URL}/api/auth/google/callback"
echo "=================================================================="
