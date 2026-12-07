import { Pool } from 'pg';
import { runRetention } from '../src/jobs/retention/run-retention.ts';
import { httpNotifier } from '../src/retention/notifier.ts';
import { listedRecipients, portalRecipients } from '../src/retention/recipients.ts';
// The daily automatic retention step (ADR-0006, ADR-0007), run by .github/workflows/retention.yml.
// Recipients come from the portal (RETENTION_RECIPIENTS_URL + RETENTION_RECIPIENTS_SECRET) when set, else RETENTION_NOTICE_RECIPIENTS.
const { DATABASE_URL_RETENTION, NOTIFICATIONS_URL, NOTIFICATIONS_API_KEY, RETENTION_NOTICE_RECIPIENTS, RETENTION_SETTINGS_URL, RETENTION_RECIPIENTS_URL, RETENTION_RECIPIENTS_SECRET } = process.env;
const fromPortal = Boolean(RETENTION_RECIPIENTS_URL);
const missing = Object.entries({
  DATABASE_URL_RETENTION, NOTIFICATIONS_URL, NOTIFICATIONS_API_KEY, RETENTION_SETTINGS_URL,
  ...(fromPortal ? { RETENTION_RECIPIENTS_SECRET } : { RETENTION_NOTICE_RECIPIENTS }),
}).filter(([, value]) => !value).map(([name]) => name);
if (missing.length) throw new Error(`Missing configuration: ${missing.join(', ')}`);
const recipients = fromPortal ? await portalRecipients(RETENTION_RECIPIENTS_URL!, RETENTION_RECIPIENTS_SECRET!) : listedRecipients(RETENTION_NOTICE_RECIPIENTS!);
const pool = new Pool({ connectionString: DATABASE_URL_RETENTION });
try {
  const outcome = await runRetention(pool, {
    notifier: httpNotifier(NOTIFICATIONS_URL!, NOTIFICATIONS_API_KEY!),
    recipients,
    settingsUrl: RETENTION_SETTINGS_URL!,
  });
  // Counts and the cycle only: no recipient addresses in logs.
  console.log(JSON.stringify(outcome));
  if (outcome.action === 'notice_failed') process.exitCode = 1;
} finally { await pool.end(); }
