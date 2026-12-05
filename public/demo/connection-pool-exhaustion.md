# Connection Pool Exhaustion

Applies to the `orders-primary` PostgreSQL pool used by the orders and checkout services.

## Symptoms
- Connection pool utilisation above 90%, followed by "connection pool exhausted" errors.
- Upstream orders requests timing out in checkout and 503 responses at the API gateway.

## Investigation
1. Check pool saturation and waiting clients on the database dashboard.
2. Inspect long-running queries holding connections:
   ```sql
   SELECT pid, now() - query_start AS age, state, query FROM pg_stat_activity ORDER BY age DESC LIMIT 20;
   ```
3. Review deploys to the orders service in the last hour.

## Mitigation
1. Terminate idle-in-transaction sessions older than 5 minutes.
2. Scale the orders deployment down to reduce connection pressure:
   ```bash
   kubectl scale deploy/orders --replicas=4
   ```
3. Increase the pool size only after confirming the database has spare connection capacity.

## Rollback
- Roll back the most recent orders deploy if it introduced new queries:
  ```bash
  kubectl rollout undo deploy/orders
  ```

## Escalation
- Page the database on-call if pool exhaustion persists for more than 10 minutes.
