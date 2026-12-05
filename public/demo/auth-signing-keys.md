# Token Signing Key Unavailable

The auth service cannot issue session tokens when the active signing key version is disabled or missing.

## Investigation
1. Check the active signing key version referenced by the auth service configuration.
2. Verify the key version exists and is enabled in Secret Manager:
   ```bash
   gcloud secrets versions list auth-signing-key
   ```

## Remediation
1. Re-enable the previous signing key version if the new version is unavailable.
2. Restart the auth service so it reloads signing keys.

## Rollback
1. Revert the signing key rotation by pointing the configuration back to the previous key version.
