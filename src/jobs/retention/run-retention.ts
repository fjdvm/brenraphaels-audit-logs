import type { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { and, eq, isNotNull, inArray } from 'drizzle-orm';
import { createHash } from 'node:crypto';
import { runs } from '../../db/schema.ts';
import { countPurgeable, databaseNow, purge, recordRetentionEvent, RETENTION_ACTOR } from '../../retention/purge.ts';
import { currentCycle, cycleRange, DAY_MS, LATE_NOTICE_DAYS, phtDate, stageAt, type Cycle, type Stage } from '../../retention/schedule.ts';
import type { Notifier } from '../../retention/notifier.ts';

type Db = ReturnType<typeof drizzle>;
export type RetentionOptions = {
  notifier: Notifier; recipients: string[]; settingsUrl: string;
  /** Injected for tests; schedule decisions and ledger times use it. Deletion bounds always use the database clock. */
  now?: Date;
};
export type RetentionOutcome =
  | { action: 'nothing_to_delete' | 'already_done' | 'waiting_for_notice'; cycle: string }
  | { action: 'notice_sent'; cycle: string; stage: Stage; sent: number; failed: number }
  | { action: 'notice_failed'; cycle: string; stage: Stage }
  | { action: 'purged'; cycle: string; deleted: number };

/** Inserts the ledger row for this cycle and stage; false when another run already holds it. */
async function claim(db: Db, cycle: Cycle, stage: Stage, now: Date) {
  const claimed = await db.insert(runs).values({ cycle_end: cycle.end, stage, claimed_at: now }).onConflictDoNothing().returning({ stage: runs.stage });
  return claimed.length === 1;
}
const release = (db: Db, cycle: Cycle, stage: Stage) => db.delete(runs).where(and(eq(runs.cycle_end, cycle.end), eq(runs.stage, stage)));

function noticeFor(cycle: Cycle, stage: 'notice_7d' | 'notice_3d', count: number, settingsUrl: string) {
  const days = stage === 'notice_7d' ? '7 days' : 'a few days';
  const link = new URL(settingsUrl);
  link.searchParams.set('cycle', cycle.label);
  return {
    title: `Audit logs will be deleted on ${phtDate(cycle.deletionAt)}`,
    body: [
      'Hello,',
      `The audit logs from ${cycleRange(cycle)} (${count.toLocaleString('en-US')} events) will be deleted automatically in ${days}, on ${phtDate(cycle.deletionAt)} at 12:00 AM Philippine time.`,
      'Please open the Audit log retention settings and download them as a JSON file before then. Deleted audit logs cannot be recovered.',
    ].join('\n\n'),
    button: { label: 'Download audit logs', link: link.toString() },
  };
}

async function sendNotice(db: Db, cycle: Cycle, stage: 'notice_7d' | 'notice_3d', count: number, options: RetentionOptions, now: Date): Promise<RetentionOutcome> {
  if (!await claim(db, cycle, stage, now)) return { action: 'already_done', cycle: cycle.label };
  const email = noticeFor(cycle, stage, count, options.settingsUrl);
  let sent = 0;
  for (const to of options.recipients) {
    // Hashing keeps the address out of the key while staying stable across retried runs.
    const recipient = createHash('sha256').update(to.toLowerCase()).digest('hex').slice(0, 16);
    if (await options.notifier.send({ to, ...email, idempotencyKey: `audit-retention:${cycle.label}:${stage}:${recipient}` })) sent++;
  }
  const failed = options.recipients.length - sent;
  await recordRetentionEvent(db, {
    action: 'audit_log.deletion_notice_sent', outcome: sent ? 'success' : 'failure', actor: RETENTION_ACTOR,
    description: `Audit log retention emailed ${sent} of ${options.recipients.length} recipients that ${count} audit events will be deleted on ${phtDate(cycle.deletionAt)}.`,
    metadata: { stage, cycle: cycle.label, deletion_at: cycle.deletionAt.toISOString(), event_count: count, recipient_count: options.recipients.length, failed_count: failed },
  });
  // With nobody told, give the stage back so the next run tries again.
  if (!sent) { await release(db, cycle, stage); return { action: 'notice_failed', cycle: cycle.label, stage }; }
  await db.update(runs).set({ completed_at: now }).where(and(eq(runs.cycle_end, cycle.end), eq(runs.stage, stage)));
  return { action: 'notice_sent', cycle: cycle.label, stage, sent, failed };
}

/**
 * One daily step of automatic retention (ADR-0006), under the audit_retention role. Sends the 7-day notice when a
 * cycle ends, the 3-day notice 3 days before deletion, and deletes on the deletion date, but only once a notice
 * went out at least 3 days earlier; a missed notice window sends the 3-day notice instead. Repeats are harmless.
 */
export async function runRetention(pool: Pool, options: RetentionOptions): Promise<RetentionOutcome> {
  if (!options.recipients.length) throw new Error('RETENTION_NOTICE_RECIPIENTS has no email addresses');
  const db = drizzle(pool);
  const now = options.now ?? new Date();
  const cycle = currentCycle(now);
  const recordedThrough = await databaseNow(db);
  const count = await countPurgeable(db, cycle.end.toISOString(), recordedThrough);
  const stage = stageAt(cycle, now);

  if (stage !== 'purge') {
    if (!count) return { action: 'nothing_to_delete', cycle: cycle.label };
    return sendNotice(db, cycle, stage, count, options, now);
  }
  const [done] = await db.select({ stage: runs.stage }).from(runs).where(and(eq(runs.cycle_end, cycle.end), eq(runs.stage, 'purge')));
  if (done) return { action: 'already_done', cycle: cycle.label };
  if (!count) return { action: 'nothing_to_delete', cycle: cycle.label };

  const notices = await db.select({ completed_at: runs.completed_at }).from(runs)
    .where(and(eq(runs.cycle_end, cycle.end), inArray(runs.stage, ['notice_7d', 'notice_3d']), isNotNull(runs.completed_at)));
  if (!notices.length) return sendNotice(db, cycle, 'notice_3d', count, options, now);
  const earliest = Math.min(...notices.map(notice => notice.completed_at!.getTime()));
  if (now.getTime() - earliest < LATE_NOTICE_DAYS * DAY_MS) return { action: 'waiting_for_notice', cycle: cycle.label };

  if (!await claim(db, cycle, 'purge', now)) return { action: 'already_done', cycle: cycle.label };
  try {
    const deleted = await purge(db, { before: cycle.end.toISOString(), recordedThrough, actor: RETENTION_ACTOR, mode: 'automatic', archiveId: null });
    await db.update(runs).set({ completed_at: now, deleted_count: deleted }).where(and(eq(runs.cycle_end, cycle.end), eq(runs.stage, 'purge')));
    return { action: 'purged', cycle: cycle.label, deleted };
  } catch (error) {
    await release(db, cycle, 'purge');
    throw error;
  }
}
