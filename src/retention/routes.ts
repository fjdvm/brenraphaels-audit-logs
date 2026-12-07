import type { Express, RequestHandler, Response } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod';
import { drizzle } from 'drizzle-orm/node-postgres';
import { and, desc, eq, inArray, or, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { archives, events, runs } from '../db/schema.ts';
import { utc } from '../audit-events/admin-events.ts';
import { countPurgeable, coveringArchive, databaseNow, purge, readArchiveBatch, recordRetentionEvent } from './purge.ts';
import { beforeForMonths, currentCycle, PRESET_MONTHS, upcomingCycle, type Cycle } from './schedule.ts';

const BATCH = 1000;
const timestamp = z.iso.datetime({ offset: true }).refine(value => Date.parse(value) <= Date.now(), 'must not be in the future');
const text = z.string().min(1).max(200);
const requester = { requested_by_id: text, requested_by_name: text };
const months = z.coerce.number().pipe(z.union(PRESET_MONTHS.map(n => z.literal(n)) as [z.ZodLiteral<1>, z.ZodLiteral<3>, z.ZodLiteral<6>]));
const previewSchema = z.union([
  z.object({ older_than_months: months }).strict(),
  z.object({ before: timestamp }).strict(),
]);
const archiveSchema = z.object({ before: timestamp, ...requester }).strict();
const purgeSchema = z.object({ before: timestamp, archive_id: z.uuid(), older_than_months: months.nullish(), ...requester }).strict();

const allow = (...scopes: string[]): RequestHandler => (_req, res, next) => {
  if (!scopes.includes(res.locals.scope)) { res.status(403).json({ error: `Key scope ${scopes.join(' or ')} required` }); return; }
  next();
};
const reader = allow('read:admin', 'manage:retention');

async function writeChunk(res: Response, chunk: string) {
  if (!res.write(chunk)) await new Promise<void>(resolve => { res.once('drain', resolve); res.once('close', resolve); });
}

/** Retention routes (ADR-0006). Deletion needs `retentionPool`, the audit_retention connection; without it, it returns 503. */
export function registerRetention(app: Express, pool: Pool, retentionPool?: Pool) {
  const db = drizzle(pool);

  const purgedAt = async (cycle: Cycle) => (await db.select({ completed_at: runs.completed_at }).from(runs)
    .where(and(eq(runs.cycle_end, cycle.end), eq(runs.stage, 'purge'))))[0]?.completed_at ?? null;

  app.get('/retention', reader, async (_req, res) => {
    const clock = new Date();
    const now = await databaseNow(db);
    // A cycle past its deletion date that still holds events is waiting for a download (ADR-0007), so it stays shown.
    const ended = currentCycle(clock);
    const held = clock >= ended.deletionAt && !await purgedAt(ended) && await countPurgeable(db, ended.end.toISOString(), now) > 0;
    const cycle = held ? ended : upcomingCycle(clock);
    const [latest] = await db.select({
      id: archives.id, before: utc(archives.before), recorded_through: utc(archives.recorded_through), event_count: archives.event_count,
      requested_by_name: archives.requested_by_name, completed_at: utc(archives.completed_at),
    }).from(archives).orderBy(desc(archives.completed_at)).limit(1);
    const done = await db.select({ stage: runs.stage, completed_at: runs.completed_at }).from(runs).where(eq(runs.cycle_end, cycle.end));
    const sentAt = (stage: string) => done.find(run => run.stage === stage)?.completed_at?.toISOString() ?? null;
    const history = await db.select({
      occurred_at: utc(events.occurred_at), action: events.action, outcome: events.outcome,
      actor_display_name: events.actor_display_name, description: events.description,
    }).from(events).where(and(eq(events.source, 'Authentication'), or(
      inArray(events.action, ['audit_log.purged', 'audit_log.deletion_notice_sent']),
      and(eq(events.action, 'audit_log.exported'), sql`${events.metadata}->>'purpose' = 'retention_archive'`),
    ))).orderBy(desc(events.occurred_at)).limit(10);
    const archived = (await coveringArchive(db, cycle.end.toISOString())) !== null;
    res.json({
      cycle: {
        label: cycle.label, start: cycle.start.toISOString(), end: cycle.end.toISOString(), deletion_at: cycle.deletionAt.toISOString(),
        notice_7d_at: cycle.notice7At.toISOString(), notice_3d_at: cycle.notice3At.toISOString(),
        notice_7d_sent_at: sentAt('notice_7d'), notice_3d_sent_at: sentAt('notice_3d'), deleted_at: sentAt('purge'),
        event_count: await countPurgeable(db, cycle.end.toISOString(), now),
        // due: downloaded and past its deletion date, so the next daily run deletes it.
        status: !held ? 'scheduled' : archived ? 'due' : 'waiting_for_download',
        downloadable: clock >= cycle.end, archived,
      },
      presets: PRESET_MONTHS, latest_archive: latest ?? null, history,
    });
  });

  app.get('/retention/preview', reader, async (req, res) => {
    const parsed = previewSchema.safeParse(req.query);
    if (!parsed.success) { res.status(400).json({ error: 'Provide exactly one of older_than_months (1, 3 or 6) or before (ISO 8601 with a timezone, not in the future)', details: parsed.error.issues }); return; }
    const olderThan = 'older_than_months' in parsed.data ? parsed.data.older_than_months : null;
    const before = olderThan ? beforeForMonths(new Date(), olderThan).toISOString() : (parsed.data as { before: string }).before;
    res.json({ before, older_than_months: olderThan, event_count: await countPurgeable(db, before, await databaseNow(db)) });
  });

  // The "save these logs first" download. The Archive is recorded only after the last byte is written.
  app.get('/retention/archive', reader, async (req, res) => {
    const parsed = archiveSchema.safeParse(req.query);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid archive request: before, requested_by_id and requested_by_name are required', details: parsed.error.issues }); return; }
    const { before, requested_by_id, requested_by_name } = parsed.data;
    const recordedThrough = await databaseNow(db);
    const total = await countPurgeable(db, before, recordedThrough);
    const id = randomUUID();
    await recordRetentionEvent(db, {
      action: 'audit_log.exported', outcome: 'success', actor: { type: 'user', id: requested_by_id, display_name: requested_by_name },
      description: `${requested_by_name} saved ${total} audit events older than ${before} as JSON before deletion.`,
      metadata: { format: 'json', purpose: 'retention_archive', archive_id: id, row_count: total, before },
    });
    try {
      res.status(200).set({
        'Content-Type': 'application/json; charset=utf-8', 'X-Archive-Id': id,
        'Content-Disposition': `attachment; filename="audit-events-before-${before.slice(0, 10)}.json"`,
      });
      await writeChunk(res, `{"archive":${JSON.stringify({ id, before, recorded_through: recordedThrough, event_count: total })},"events":[`);
      let sent = 0;
      let after: Awaited<ReturnType<typeof readArchiveBatch>>[number] | undefined;
      while (!res.destroyed) {
        const rows = await readArchiveBatch(db, before, recordedThrough, BATCH, after);
        for (const row of rows) await writeChunk(res, `${sent++ ? ',' : ''}${JSON.stringify(row)}`);
        after = rows.at(-1);
        if (rows.length < BATCH) break;
      }
      if (res.destroyed) return;
      await db.insert(archives).values({
        id, before: sql`${before}::timestamptz`, recorded_through: sql`${recordedThrough}::timestamptz`,
        event_count: sent, requested_by_id, requested_by_name,
      });
      res.end(']}');
    } catch (error) {
      // A cut-short file must not look complete, and no Archive is recorded for it.
      res.destroy(error instanceof Error ? error : undefined);
    }
  });

  app.post('/retention/purge', allow('manage:retention'), async (req, res) => {
    if (!retentionPool) { res.status(503).json({ error: 'Deletion is not configured on this deployment (DATABASE_URL_RETENTION)' }); return; }
    const parsed = purgeSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid deletion request: before, archive_id, requested_by_id and requested_by_name are required', details: parsed.error.issues }); return; }
    const { before, archive_id, older_than_months, requested_by_id, requested_by_name } = parsed.data;
    const [archive] = await db.select({ before: archives.before, recorded_through: sql<string>`${archives.recorded_through}::text` })
      .from(archives).where(eq(archives.id, archive_id));
    if (!archive) { res.status(409).json({ error: 'Save the audit events as JSON first: no completed archive has this archive_id' }); return; }
    if (archive.before.getTime() < Date.parse(before)) {
      res.status(409).json({ error: 'The archive does not cover this range: download a new one for this date', archive_before: archive.before.toISOString() }); return;
    }
    const deleted = await purge(drizzle(retentionPool), {
      before, recordedThrough: archive.recorded_through, mode: 'manual', archiveId: archive_id, olderThanMonths: older_than_months ?? null,
      actor: { type: 'user', id: requested_by_id, display_name: requested_by_name },
    });
    res.json({ deleted_count: deleted, before, archive_id });
  });
}
