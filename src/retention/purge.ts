import { drizzle } from 'drizzle-orm/node-postgres';
import { and, desc, eq, inArray, not, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { archives, events } from '../db/schema.ts';
import { listFields } from '../audit-events/admin-events.ts';

type Db = ReturnType<typeof drizzle>;
export type Identity = { type: string; id: string; display_name: string };
export const RETENTION_ACTOR: Identity = { type: 'system', id: 'audit-retention', display_name: 'Audit log retention' };
const AUDIT_LOG_TARGET = { target_type: 'audit_log', target_id: 'audit-events', target_display_name: 'Audit log' };
const BATCH = 5000;

/**
 * Exactly what a deletion with this `before` removes, and so exactly what its Archive holds (ADR-0006).
 * Both bounds are strings cast to timestamptz so Postgres microseconds survive. The record of earlier
 * deletions is never itself deleted.
 */
export const purgeable = (before: string, recordedThrough: string) => and(
  sql`${events.occurred_at} < ${before}::timestamptz`,
  sql`${events.recorded_at} <= ${recordedThrough}::timestamptz`,
  not(and(eq(events.source, 'Authentication'), eq(events.action, 'audit_log.purged'))!),
)!;

/** The database clock as text, so a later comparison keeps its microseconds. */
export async function databaseNow(db: Db): Promise<string> {
  const { rows: [clock] } = await db.execute<{ now: string }>(sql`SELECT now()::text AS now`);
  return clock!.now;
}

export async function countPurgeable(db: Db, before: string, recordedThrough: string): Promise<number> {
  const [row] = await db.select({ total: sql<number>`count(*)::int` }).from(events).where(purgeable(before, recordedThrough));
  return row?.total ?? 0;
}

// An Archive is the long-term copy, so unlike the list it carries metadata and request ids too.
export const archiveFields = { ...listFields, metadata: events.metadata, request_id: events.request_id, idempotency_key: events.idempotency_key };
type Cursor = { occurred_at: string; recorded_at: string; id: string };
export function readArchiveBatch(db: Db, before: string, recordedThrough: string, take: number, after?: Cursor) {
  return db.select(archiveFields).from(events)
    .where(and(purgeable(before, recordedThrough), after && sql`(${events.occurred_at}, ${events.recorded_at}, ${events.id}) < (${after.occurred_at}::timestamptz, ${after.recorded_at}::timestamptz, ${after.id}::uuid)`))
    .orderBy(desc(events.occurred_at), desc(events.recorded_at), desc(events.id)).limit(take);
}

export async function recordRetentionEvent(db: Db, event: {
  action: 'audit_log.purged' | 'audit_log.deletion_notice_sent' | 'audit_log.exported';
  outcome: 'success' | 'failure'; actor: Identity; description: string; metadata: Record<string, unknown>;
}) {
  await db.insert(events).values({
    id: randomUUID(), source: 'Authentication', action: event.action, outcome: event.outcome,
    actor_type: event.actor.type, actor_id: event.actor.id, actor_display_name: event.actor.display_name,
    ...AUDIT_LOG_TARGET, description: event.description, occurred_at: sql`now()`, metadata: event.metadata,
  });
}

export type PurgeRequest = {
  before: string; recordedThrough: string; actor: Identity;
  mode: 'manual' | 'automatic'; archiveId: string | null; olderThanMonths?: number | null;
};

/**
 * Deletes in batches under the audit_retention role, then records one `audit_log.purged` event with counts only.
 * A failure partway records what was deleted so far with outcome failure, and rethrows.
 */
export async function purge(db: Db, request: PurgeRequest): Promise<number> {
  let deleted = 0;
  const metadata = () => ({
    mode: request.mode, before: request.before, recorded_through: request.recordedThrough, deleted_count: deleted,
    archive_id: request.archiveId, archived: request.archiveId !== null, older_than_months: request.olderThanMonths ?? null,
  });
  try {
    for (;;) {
      const batch = db.select({ id: events.id }).from(events).where(purgeable(request.before, request.recordedThrough)).limit(BATCH);
      const result = await db.delete(events).where(inArray(events.id, batch));
      deleted += result.rowCount ?? 0;
      if ((result.rowCount ?? 0) < BATCH) break;
    }
  } catch (error) {
    await recordRetentionEvent(db, {
      action: 'audit_log.purged', outcome: 'failure', actor: request.actor, metadata: metadata(),
      description: `${request.actor.display_name} started deleting audit events older than ${request.before}; it failed after ${deleted}.`,
    }).catch(() => undefined);
    throw error;
  }
  await recordRetentionEvent(db, {
    action: 'audit_log.purged', outcome: 'success', actor: request.actor, metadata: metadata(),
    description: `${request.actor.display_name} deleted ${deleted} audit events older than ${request.before}${request.archiveId ? ' after saving them as JSON' : ''}.`,
  });
  return deleted;
}

/**
 * The latest completed Archive that holds everything a deletion with this `before` removes, or null.
 * Automatic deletion waits for one (ADR-0007) and then deletes only what it holds.
 */
export async function coveringArchive(db: Db, before: string): Promise<{ id: string; recorded_through: string } | null> {
  const [archive] = await db.select({ id: archives.id, recorded_through: sql<string>`${archives.recorded_through}::text` }).from(archives)
    .where(sql`${archives.before} >= ${before}::timestamptz`).orderBy(desc(archives.completed_at)).limit(1);
  return archive ?? null;
}
