# Automatic deletion waits until someone has downloaded the cycle

Amends ADR-0006. Decided with the portal owner while specifying the portal's Audit log retention page.

ADR-0006 deleted a Retention cycle one week after it ended, whether or not anyone had saved it, as long as a Deletion notice had gone out at least 3 days earlier. The business wants the downloaded Archives to be the long-term record, so deleting a cycle nobody saved would lose it for good. Automatic deletion now also needs a completed **Archive covering the cycle** (its `before` at or after the cycle's end), downloaded by anyone allowed to: an Admin, the CEO or a VP, from the portal.

- **On time.** Someone downloads during the notice week: the cycle is deleted on its deletion date, as before.
- **Late.** Nobody has: deletion is held. The daily job emails an **overdue reminder** to the same recipients on the deletion date and at most every 3 days after, and deletes on the first run after a covering Archive exists. The settings page shows the cycle as waiting for a download.
- **Carried over.** A cycle still waiting when the next one ends needs no special case: each deletion removes everything older than its cycle's end, so the next cycle's notices and deletion include it, and only an Archive covering the newer cycle unlocks it. There is only ever one pending deletion.
- **Manual deletion first.** A manual deletion that already removed the cycle leaves nothing to delete, so no further notices or reminders go out.

Like manual deletion, automatic deletion now removes only what the Archive holds: events recorded after the Archive was cut wait for a later deletion.

Reminders need no new ledger table: each one is an `audit_log.deletion_notice_sent` event with `stage` = `overdue` and its `sent_at`, and the job reads the latest.

The recipients are no longer a configured list. The portal owns Users and Roles, so the job asks it on every run (`RETENTION_RECIPIENTS_URL`, with the shared `RETENTION_RECIPIENTS_SECRET`) for its active Admin, CEO and VP Users. A run that cannot reach the portal fails instead of emailing nobody. `RETENTION_NOTICE_RECIPIENTS` remains as a fallback when the URL is unset.

## Consequences

- Audit Events can now outlive their cycle indefinitely if nobody downloads them; the reminders are the only pressure. That is the business's choice: no deletion without a saved copy.
- A held cycle keeps emailing every 3 days, so the recipients see it until they act.
