import type { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { and, desc, eq, isNotNull, inArray, sql } from 'drizzle-orm';
import { createHash } from 'node:crypto';
import { events, runs } from '../../db/schema.ts';
import { countPurgeable, coveringArchive, databaseNow, purge, recordRetentionEvent, RETENTION_ACTOR } from '../../retention/purge.ts';
import { currentCycle, cycleLastDay, DAY_MS, LATE_NOTICE_DAYS, phtDate, stageAt, type Cycle, type Stage } from '../../retention/schedule.ts';
import type { Notifier } from '../../retention/notifier.ts';

type Db = ReturnType<typeof drizzle>;
/** A Deletion notice before the deletion date, or the overdue reminder while deletion waits for a download. */
export type NoticeStage = 'notice_7d' | 'notice_3d' | 'overdue';
/** While nobody has downloaded the cycle, the overdue reminder goes out at most this often. */
export const OVERDUE_EVERY_DAYS = 3;

export type RetentionOptions = {
  notifier: Notifier; recipients: string[]; settingsUrl: string;
  /** Injected for tests; schedule decisions and ledger times use it. Deletion bounds always use the database clock. */
  now?: Date;
};
export type RetentionOutcome =
  | { action: 'nothing_to_delete' | 'already_done' | 'waiting_for_notice' | 'waiting_for_download'; cycle: string }
  | { action: 'notice_sent'; cycle: string; stage: NoticeStage; sent: number; failed: number }
  | { action: 'notice_failed'; cycle: string; stage: NoticeStage }
  | { action: 'purged'; cycle: string; deleted: number };

/** Inserts the ledger row for this cycle and stage; false when another run already holds it. */
async function claim(db: Db, cycle: Cycle, stage: Stage, now: Date) {
  const claimed = await db.insert(runs).values({ cycle_end: cycle.end, stage, claimed_at: now }).onConflictDoNothing().returning({ stage: runs.stage });
  return claimed.length === 1;
}
const release = (db: Db, cycle: Cycle, stage: Stage) => db.delete(runs).where(and(eq(runs.cycle_end, cycle.end), eq(runs.stage, stage)));

const ONLY_AFTER_DOWNLOAD = 'They are deleted only after an Admin, the CEO or a VP has downloaded them, and deleted audit logs cannot be recovered.';

export function emailFor(cycle: Cycle, stage: NoticeStage, count: number, settingsUrl: string) {
  const link = new URL(settingsUrl);
  link.searchParams.set('cycle', cycle.label);
  const logs = `The audit logs up to ${cycleLastDay(cycle)} (${count.toLocaleString('en-US')} events)`;
  const button = { label: 'Download audit logs', link: link.toString() };
  if (stage === 'overdue') {
    return {
      title: 'Audit logs are waiting to be downloaded before deletion',
      body: [
        'Hello,',
        `${logs} were due for deletion on ${phtDate(cycle.deletionAt)}, but nobody has downloaded them yet, so they are kept for now.`,
        `Please open the Audit log retention settings and download them as a JSON file. ${ONLY_AFTER_DOWNLOAD}`,
      ].join('\n\n'),
      button,
    };
  }
  const days = stage === 'notice_7d' ? '7 days' : 'a few days';
  return {
    title: `Audit logs will be deleted on ${phtDate(cycle.deletionAt)}`,
    body: [
      'Hello,',
      `${logs} are due for automatic deletion in ${days}, on ${phtDate(cycle.deletionAt)} at 12:00 AM Philippine time.`,
      `Please open the Audit log retention settings and download them as a JSON file before then. ${ONLY_AFTER_DOWNLOAD}`,
    ].join('\n\n'),
    button,
  };
}

/** Emails every recipient and records one `audit_log.deletion_notice_sent` event with counts only. */
async function deliver(db: Db, cycle: Cycle, stage: NoticeStage, count: number, options: RetentionOptions, now: Date) {
  const email = emailFor(cycle, stage, count, options.settingsUrl);
  // A reminder repeats, so its key carries the day; a notice is sent once per cycle.
  const occasion = stage === 'overdue' ? `overdue-${now.toISOString().slice(0, 10)}` : stage;
  let sent = 0;
  for (const to of options.recipients) {
    // Hashing keeps the address out of the key while staying stable across retried runs.
    const recipient = createHash('sha256').update(to.toLowerCase()).digest('hex').slice(0, 16);
    if (await options.notifier.send({ to, ...email, idempotencyKey: `audit-retention:${cycle.label}:${occasion}:${recipient}` })) sent++;
  }
  const failed = options.recipients.length - sent;
  await recordRetentionEvent(db, {
    action: 'audit_log.deletion_notice_sent', outcome: sent ? 'success' : 'failure', actor: RETENTION_ACTOR,
    description: stage === 'overdue'
      ? `Audit log retention reminded ${sent} of ${options.recipients.length} recipients that ${count} audit events are waiting to be downloaded before deletion.`
      : `Audit log retention emailed ${sent} of ${options.recipients.length} recipients that ${count} audit events will be deleted on ${phtDate(cycle.deletionAt)}.`,
    metadata: {
      stage, cycle: cycle.label, deletion_at: cycle.deletionAt.toISOString(), event_count: count,
      recipient_count: options.recipients.length, failed_count: failed, sent_at: now.toISOString(),
    },
  });
  return { sent, failed };
}

async function sendNotice(db: Db, cycle: Cycle, stage: 'notice_7d' | 'notice_3d', count: number, options: RetentionOptions, now: Date): Promise<RetentionOutcome> {
  if (!await claim(db, cycle, stage, now)) return { action: 'already_done', cycle: cycle.label };
  const { sent, failed } = await deliver(db, cycle, stage, count, options, now);
  // With nobody told, give the stage back so the next run tries again.
  if (!sent) { await release(db, cycle, stage); return { action: 'notice_failed', cycle: cycle.label, stage }; }
  await db.update(runs).set({ completed_at: now }).where(and(eq(runs.cycle_end, cycle.end), eq(runs.stage, stage)));
  return { action: 'notice_sent', cycle: cycle.label, stage, sent, failed };
}

/** When the last overdue reminder that reached someone went out for this cycle; the recorded events are its ledger. */
async function lastReminder(db: Db, cycle: Cycle, now: Date): Promise<Date | null> {
  const sentAt = sql<string>`${events.metadata}->>'sent_at'`;
  const [last] = await db.select({ sentAt }).from(events).where(and(
    eq(events.source, 'Authentication'), eq(events.action, 'audit_log.deletion_notice_sent'), eq(events.outcome, 'success'),
    sql`${events.metadata}->>'stage' = 'overdue'`, sql`${events.metadata}->>'cycle' = ${cycle.label}`,
    sql`(${sentAt})::timestamptz <= ${now.toISOString()}::timestamptz`,
  )).orderBy(desc(sentAt)).limit(1);
  return last?.sentAt ? new Date(last.sentAt) : null;
}

async function remindOverdue(db: Db, cycle: Cycle, count: number, options: RetentionOptions, now: Date): Promise<RetentionOutcome> {
  const last = await lastReminder(db, cycle, now);
  if (last && now.getTime() - last.getTime() < OVERDUE_EVERY_DAYS * DAY_MS) return { action: 'waiting_for_download', cycle: cycle.label };
  const { sent, failed } = await deliver(db, cycle, 'overdue', count, options, now);
  if (!sent) return { action: 'notice_failed', cycle: cycle.label, stage: 'overdue' };
  return { action: 'notice_sent', cycle: cycle.label, stage: 'overdue', sent, failed };
}

/**
 * One daily step of automatic retention (ADR-0006, ADR-0007), under the audit_retention role. Sends the 7-day notice
 * when a cycle ends, the 3-day notice 3 days before deletion, and from the deletion date deletes the cycle, but only
 * once a notice went out at least 3 days earlier and someone has downloaded an Archive covering it. Until then it
 * reminds every 3 days. A cycle still waiting when the next one ends is carried into it, since every deletion takes
 * everything older than its cycle's end. Repeats are harmless.
 */
export async function runRetention(pool: Pool, options: RetentionOptions): Promise<RetentionOutcome> {
  if (!options.recipients.length) throw new Error('There are no recipients for Deletion notices');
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

  const archive = await coveringArchive(db, cycle.end.toISOString());
  if (!archive) return remindOverdue(db, cycle, count, options, now);

  if (!await claim(db, cycle, 'purge', now)) return { action: 'already_done', cycle: cycle.label };
  try {
    // Only what the Archive holds: events recorded after it was cut wait for a later deletion.
    const deleted = await purge(db, { before: cycle.end.toISOString(), recordedThrough: archive.recorded_through, actor: RETENTION_ACTOR, mode: 'automatic', archiveId: archive.id });
    await db.update(runs).set({ completed_at: now, deleted_count: deleted }).where(and(eq(runs.cycle_end, cycle.end), eq(runs.stage, 'purge')));
    return { action: 'purged', cycle: cycle.label, deleted };
  } catch (error) {
    await release(db, cycle, 'purge');
    throw error;
  }
}
