# TRACEFORGE AI

> **From noisy logs to actionable intelligence.**

TRACEFORGE AI turns raw system logs and operational Markdown runbooks into
structured, cited incident reports. You upload logs and runbooks. The engine
finds anomalies, groups them by time across services, matches them to runbook
sections, and writes a report in which every claim cites the log line it came
from.

**How it works today:** analysis is **deterministic and rule-based**. No
large language model is involved in it. The same inputs always produce the
same report. Uploaded files are processed in the browser in a Web Worker, and
the Content Security Policy (`connect-src 'self'`) stops the page from sending
them to any other origin.

**Optional AI-assisted investigation:** if the server is given a Gemini
Developer API key (free tier), each incident offers an *AI hypothesis*
section. Nothing is sent unless you review a short, redacted excerpt of that
one incident and agree, for every request. The excerpt then goes to Google.
See [AI-assisted investigation](#optional-ai-assisted-investigation-gemini-free-tier).
Without a key the feature is hidden and nothing leaves the browser.

---

## How it works

TRACEFORGE is a guided, four-step workflow at a single URL:

1. **Logs:** drop or browse log files, or choose **Try with demo files**. Each file is validated and shown as a tile that only says "Validated" once validation has actually succeeded. Rejected files show the reason. Files can be removed or replaced, and a replacement is validated before the original is dropped.
2. **Runbooks:** add Markdown runbooks and preview them. Runbooks are optional, and the screen says what you lose without them.
3. **Analyze:** review a summary, then start the analysis. Progress comes from real engine events: each pipeline stage reports when it starts and finishes, with its measured time and result, and log parsing reports per-file progress. Nothing is simulated. You can cancel, and a failed run can be retried.
4. **Report:** a plain-language health summary, the incident list, and for each incident:
   - an overview
   - the probable cause, with **detected** facts kept separate from the **inferred** explanation
   - optionally, AI-generated hypotheses, labelled as unverified and kept separate from the deterministic findings (only when a Gemini key is configured)
   - the recommended next action, quoted from your runbook with its source line
   - runbook guidance
   - a timeline that links to the exact evidence lines

   Technical tables and limitations are in collapsible sections.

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
- **Exports**: both formats are produced from the same validated report object, so they always match the screen.
  - **Download report:** a readable Markdown file.
  - **Export JSON:** machine-readable, validated by Zod against a versioned schema (`schemaVersion: "2.0.0"`), with a SHA-256 hash of every input file so the analysis can be reproduced.
- **Accessibility**
  - Targets WCAG 2.2 AA: keyboard navigation, a skip link, live regions, and severity shown in text as well as colour.
  - Automated axe checks run in the tests.

## Quick start

Requires Node.js 20.9 or later (CI uses Node 22).

```bash
npm install
npm run dev          # http://localhost:3000
```

Open the **localhost** URL. Next.js blocks its development connection for other
hosts, such as the "Network" address `next dev` prints, and the page then loads
but does not respond to clicks. To use the development server from another
address, allow it explicitly:

```bash
ALLOWED_DEV_ORIGINS=192.168.0.103 npm run dev
```

Click **Get started**, then **Try with demo files**. This loads six bundled files from
[public/demo/](public/demo/) through the normal validation path: three logs (one of them a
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
| `npm run test:ai-live` | One real Gemini request with synthetic data (needs `GEMINI_API_KEY` in `.env.local`; never run in CI) |

## Architecture

```text
Browser
 ├─ UploadStep ───► ingestion.ts (validate, decode, hash) ─► WorkspaceContext
 └─ Analyze ──────► run-analysis.ts ─► analysis.worker.ts (inline fallback, stage progress events)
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
- **AI (optional).** Code lives in [src/lib/ai/](src/lib/ai/). The browser builds a
  redacted excerpt ([evidence-package.ts](src/lib/ai/evidence-package.ts)) and, after
  consent, posts it to `POST /api/ai/investigate`. That route handler is the only
  code that reads the key; it redacts again, calls Gemini and checks citations.
  The browser then checks every citation again against the deterministic report.
  `GET /api/ai/status` says whether a key is configured, without revealing it.
- **Routes.** The whole workflow lives at `/`. The earlier dashboard routes (`/incidents`, `/incidents/[id]`, `/logs`, `/runbooks`) redirect there.
- **UI.**
  - Components live in [src/components/workflow/](src/components/workflow/).
  - Colours are design tokens in [globals.css](src/app/globals.css). Severity and status colours go only through [tones.ts](src/components/ui/tones.ts), and tests enforce both rules along with WCAG AA contrast.
  - Motion is limited to state changes, and `prefers-reduced-motion` turns it off.

## Security

- **No secrets are needed.** The only optional secret is `GEMINI_API_KEY`. It is read
  only by server code (`import "server-only"`), sent to Google only in the
  `x-goog-api-key` header, and never returned to the browser, logged or put in a URL.
  It has no `NEXT_PUBLIC_` prefix, so Next.js never bundles it for the browser.
- **The browser still connects only to its own origin** (`connect-src 'self'`).
  When the optional AI feature is used, this app's server calls Google.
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
4. Checks the app, two demo files and the CSP header against the live URL.

### Environment variables

The application needs **no** secrets or configuration. See
[.env.example](.env.example). The optional AI feature is for local development
for now: the deploy script does not pass a Gemini key, so it stays off on
Cloud Run.

| Variable | Default | Used by |
| --- | --- | --- |
| `PORT` | `8080` in the image, `3000` locally | Next.js server |
| `HOSTNAME` | `0.0.0.0` in the image | Next.js server bind address |
| `NEXT_TELEMETRY_DISABLED` | `1` in the image | Opt out of Next.js telemetry |
| `GEMINI_API_KEY` | none (AI off) | Optional AI investigation, server only |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Optional AI investigation |
| `GCP_PROJECT_ID` | none (required) | `scripts/deploy-cloud-run.sh` only |
| `GCP_REGION` | `us-central1` | `scripts/deploy-cloud-run.sh` only |
| `SERVICE_NAME` | `traceforge-ai` | `scripts/deploy-cloud-run.sh` only |

Never commit `.env` files or credentials. They are excluded by `.gitignore`
and `.dockerignore`.

## Optional: AI-assisted investigation (Gemini, free tier)

The deterministic report is always the source of truth. The AI section only
adds candidate explanations, and it must cite evidence the engine already found.

**Setup (local development only)**

1. Create a key in [Google AI Studio](https://aistudio.google.com/apikey) in a
   project **without billing**. That keeps every request on the free tier, which
   costs nothing; when its quota runs out, requests fail instead of being charged.
   Do not enable billing on that project.
2. Put the key in `.env.local`, which git and Docker ignore:
   ```bash
   GEMINI_API_KEY=your-key
   # GEMINI_MODEL=gemini-3.5-flash-lite   # optional override
   ```
3. Restart `npm run dev`. Each incident shows **AI-assisted investigation**.

The default model, `gemini-3.5-flash-lite`, is a stable model that Google's
[pricing page](https://ai.google.dev/gemini-api/docs/pricing) lists with free-tier
input and output (checked December 2026). Free-tier models and limits change;
check the pricing and rate-limit pages if requests start failing.

**What is sent, and only after you agree**

- One incident at a time. Per request, at most 12 evidence lines (400 characters each),
  8 failure patterns, 5 runbook section headings with up to 4 steps each, and the
  deterministic summary. Never whole files.
- File names and line numbers are replaced by ids such as `E1` and `R1`.
- Emails, IPv4 and IPv6 addresses, credentials in `name=value` or JSON form,
  `Authorization` headers, bearer tokens, JWTs, common API key formats, URL
  passwords, private keys, card numbers and long opaque tokens are replaced with
  `[redacted-…]`. **Redaction is pattern-based and is not perfect:** secrets with no
  recognisable shape, names and business data in free text can pass through. The
  exact text is shown before you agree, and the server redacts it again.
- You tick a consent box for each request. The box resets after every request.
- **Google's free tier may use what you send to improve its products** (see the
  [Gemini API terms](https://ai.google.dev/gemini-api/terms)). Do not send
  confidential or personal data. Use synthetic data for testing.

**What comes back, and how it is checked**

- Gemini is asked for JSON matching a schema (`responseJsonSchema`), and the answer is validated with Zod.
- Any hypothesis or check that cites an evidence id or runbook section not in the
  excerpt is discarded, on the server and again in the browser against the
  deterministic report. If no hypothesis survives, the answer is rejected.
- Results are labelled **AI hypothesis**, marked unverified, and shown apart from
  the detected and inferred findings. Exports include them under
  `aiInvestigations` (report schema 2.1.0); `analysisMethod` stays `deterministic`.

**Limits and failure handling**

- 25-second timeout per attempt, and one retry for transient errors (408, 5xx, network).
  Quota errors (429) are never retried.
- At most 5 requests a minute, 100 a day and 2 at a time per server process,
  well within the free tier. Request bodies are capped at 48 KB and model output at 4,096 tokens.
- When the quota is exhausted or Gemini fails, the section shows **AI unavailable**
  and the deterministic report is unchanged. There is no paid fallback and no other provider.
- Uses the stateless `generateContent` method, not the Interactions API, which stores requests by default.
- Errors include Google's own message (for example `INVALID_ARGUMENT: API key not valid`),
  with the key masked, sensitive-looking values redacted and the length capped.

**Troubleshooting:** a `GEMINI_API_KEY` or `GEMINI_MODEL` exported in your shell
takes precedence over `.env.local` for `npm run dev` (a Next.js rule). A stale
exported key makes Google answer `INVALID_ARGUMENT: API key not valid`; run
`unset GEMINI_API_KEY GEMINI_MODEL` and restart. `npm run test:ai-live` always
uses `.env.local` when it sets these, and prints which source it used.

## Continuous integration

[.github/workflows/ci.yml](.github/workflows/ci.yml) runs on every push to
`main` and on every pull request. It has two jobs:

1. **Verify:** lint, typecheck, tests, production build, and `npm audit`
   (high severity).
2. **Container:** builds the Docker image, starts it, checks that `/` and the
   demo files return HTTP 200, that the old dashboard routes redirect to `/`,
   and that the CSP header is present.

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
- **AI hypotheses can be wrong.** They are checked for valid citations, not for
  correctness. The rate limiter is per process and does not coordinate across
  instances. Redaction can miss sensitive values.
