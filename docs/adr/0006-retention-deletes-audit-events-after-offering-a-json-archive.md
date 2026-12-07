# Audit Events are deleted by retention, after a JSON Archive is offered

Supersedes in part ADR-0002 ("never edited or removed once recorded"). Tracked by #92. Amended by ADR-0007: automatic deletion also waits for a downloaded Archive, and the recipients come from the portal.

The business wants the audit log kept short-lived, with the long-term copy held as downloaded JSON Archives rather than in the database. So Audit Events can now be deleted in two ways, and in both the people responsible are offered a JSON copy first:

- **Automatic.** Audit Events are kept in Retention cycles: calendar quarters in Philippine time (UTC+08:00). A cycle's Audit Events are deleted 7 days after it ends. The Admin, CEO and VP are emailed a Deletion notice 7 days before the deletion and again 3 days before, with a button to the portal settings page where they download the cycle as JSON. A daily scheduled job (`npm run retention`, `.github/workflows/retention.yml`) does at most one step per run, recorded in a `retention_runs` ledger so repeats are harmless. It never deletes a cycle unless a notice went out at least 3 days earlier; if the notice window was missed, it sends the 3-day notice instead and deletes on a later run.
- **Manual.** An Administrator chooses "older than 1, 3 or 6 months" (or a date) in the portal. Deletion is refused unless they first downloaded an **Archive**: a JSON stream of exactly what that deletion removes, recorded only once the stream completes.

A deletion with `before = T` removes Audit Events with `occurred_at < T` and `recorded_at` no later than a cut-off. For a manual deletion the cut-off is the instant the Archive was cut, so an event recorded afterwards, which the file does not hold, is never deleted. For an automatic deletion the cut-off is the time of the run. `audit_log.purged` events are never deleted, so the history of deletions survives every later deletion.

## Roles and keys

Deletion runs under its own database role, `audit_retention` (`SELECT, INSERT, DELETE` on `audit_events`, nothing else on it). `audit_runtime` keeps only `INSERT` and `SELECT` on `audit_events`; it can record Archives but not delete. The API uses the retention connection (`DATABASE_URL_RETENTION`) only for `POST /retention/purge`, and without it the route returns 503.

Manual deletion has to be an HTTP call, because the portal reaches this service only over HTTP (ADR-0001). It needs a new key scope, `manage:retention`, which `read:admin` does not hold, so a leaked read key cannot delete anything.

## Consequences

- The database no longer holds the full history. The Archives the Admin, CEO and VP download are the long-term record, and keeping them safe is the business's job.
- A downloaded Archive is proven only to have been fully sent, not saved. That is the strongest guarantee a server can give.
- Deletion notices go through the notifications service. The recipients come from configuration (`RETENTION_NOTICE_RECIPIENTS`) until the portal can list Admin, CEO and VP Users by Role.
- #74 (anonymize, then delete after 2 years) shares the safeguards here: its own role, a scheduled job, counts-only summary events, a configurable period. Its 2-year period and its "never through the API" rule are reconciled by this ADR.
- A future hash chain (ADR-0002) would have to start each chain at the oldest surviving event.
