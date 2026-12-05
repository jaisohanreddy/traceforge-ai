# TRACEFORGE AI · Investigation report

Generated 5 Dec 2026, 18:00:00 UTC by deterministic, rule-based analysis (no AI model). Report schema 2.1.0.

## System health

**Critical problems found.** 2 incidents across 6 services, from 31 events from 3 log files.

- **Events analysed:** 31 (18 anomalous)
- **Log window:** 5 Dec 2026, 09:58:12 UTC to 5 Dec 2026, 14:21:02 UTC

## Inputs

- Log `checkout-platform.log`: 20 events
- Log `payment-errors.log`: 5 events
- Log `cloud-run-gateway.json`: 6 events
- Runbook `connection-pool-exhaustion.md`: 6 sections
- Runbook `database-runbook.md`: 4 sections
- Runbook `auth-signing-keys.md`: 4 sections

## INC-001 · CRITICAL · Critical failures in auth

- **Primary service:** auth
- **Services affected:** auth
- **First seen:** 5 Dec 2026, 14:20:05 UTC
- **Last seen:** 5 Dec 2026, 14:20:15 UTC
- **Duration:** 10s
- **Relevant events:** 4 anomalous (7 signals)
- **Evidence strength:** high

### Probable cause

**Inferred explanation** (rule-based, not verified):

> 1 occurrence of critical failures in auth resembling "2026-12-05T14:20:05Z CRITICAL service=auth token signing key unavailable kid=2026-12-rotation" between 2026-12-05T14:20:05.000Z and 2026-12-05T14:20:15.000Z. The most relevant runbook section is "Token Signing Key Unavailable" in auth-signing-keys.md (lines 1–4, 100% term coverage). This is a hypothesis for an engineer to verify, not a confirmed root cause.

**Detected facts:**

- 1 event logged at critical/fatal level
- 4 anomalous events corroborate each other
- A failure pattern repeats consistently
- A runbook section covers 100% of the incident's matchable terms
- All events carry explicit, timezone-qualified timestamps

### Recommended actions

Quoted verbatim from the uploaded runbooks. Review before running anything.

**Investigate**

1. Check the active signing key version referenced by the auth service configuration. (`auth-signing-keys.md:6`)
2. Verify the key version exists and is enabled in Secret Manager: (`auth-signing-keys.md:7`)
   - Command: `gcloud secrets versions list auth-signing-key`

**Remediate**

1. Re-enable the previous signing key version if the new version is unavailable. (`auth-signing-keys.md:13`)
2. Restart the auth service so it reloads signing keys. (`auth-signing-keys.md:14`)

**Roll back**

1. Revert the signing key rotation by pointing the configuration back to the previous key version. (`auth-signing-keys.md:17`)

### Runbook references

- Token Signing Key Unavailable: `auth-signing-keys.md:1-4` (100% term coverage; shared terms: `token`, `session`, `unavailable`, `auth`, `key`, `signing`)
- Remediation: `auth-signing-keys.md:12-15` (59% term coverage; shared terms: `unavailable`, `auth`, `key`, `signing`)
- Investigation: `auth-signing-keys.md:5-11` (41% term coverage; shared terms: `auth`, `key`, `signing`)
- Rollback: `auth-signing-keys.md:16-18` (26% term coverage; shared terms: `key`, `signing`)

### Timeline (UTC)

| Time | Service | Level | Event | Source |
| --- | --- | --- | --- | --- |
| 14:20:05 | auth | critical | 2026-12-05T14:20:05Z CRITICAL service=auth token signing key unavailable kid=2026-12-rotation | `checkout-platform.log:18` |
| 14:20:06 | auth | error | 2026-12-05T14:20:06Z ERROR service=auth failed to issue session token: signing key unavailable | `checkout-platform.log:19` |
| 14:20:09 | auth | error | 2026-12-05T14:20:09Z ERROR service=auth failed to issue session token: signing key unavailable | `checkout-platform.log:20` |
| 14:20:15 | auth | error | 2026-12-05T14:20:15Z ERROR service=auth failed to issue session token: signing key unavailable | `checkout-platform.log:21` |
| 14:21:02 | frontend | context | 2026-12-05T14:21:02Z WARN service=frontend login attempts failing for 12% of users | `checkout-platform.log:22` |

### Evidence (4)

- `checkout-platform.log:18` · auth · critical · 14:20:05 UTC
  `2026-12-05T14:20:05Z CRITICAL service=auth token signing key unavailable kid=2026-12-rotation`
- `checkout-platform.log:19` · auth · error · 14:20:06 UTC
  `2026-12-05T14:20:06Z ERROR service=auth failed to issue session token: signing key unavailable`
- `checkout-platform.log:20` · auth · error · 14:20:09 UTC
  `2026-12-05T14:20:09Z ERROR service=auth failed to issue session token: signing key unavailable`
- `checkout-platform.log:21` · auth · error · 14:20:15 UTC
  `2026-12-05T14:20:15Z ERROR service=auth failed to issue session token: signing key unavailable`

### Limitations

- Deterministic rule-based analysis; no machine-learning model or LLM was used.
- Events were correlated using a 300-second quiet-gap window; co-occurrence across services does not prove causation.
- The hypothesis combines log evidence with runbook text similarity and must be verified by an engineer.
- Runbook steps are quoted verbatim from uploaded files; review them before execution.

## INC-002 · HIGH · Timeouts in payments and 4 other services

- **Primary service:** payments
- **Services affected:** payments, database, orders, api-gateway, checkout
- **First seen:** 5 Dec 2026, 10:00:00 UTC
- **Last seen:** 5 Dec 2026, 10:01:48 UTC
- **Duration:** 1m 48s
- **Relevant events:** 14 anomalous (26 signals)
- **Evidence strength:** high

### Probable cause

**Inferred explanation** (rule-based, not verified):

> 3 occurrences of timeouts in payments resembling "2026-12-05T10:00:00Z ERROR service=payments Database connection timeout", co-occurring with anomalies in database, orders, api-gateway, checkout between 2026-12-05T10:00:00.000Z and 2026-12-05T10:01:48.205Z. The most relevant runbook section is "Symptoms" in connection-pool-exhaustion.md (lines 5–8, 53% term coverage). This is a hypothesis for an engineer to verify, not a confirmed root cause.

**Detected facts:**

- 6 timeout or connection-failure events
- 6 events in a failure pattern repeated ≥3×
- 5 services affected within the correlation window
- 14 anomalous events corroborate each other
- A failure pattern repeats consistently
- A runbook section covers 53% of the incident's matchable terms
- All events carry explicit, timezone-qualified timestamps

### Recommended actions

Quoted verbatim from the uploaded runbooks. Review before running anything.

**Investigate**

1. Check pool saturation and waiting clients on the database dashboard. (`connection-pool-exhaustion.md:10`)
2. Inspect long-running queries holding connections: (`connection-pool-exhaustion.md:11`)
   - Command: `SELECT pid, now() - query_start AS age, state, query FROM pg_stat_activity ORDER BY age DESC LIMIT 20;`
3. Review deploys to the orders service in the last hour. (`connection-pool-exhaustion.md:15`)
4. Check database availability and connection pool saturation. (`database-runbook.md:7`)
5. Inspect database connection timeout errors. (`database-runbook.md:8`)
6. Review recent database configuration changes. (`database-runbook.md:9`)

**Remediate**

1. Terminate idle-in-transaction sessions older than 5 minutes. (`connection-pool-exhaustion.md:18`)
2. Scale the orders deployment down to reduce connection pressure: (`connection-pool-exhaustion.md:19`)
   - Command: `kubectl scale deploy/orders --replicas=4`
3. Increase the pool size only after confirming the database has spare connection capacity. (`connection-pool-exhaustion.md:23`)
4. Restore database connectivity. (`database-runbook.md:12`)
5. Verify connection pool settings. (`database-runbook.md:13`)
6. Restart affected services only after confirming database health. (`database-runbook.md:14`)

**Roll back**

1. Roll back the most recent orders deploy if it introduced new queries: (`connection-pool-exhaustion.md:26`)
   - Command: `kubectl rollout undo deploy/orders`

### Runbook references

- Symptoms: `connection-pool-exhaustion.md:5-8` (53% term coverage; shared terms: `api`, `exhausted`, `gateway`, `upstream`, `checkout`, `request`, `order`, `pool`, `connection`)
- Investigation: `connection-pool-exhaustion.md:9-16` (35% term coverage; shared terms: `client`, `waiting`, `query`, `order`, `database`, `pool`, `connection`)
- Connection Pool Exhaustion: `connection-pool-exhaustion.md:1-4` (24% term coverage; shared terms: `primary`, `checkout`, `order`, `pool`, `connection`)
- Symptoms: `database-runbook.md:3-5` (26% term coverage; shared terms: `payment`, `request`, `timeout`, `database`, `connection`)

### Timeline (UTC)

| Time | Service | Level | Event | Source |
| --- | --- | --- | --- | --- |
| 09:59:40 | database | context | 2026-12-05T09:59:40Z WARN service=database connection pool utilisation at 92% pool=orders-primary | `checkout-platform.log:2` |
| 09:59:58 | database | context | 2026-12-05T09:59:58Z WARN service=database connection pool utilisation at 98% pool=orders-primary | `checkout-platform.log:3` |
| 10:00:00 | payments | error | 2026-12-05T10:00:00Z ERROR service=payments Database connection timeout | `payment-errors.log:1` |
| 10:00:02 | database | error | 2026-12-05T10:00:02Z ERROR service=database connection pool exhausted pool=orders-primary waiting\_clients=48 | `checkout-platform.log:4` |
| 10:00:03 | orders | error | 2026-12-05T10:00:03Z ERROR service=orders query failed: connection pool exhausted request\_id=7f3a9c21 | `checkout-platform.log:5` |
| 10:00:04 | orders | error | 2026-12-05T10:00:04Z ERROR service=orders query failed: connection pool exhausted request\_id=b81e44d0 | `checkout-platform.log:6` |
| 10:00:05 | payments | error | 2026-12-05T10:00:05Z ERROR service=payments Database connection timeout | `payment-errors.log:2` |
| 10:00:06 | orders | error | 2026-12-05T10:00:06Z ERROR service=orders query failed: connection pool exhausted request\_id=c02f9e17 ⏎ at OrdersRepository.find (orders/repository.ts:88) ⏎ at CheckoutHandler.submit (checkout/handler.ts:41) | `checkout-platform.log:7` |
| 10:00:10 | payments | error | 2026-12-05T10:00:10Z ERROR service=payments Database connection timeout | `payment-errors.log:3` |
| 10:00:35 | api-gateway | error | POST /api/checkout 503 | `cloud-run-gateway.json:22` |
| 10:00:41 | database | error | 2026-12-05T10:00:41Z ERROR service=database connection pool exhausted pool=orders-primary waiting\_clients=63 | `checkout-platform.log:10` |
| 10:00:51 | api-gateway | error | upstream connect error: orders service connection timeout after 5000ms | `cloud-run-gateway.json:42` |
| 10:01:00 | checkout | context | 2026-12-05T10:01:00Z WARN service=checkout Payment request delayed | `payment-errors.log:4` |
| 10:01:12 | api-gateway | error | POST /api/checkout 503 | `cloud-run-gateway.json:57` |
| 10:01:30 | checkout | error | 2026-12-05T10:01:30Z ERROR service=checkout upstream orders timed out after 5000ms request\_id=e91d07aa | `checkout-platform.log:11` |
| 10:01:44 | checkout | error | 2026-12-05T10:01:44Z ERROR service=checkout upstream orders timed out after 5000ms request\_id=03bb6f12 | `checkout-platform.log:12` |
| 10:01:48 | api-gateway | error | POST /api/checkout 503 | `cloud-run-gateway.json:77` |
| 10:02:15 | checkout | context | 2026-12-05T10:02:15Z WARN service=checkout circuit breaker opened for upstream=orders | `checkout-platform.log:13` |

### Evidence (14)

- `payment-errors.log:1` · payments · error · 10:00:00 UTC
  `2026-12-05T10:00:00Z ERROR service=payments Database connection timeout`
- `checkout-platform.log:4` · database · error · 10:00:02 UTC
  `2026-12-05T10:00:02Z ERROR service=database connection pool exhausted pool=orders-primary waiting_clients=48`
- `checkout-platform.log:5` · orders · error · 10:00:03 UTC
  `2026-12-05T10:00:03Z ERROR service=orders query failed: connection pool exhausted request_id=7f3a9c21`
- `checkout-platform.log:6` · orders · error · 10:00:04 UTC
  `2026-12-05T10:00:04Z ERROR service=orders query failed: connection pool exhausted request_id=b81e44d0`
- `payment-errors.log:2` · payments · error · 10:00:05 UTC
  `2026-12-05T10:00:05Z ERROR service=payments Database connection timeout`
- `checkout-platform.log:7` · orders · error · 10:00:06 UTC
  `2026-12-05T10:00:06Z ERROR service=orders query failed: connection pool exhausted request_id=c02f9e17 at OrdersRepository.find (orders/repository.ts:88) at CheckoutHandler.submit (checkout/handler.ts:41)`
- `payment-errors.log:3` · payments · error · 10:00:10 UTC
  `2026-12-05T10:00:10Z ERROR service=payments Database connection timeout`
- `cloud-run-gateway.json:22` · api-gateway · error · 10:00:35 UTC
  `POST /api/checkout 503`
- `checkout-platform.log:10` · database · error · 10:00:41 UTC
  `2026-12-05T10:00:41Z ERROR service=database connection pool exhausted pool=orders-primary waiting_clients=63`
- `cloud-run-gateway.json:42` · api-gateway · error · 10:00:51 UTC
  `upstream connect error: orders service connection timeout after 5000ms`
- `cloud-run-gateway.json:57` · api-gateway · error · 10:01:12 UTC
  `POST /api/checkout 503`
- `checkout-platform.log:11` · checkout · error · 10:01:30 UTC
  `2026-12-05T10:01:30Z ERROR service=checkout upstream orders timed out after 5000ms request_id=e91d07aa`
- `checkout-platform.log:12` · checkout · error · 10:01:44 UTC
  `2026-12-05T10:01:44Z ERROR service=checkout upstream orders timed out after 5000ms request_id=03bb6f12`
- `cloud-run-gateway.json:77` · api-gateway · error · 10:01:48 UTC
  `POST /api/checkout 503`

### Limitations

- Deterministic rule-based analysis; no machine-learning model or LLM was used.
- Events were correlated using a 300-second quiet-gap window; co-occurrence across services does not prove causation.
- The hypothesis combines log evidence with runbook text similarity and must be verified by an engineer.
- Runbook steps are quoted verbatim from uploaded files; review them before execution.
