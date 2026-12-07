import { Pool } from 'pg';
import { runRetention } from '../src/jobs/retention/run-retention.ts';
import { httpNotifier } from '../src/retention/notifier.ts';
// The daily automatic retention step (ADR-0006), run by .github/workflows/retention.yml.
const { DATABASE_URL_RETENTION, NOTIFICATIONS_URL, NOTIFICATIONS_API_KEY, RETENTION_NOTICE_RECIPIENTS, RETENTION_SETTINGS_URL } = process.env;
const missing = Object.entries({ DATABASE_URL_RETENTION, NOTIFICATIONS_URL, NOTIFICATIONS_API_KEY, RETENTION_NOTICE_RECIPIENTS, RETENTION_SETTINGS_URL })
  .filter(([, value]) => !value).map(([name]) => name);
if (missing.length) throw new Error(`Missing configuration: ${missing.join(', ')}`);
const pool = new Pool({ connectionString: DATABASE_URL_RETENTION });
try {
  const outcome = await runRetention(pool, {
    notifier: httpNotifier(NOTIFICATIONS_URL!, NOTIFICATIONS_API_KEY!),
    recipients: RETENTION_NOTICE_RECIPIENTS!.split(',').map(address => address.trim()).filter(Boolean),
    settingsUrl: RETENTION_SETTINGS_URL!,
  });
  // Counts and the cycle only: no recipient addresses in logs.
  console.log(JSON.stringify(outcome));
  if (outcome.action === 'notice_failed') process.exitCode = 1;
} finally { await pool.end(); }
