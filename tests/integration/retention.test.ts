import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import request from 'supertest';
import { Pool } from 'pg';
import { randomUUID } from 'node:crypto';
import { drizzle } from 'drizzle-orm/node-postgres';
import { lt, sql } from 'drizzle-orm';
import { createApp } from '../../src/http/app.ts';
import { createKey } from '../../src/api-keys/keys.ts';
import { archives, events, runs } from '../../src/db/schema.ts';
import { runRetention } from '../../src/jobs/retention/run-retention.ts';
import { beforeForMonths, DAY_MS } from '../../src/retention/schedule.ts';
import type { NoticeEmail, Notifier } from '../../src/retention/notifier.ts';

// Every event here occurred before 1999, and every deletion stops there, so a shared database's real history is never touched.
const owner = new Pool({ connectionString: process.env.TEST_DATABASE_URL });
const runtime = new Pool({ connectionString: process.env.TEST_DATABASE_URL_RUNTIME });
// Same fallback as the anonymization test: owners that can SET ROLE stand in for the real login.
const retention = process.env.TEST_DATABASE_URL_RETENTION
  ? new Pool({ connectionString: process.env.TEST_DATABASE_URL_RETENTION })
  : new Pool({ connectionString: process.env.TEST_DATABASE_URL, max: 1 }).on('connect', client => { client.query('SET ROLE audit_retention').catch(error => { throw new Error(`Cannot SET ROLE audit_retention; set TEST_DATABASE_URL_RETENTION: ${error.message}`); }); });
const app = createApp(runtime, { rateLimitPerSecond: 1000, retentionPool: retention });
const run = randomUUID();
const staff = { type: 'user', id: `admin-${run}`, display_name: 'Ada Admin' };
const requester = { requested_by_id: staff.id, requested_by_name: staff.display_name };
let writeKey: string, adminKey: string, manageKey: string;

const write = async (occurred_at: string, overrides: object = {}) => {
  const res = await request(app).post('/events').auth(writeKey, { type: 'bearer' }).send({
    source: 'Authentication', action: 'user.login', outcome: 'success', actor: staff, subject: staff,
    target: { type: 'session', id: `s-${run}`, display_name: 'Portal session' }, description: 'Ada signed in.', occurred_at, ...overrides,
  });
  expect(res.status).toBe(201);
  return res.body.id as string;
};
const exists = async (id: string) => (await request(app).get(`/events/${id}`).auth(adminKey, { type: 'bearer' })).status === 200;
const download = async (before: string) => {
  const res = await request(app).get('/retention/archive').query({ before, ...requester }).auth(adminKey, { type: 'bearer' })
    .buffer(true).parse((response, done) => { let body = ''; response.on('data', chunk => { body += chunk; }); response.on('end', () => done(null, body)); });
  expect(res.status).toBe(200);
  return { id: res.headers['x-archive-id'] as string, body: JSON.parse(res.body as string) };
};
const deleteWith = (key: string, body: object) => request(app).post('/retention/purge').auth(key, { type: 'bearer' }).send(body);

beforeAll(async () => {
  writeKey = await createKey(owner, 'write:Authentication');
  adminKey = await createKey(owner, 'read:admin');
  manageKey = await createKey(owner, 'manage:retention');
  // Leftovers from an earlier run on a reused database would skew the counts below.
  await drizzle(owner).delete(events).where(lt(events.occurred_at, sql`'1999-01-01T00:00:00Z'::timestamptz`));
  await drizzle(owner).delete(runs).where(lt(runs.cycle_end, sql`'1999-01-01T00:00:00Z'::timestamptz`));
  // An Archive left by an earlier run would let automatic deletion go ahead without this run's download.
  await drizzle(owner).delete(archives).where(lt(archives.before, sql`'1999-01-02T00:00:00Z'::timestamptz`));
});
afterAll(async () => { await Promise.all([owner.end(), runtime.end(), retention.end()]); });

describe('Manual deletion', () => {
  test('previews, requires a saved archive, then deletes only what the archive holds', async () => {
    const oldA = await write('1995-01-01T00:00:00Z');
    const oldB = await write('1995-03-01T00:00:00Z');
    const young = await write('1996-06-01T00:00:00Z');
    const keptRecord = await write('1994-01-01T00:00:00Z', { action: 'audit_log.purged', description: 'An earlier deletion.' });
    const before = '1996-01-01T00:00:00.000Z';

    const preview = await request(app).get('/retention/preview').query({ before }).auth(adminKey, { type: 'bearer' });
    expect(preview.body).toEqual({ before, older_than_months: null, event_count: 2 });

    expect((await deleteWith(manageKey, { before, archive_id: randomUUID(), ...requester })).status).toBe(409);
    expect((await deleteWith(adminKey, { before, archive_id: randomUUID(), ...requester })).status).toBe(403);

    const archive = await download(before);
    expect(archive.body.archive).toMatchObject({ id: archive.id, before, event_count: 2 });
    expect(archive.body.events.map((event: { id: string }) => event.id)).toEqual([oldB, oldA]);
    expect(archive.body.events[0]).toHaveProperty('metadata');

    // Recorded after the archive was cut, so it is not in the file and must survive.
    const late = await write('1995-06-01T00:00:00Z');

    const narrow = await download('1995-02-01T00:00:00.000Z');
    expect((await deleteWith(manageKey, { before, archive_id: narrow.id, ...requester })).status).toBe(409);

    const deleted = await deleteWith(manageKey, { before, archive_id: archive.id, older_than_months: 3, ...requester });
    expect(deleted.status).toBe(200);
    expect(deleted.body).toEqual({ deleted_count: 2, before, archive_id: archive.id });
    expect(await exists(oldA)).toBe(false);
    expect(await exists(oldB)).toBe(false);
    for (const id of [late, young, keptRecord]) expect(await exists(id)).toBe(true);

    const list = await request(app).get('/events').query({ action: 'audit_log.purged', actor_id: staff.id }).auth(adminKey, { type: 'bearer' });
    const record = await request(app).get(`/events/${list.body.events[0].id}`).auth(adminKey, { type: 'bearer' });
    expect(record.body).toMatchObject({ source: 'Authentication', outcome: 'success', actor: staff });
    expect(record.body.metadata).toMatchObject({ mode: 'manual', before, deleted_count: 2, archive_id: archive.id, archived: true, older_than_months: 3 });
  });

  test('resolves the dropdown and rejects other values', async () => {
    const res = await request(app).get('/retention/preview').query({ older_than_months: 3 }).auth(manageKey, { type: 'bearer' });
    expect(res.status).toBe(200);
    expect(Math.abs(Date.parse(res.body.before) - beforeForMonths(new Date(), 3).getTime())).toBeLessThan(DAY_MS);
    expect((await request(app).get('/retention/preview').query({ older_than_months: 2 }).auth(adminKey, { type: 'bearer' })).status).toBe(400);
    expect((await request(app).get('/retention/preview').auth(adminKey, { type: 'bearer' })).status).toBe(400);
  });

  test('is refused without the retention connection, and the routes need a key', async () => {
    const noDeletion = createApp(runtime, { rateLimitPerSecond: 1000 });
    const res = await request(noDeletion).post('/retention/purge').auth(manageKey, { type: 'bearer' }).send({ before: '1990-01-01T00:00:00Z', archive_id: randomUUID(), ...requester });
    expect(res.status).toBe(503);
    expect((await request(app).get('/retention')).status).toBe(401);
    expect((await request(app).get('/retention').auth(writeKey, { type: 'bearer' })).status).toBe(403);
  });

  test('shows the schedule for the settings page', async () => {
    const res = await request(app).get('/retention').auth(adminKey, { type: 'bearer' });
    expect(res.status).toBe(200);
    expect(res.body.cycle).toMatchObject({ label: expect.stringMatching(/^\d{4}-Q[1-4]$/), event_count: expect.any(Number) });
    expect(res.body.presets).toEqual([1, 3, 6]);
    expect(res.body.latest_archive).toMatchObject({ requested_by_name: staff.display_name });
    expect(['scheduled', 'waiting_for_download', 'due']).toContain(res.body.cycle.status);
    expect(res.body.cycle).toMatchObject({ downloadable: expect.any(Boolean), archived: expect.any(Boolean) });
    expect(res.body.history.map((entry: { action: string }) => entry.action)).toContain('audit_log.exported');
  });
});

describe('Automatic deletion', () => {
  const recipients = ['admin@example.com', 'ceo@example.com', 'vp@example.com'];
  const settingsUrl = 'https://portal.example/admin/settings/audit-logs';
  const notifier = (accept = true) => {
    const sent: NoticeEmail[] = [];
    return { sent, send: async (email: NoticeEmail) => { sent.push(email); return accept; } } satisfies Notifier & { sent: NoticeEmail[] };
  };
  const job = (now: string, outbox: Notifier) => runRetention(retention, { notifier: outbox, recipients, settingsUrl, now: new Date(now) });

  test('emails 7 and 3 days before, then deletes the cycle once someone has downloaded it', async () => {
    const inCycle = await write('1997-11-01T00:00:00Z');
    const nextCycle = await write('1998-02-01T00:00:00Z');
    const outbox = notifier();

    // 1997-Q4 ends 1998-01-01 00:00 PHT (1997-12-31T16:00Z) and is deleted on 1998-01-08.
    expect(await job('1997-12-31T17:00:00Z', outbox)).toMatchObject({ action: 'notice_sent', cycle: '1997-Q4', stage: 'notice_7d', sent: 3, failed: 0 });
    expect(outbox.sent[0]!.body).toContain('The audit logs up to December 31, 1997');
    expect(outbox.sent.map(email => email.to)).toEqual(recipients);
    expect(outbox.sent[0]!.button).toEqual({ label: 'Download audit logs', link: `${settingsUrl}?cycle=1997-Q4` });
    expect(outbox.sent[0]!.title).toBe('Audit logs will be deleted on January 8, 1998');
    expect(outbox.sent[0]!.idempotencyKey).toMatch(/^audit-retention:1997-Q4:notice_7d:[0-9a-f]{16}$/);
    expect(await job('1998-01-01T05:00:00Z', outbox)).toMatchObject({ action: 'already_done' });
    expect(outbox.sent).toHaveLength(3);

    expect(await job('1998-01-04T17:00:00Z', outbox)).toMatchObject({ action: 'notice_sent', stage: 'notice_3d' });
    expect(outbox.sent).toHaveLength(6);

    await download('1997-12-31T16:00:00.000Z');
    expect(await job('1998-01-07T17:00:00Z', outbox)).toMatchObject({ action: 'purged', cycle: '1997-Q4' });
    expect(await exists(inCycle)).toBe(false);
    expect(await exists(nextCycle)).toBe(true);
    expect(await job('1998-01-08T17:00:00Z', outbox)).toMatchObject({ action: 'already_done' });
  });

  test('never deletes without a notice at least 3 days earlier', async () => {
    const outbox = notifier();
    // 1998-Q1 was due for deletion on 1998-04-08, but no notice ever went out.
    expect(await job('1998-04-20T00:00:00Z', outbox)).toMatchObject({ action: 'notice_sent', cycle: '1998-Q1', stage: 'notice_3d' });
    expect(await job('1998-04-22T00:00:00Z', outbox)).toMatchObject({ action: 'waiting_for_notice' });
    await download('1998-03-31T16:00:00.000Z');
    expect(await job('1998-04-23T00:00:00Z', outbox)).toMatchObject({ action: 'purged', cycle: '1998-Q1' });
  });

  test('gives a notice back to the next run when no email could be queued', async () => {
    await write('1998-05-01T00:00:00Z');
    expect(await job('1998-06-30T17:00:00Z', notifier(false))).toMatchObject({ action: 'notice_failed', stage: 'notice_7d' });
    expect(await job('1998-06-30T18:00:00Z', notifier(true))).toMatchObject({ action: 'notice_sent', stage: 'notice_7d' });
  });

  test('waits for a download, reminding every 3 days, and carries a waiting cycle into the next one', async () => {
    const waiting = await write('1998-08-01T00:00:00Z');
    const outbox = notifier();

    // 1998-Q3 ends 1998-10-01 00:00 PHT and is due on 1998-10-08, but nobody downloads it.
    expect(await job('1998-09-30T17:00:00Z', outbox)).toMatchObject({ action: 'notice_sent', cycle: '1998-Q3', stage: 'notice_7d' });
    expect(await job('1998-10-07T17:00:00Z', outbox)).toMatchObject({ action: 'notice_sent', cycle: '1998-Q3', stage: 'overdue', sent: 3 });
    const reminder = outbox.sent.at(-1)!;
    expect(reminder.title).toBe('Audit logs are waiting to be downloaded before deletion');
    expect(reminder.button).toEqual({ label: 'Download audit logs', link: `${settingsUrl}?cycle=1998-Q3` });
    expect(reminder.idempotencyKey).toMatch(/^audit-retention:1998-Q3:overdue-1998-10-07:[0-9a-f]{16}$/);
    expect(await job('1998-10-08T17:00:00Z', outbox)).toMatchObject({ action: 'waiting_for_download' });
    expect(await job('1998-10-10T17:00:00Z', outbox)).toMatchObject({ action: 'notice_sent', stage: 'overdue' });
    expect(await exists(waiting)).toBe(true);

    // Still waiting when 1998-Q4 ends: its notices and deletion take the older events too.
    const later = await write('1998-11-01T00:00:00Z');
    expect(await job('1998-12-31T17:00:00Z', outbox)).toMatchObject({ action: 'notice_sent', cycle: '1998-Q4', stage: 'notice_7d' });
    expect(outbox.sent.at(-1)!.body).toContain('The audit logs up to December 31, 1998');
    expect(await job('1999-01-04T17:00:00Z', outbox)).toMatchObject({ action: 'notice_sent', stage: 'notice_3d' });

    // An Archive of only 1998-Q3 does not cover 1998-Q4.
    await download('1998-09-30T16:00:00.000Z');
    expect(await job('1999-01-07T17:00:00Z', outbox)).toMatchObject({ action: 'notice_sent', cycle: '1998-Q4', stage: 'overdue' });
    await download('1998-12-31T16:00:00.000Z');
    expect(await job('1999-01-08T17:00:00Z', outbox)).toMatchObject({ action: 'purged', cycle: '1998-Q4' });
    expect(await exists(waiting)).toBe(false);
    expect(await exists(later)).toBe(false);
  });
});
