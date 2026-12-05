# Database Connection Failures

## Symptoms
Payment requests fail when the database is unreachable or connections time out.

## Investigation
- Check database availability and connection pool saturation.
- Inspect database connection timeout errors.
- Review recent database configuration changes.

## Remediation
- Restore database connectivity.
- Verify connection pool settings.
- Restart affected services only after confirming database health.
