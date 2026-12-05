# TRACEFORGE AI

> **From noisy logs to actionable intelligence.**

TRACEFORGE AI turns raw system logs and operational Markdown runbooks into
structured, cited incident reports. You upload logs and runbooks. The engine
finds anomalies, groups them by time across services, matches them to runbook
sections, and writes a report in which every claim cites the log line it came
from.

**How it works today:** analysis is **deterministic and rule-based**. No
large language model is involved. The same inputs always produce the same
report. Uploaded files are processed in the browser in a Web Worker, and the
Content Security Policy (`connect-src 'self'`) stops the page from sending
them to any other origin.

---

## Features

- **Log intake**: `.log`, `.txt`, `.json`, `.jsonl`, `.ndjson`
  - Formats: Google Cloud Logging exports (a JSON array or JSON lines), generic JSON lines, RFC 3164 and RFC 5424 syslog, Common/Combined web access logs, and timestamped plain text.
  - Validation: UTF-8 checks, ANSI stripping, de-duplication, per-file limits, file-count limits and total-size limits.
- **Anomaly detection**: critical and error severities, timeouts (excluding configuration lines such as `timeout=30s`), and message templates that repeat at least 3 times.
  - Templates hide volatile values such as IDs, UUIDs, IP addresses, emails and numbers.
- **Time-window correlation**
  - Per-service clustering: anomalies in one service that are less than 5 minutes apart join the same cluster.
  - Cross-service merging: clusters that overlap in time become a single incident.
  - Nearby warnings are attached as context.
  - Lines without a timestamp are never placed on the timeline by guesswork.
- **Runbook matching**
  - Scoring: IDF-weighted term overlap against heading-aware runbook sections.
  - Action plans: the matched steps are split into investigation, remediation and rollback, each with its source line and any command from the fenced block that follows.
- **Incident report**
  - Severity, with the reasons it was assigned.
  - Evidence strength, with the rubric used.
  - A hypothesis.
  - A cross-service timeline.
  - The patterns found.
  - Cited evidence, which you can open to see the original source lines.
  - Stated limitations.
- **JSON export**
  - Validated by Zod against a versioned schema (`schemaVersion: "2.0.0"`).
  - Includes a SHA-256 hash of every input file, so the analysis can be reproduced.
- **Accessibility**
  - Targets WCAG 2.2 AA: keyboard navigation, a skip link, live regions, and severity shown in text as well as colour.
  - Automated axe checks run in the tests.

## Quick start

Requires Node.js 20.9 or later (CI uses Node 22).

```bash
npm install
npm run dev          # http://localhost:3000
```

Click **Load demo scenario**. It loads six bundled files from
[public/demo/](public/demo/) and analyses them: three logs (one of them a
Cloud Logging export) and three runbooks. The result is two incidents. One is
critical (auth signing keys); the other is high severity (connection-pool
timeouts across 5 services).

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Production build (standalone output) |
| `npm run start` | Serve the production build |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` (strict, `noUncheckedIndexedAccess`) |
| `npm test` | Vitest: engine unit tests, regression tests, and component and accessibility tests |
| `npm run test:coverage` | Tests with a V8 coverage report |

## Architecture

```text
Browser
 ├─ FileDropzone ─► ingestion.ts (validate, decode, hash) ─► WorkspaceContext
 └─ Run analysis ─► run-analysis.ts ─► analysis.worker.ts (inline fallback)
                                         │
     parser ─► anomaly-detector ─► correlator ─► runbook-matcher ─► incident-engine
                                                                      │
                                           IncidentReportSchema (Zod) ◄┘
```

- **Single source of truth.** `WorkspaceContext` holds the staged files and
  the latest validated report. Adding or removing a file clears the report,
  and results from an older run are discarded, so the screen never shows
  results for files that are no longer staged.
- **Pipeline stages.** All stages live in
  [src/lib/analysis/](src/lib/analysis/). Each one is a pure function with its
  own tests in [tests/analysis/](tests/analysis/).
- **Routes.**
  - `/`: overview and intake
  - `/incidents`: the incident queue
  - `/incidents/[id]`: incident detail
  - `/logs` and `/runbooks`: staged files

## Security

- **No API keys, secrets or external services.**
- **Security headers** are set for every route in [next.config.ts](next.config.ts):
  - CSP: `connect-src 'self'`, `frame-ancestors 'none'`, `object-src 'none'`
  - HSTS
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
  - Referrer-Policy and Permissions-Policy
  - Cross-Origin-Opener-Policy
- **Uploads are treated as untrusted text.** They are rendered as React text
  nodes, never as HTML. File count, per-file size and total size are all
  limited.
- **CI runs `npm audit`** on production dependencies.

## Deployment (Google Cloud Run)

The [Dockerfile](Dockerfile) builds Next.js standalone output in three stages
and runs it as the unprivileged `node` user on port 8080.

```bash
# Build and run locally
docker build -t traceforge-ai .
docker run --rm -p 8080:8080 traceforge-ai

# Deploy to Cloud Run (builds with Cloud Build from this directory)
gcloud auth login
GCP_PROJECT_ID=your-project ./scripts/deploy-cloud-run.sh
```

**Prerequisites**

- **Tools:** the [Google Cloud CLI](https://cloud.google.com/sdk/docs/install), signed in with `gcloud auth login`.
- **Project:** a Google Cloud project with billing enabled.
- **Permissions:**
  - The simplest option is the Owner role on the project.
  - Otherwise, use roles that can enable services, deploy Cloud Run services, run Cloud Build and write to Artifact Registry.
- **Public access:** `--allow-unauthenticated` makes the app public. An organisation policy that restricts public access will block it.

**What the script does**

1. Checks the CLI, the active account and access to the project.
2. Enables the Cloud Run, Cloud Build and Artifact Registry APIs.
3. Deploys from source. Cloud Build builds this Dockerfile, and the image is stored in Artifact Registry.
4. Checks every route, a demo file and the CSP header against the live URL.

### Environment variables

The application needs **no** secrets or configuration. See
[.env.example](.env.example).

| Variable | Default | Used by |
| --- | --- | --- |
| `PORT` | `8080` in the image, `3000` locally | Next.js server |
| `HOSTNAME` | `0.0.0.0` in the image | Next.js server bind address |
| `NEXT_TELEMETRY_DISABLED` | `1` in the image | Opt out of Next.js telemetry |
| `GCP_PROJECT_ID` | none (required) | `scripts/deploy-cloud-run.sh` only |
| `GCP_REGION` | `us-central1` | `scripts/deploy-cloud-run.sh` only |
| `SERVICE_NAME` | `traceforge-ai` | `scripts/deploy-cloud-run.sh` only |

Never commit `.env` files or credentials. They are excluded by `.gitignore`
and `.dockerignore`.

## Continuous integration

[.github/workflows/ci.yml](.github/workflows/ci.yml) runs on every push to
`main` and on every pull request. It has two jobs:

1. **Verify:** lint, typecheck, tests, production build, and `npm audit`
   (high severity).
2. **Container:** builds the Docker image, starts it, checks that every route
   and the demo files return HTTP 200, and confirms that the CSP header is
   present.

## Known limitations

- **Pattern matching.** Detection uses rules: severity levels, timeout
  phrases and template repetition. Anomalies that need statistical baselines
  or semantic understanding are not detected.
- **Runbook matching.** Matching is lexical. A runbook that uses different
  words for the same problem may not be matched.
- **Time zones.** Timestamps without a time zone are assumed to be UTC, and
  the report flags each one. Syslog RFC 3164 lines have no year, so the year
  is inferred.
- **Session-only state.** Everything lives in the browser tab: staged files
  and reports are lost when the page reloads.
