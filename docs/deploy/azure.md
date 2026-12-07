# Deploy to Azure Container Apps

Tracked by [Ticket#153](https://github.com/fjdvm/brenraphaels-authentication-microservice/issues/153) (Spec#138). Supersedes the ACR-based plan in #57/#58.

Every push to `main` runs `.github/workflows/container.yml`: typecheck, tests, build the image, smoke-test it against a disposable Postgres (health, authenticated write, read), then push to GHCR and deploy Container App `audit-logs` in `rg-brenraphaels` / `cae-brenraphaels` with **min 1, max 2 replicas**. One replica stays running so audit writes from the Portal never hit a cold start (the Portal waits only 2 seconds per write); it was min 0 until 2026-11-10.

## Repository secrets and variables

| Name | Kind | Value |
| --- | --- | --- |
| `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID` | secret | OIDC login (Ticket#141) |
| `GHCR_PULL_TOKEN`, `GHCR_USERNAME` | secret / variable | read:packages pull token (Ticket#141) |
| `DATABASE_URL` | secret | Neon pooled `audit_runtime` connection |
| `DATABASE_URL_MIGRATIONS` | secret | Neon direct owner connection |
| `DATABASE_URL_ANONYMIZE` | secret | Neon `audit_anonymize` connection |
| `DATABASE_URL_RETENTION` | secret | Neon `audit_retention` connection: manual deletion on the API, and the daily retention workflow (ADR-0006) |
| `NOTIFICATIONS_URL`, `NOTIFICATIONS_API_KEY` | secret | Notifications service (or gateway) for Deletion notice emails; retention workflow only |
| `RETENTION_RECIPIENTS_URL` | variable | Portal endpoint listing the active Admin, CEO and VP Users (`https://<portal>/api/integrations/retention-recipients`), ADR-0007 |
| `RETENTION_RECIPIENTS_SECRET` | secret | Shared secret for that endpoint; the portal holds the same value |
| `RETENTION_NOTICE_RECIPIENTS` | variable | Fallback when `RETENTION_RECIPIENTS_URL` is unset: comma-separated Admin, CEO and VP email addresses |
| `RETENTION_SETTINGS_URL` | variable | Portal settings page that the email's Download audit logs button opens |
| `RATE_LIMIT_PER_SECOND` | variable | per-key requests per second per instance (default 100) |

The retention workflow (`.github/workflows/retention.yml`) runs daily at 00:15 PHT with the retention values above and does nothing until `DATABASE_URL_RETENTION` is set. When `DATABASE_URL_RETENTION` is set, `scripts/azure-deploy.sh` also passes it to the Container App, which enables `POST /retention/purge`; without it that route answers 503.

The three database values become Container App secrets referenced by env vars of the same name. No data moves; the database stays on Neon, and migrations are still applied by hand with `npm run db:migrate`.

## Switching callers

The workflow prints the app's default `*.azurecontainerapps.io` address. Callers move to `audit.buildwrite.me` in Ticket#154; until then point the gateway's audit URL at the default address.
