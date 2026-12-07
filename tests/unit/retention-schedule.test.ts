import { describe, expect, test, vi } from 'vitest';
import { beforeForMonths, currentCycle, cycleEndingAt, cycleRange, phtDate, quarterStart, stageAt, upcomingCycle } from '../../src/retention/schedule.ts';
import { httpNotifier } from '../../src/retention/notifier.ts';
import { listedRecipients, portalRecipients } from '../../src/retention/recipients.ts';
import { emailFor } from '../../src/jobs/retention/run-retention.ts';

// 00:00 Philippine time is 16:00 UTC the day before.
const pht = (date: string) => new Date(`${date}T00:00:00+08:00`);
const iso = (date: Date) => date.toISOString();

describe('Retention cycles', () => {
  test('are calendar quarters in Philippine time', () => {
    expect(iso(quarterStart(new Date('2026-12-08T03:00:00Z')))).toBe('2026-09-30T16:00:00.000Z');
    // 2026-12-31T16:30Z is already January 1 in Manila.
    expect(currentCycle(new Date('2026-12-31T16:30:00Z')).label).toBe('2026-Q4');
    expect(currentCycle(new Date('2026-12-31T15:30:00Z')).label).toBe('2026-Q3');
  });

  test('delete one week after the cycle ends, with notices 7 and 3 days before', () => {
    const cycle = cycleEndingAt(pht('2027-01-01'));
    expect(cycle).toMatchObject({ label: '2026-Q4', start: pht('2026-10-01'), end: pht('2027-01-01'), notice7At: pht('2027-01-01'), notice3At: pht('2027-01-05'), deletionAt: pht('2027-01-08') });
    expect(cycleRange(cycle)).toBe('October 1, 2026 to December 31, 2026');
    expect(phtDate(cycle.deletionAt)).toBe('January 8, 2027');
  });

  test('call for the 7-day notice, then the 3-day notice, then deletion', () => {
    const cycle = cycleEndingAt(pht('2027-01-01'));
    expect(stageAt(cycle, pht('2027-01-01'))).toBe('notice_7d');
    expect(stageAt(cycle, new Date(pht('2027-01-05').getTime() - 1))).toBe('notice_7d');
    expect(stageAt(cycle, pht('2027-01-05'))).toBe('notice_3d');
    expect(stageAt(cycle, new Date(pht('2027-01-08').getTime() - 1))).toBe('notice_3d');
    expect(stageAt(cycle, pht('2027-01-08'))).toBe('purge');
  });

  test('show the next deletion on the settings page', () => {
    expect(upcomingCycle(pht('2026-12-08')).label).toBe('2026-Q4');
    expect(upcomingCycle(pht('2027-01-07')).label).toBe('2026-Q4');
    expect(upcomingCycle(pht('2027-01-08')).label).toBe('2027-Q1');
  });
});

describe('The Delete logs dropdown', () => {
  test('resolves 1, 3 and 6 months to midnight Philippine time', () => {
    const now = new Date('2026-12-08T03:00:00Z');
    expect(beforeForMonths(now, 1)).toEqual(pht('2026-11-08'));
    expect(beforeForMonths(now, 3)).toEqual(pht('2026-09-08'));
    expect(beforeForMonths(now, 6)).toEqual(pht('2026-06-08'));
  });

  test('clamps the day to the shorter month and crosses years', () => {
    expect(beforeForMonths(pht('2026-03-31'), 1)).toEqual(pht('2026-02-28'));
    expect(beforeForMonths(pht('2027-01-15'), 3)).toEqual(pht('2026-10-15'));
  });
});

describe('httpNotifier', () => {
  const email = { to: 'ceo@example.com', title: 'T', body: 'B', button: { label: 'Download audit logs', link: 'https://portal.example/settings' }, idempotencyKey: 'k-1' };

  test('queues an App email with the idempotency key and button', async () => {
    const fetchImpl = vi.fn(async () => new Response('{}', { status: 202 }));
    expect(await httpNotifier('https://notify.example/', 'secret', fetchImpl as typeof fetch).send(email)).toBe(true);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://notify.example/emails/app');
    expect(init.headers).toMatchObject({ authorization: 'Bearer secret', 'idempotency-key': 'k-1' });
    expect(JSON.parse(init.body as string)).toEqual({ to: email.to, app: 'Portal', title: 'T', body: 'B', button: email.button });
  });

  test('reports failure without throwing', async () => {
    expect(await httpNotifier('https://n', 'k', (async () => new Response('', { status: 500 })) as typeof fetch).send(email)).toBe(false);
    expect(await httpNotifier('https://n', 'k', (async () => { throw new Error('down'); }) as typeof fetch).send(email)).toBe(false);
  });
});

describe('Deletion notice recipients', () => {
  test('come from the portal, deduplicated, with the shared secret', async () => {
    const calls: [string, RequestInit][] = [];
    const fake = (async (url: string, init: RequestInit) => {
      calls.push([url, init]);
      return new Response(JSON.stringify({ recipients: [{ email: 'admin@example.com' }, { email: 'ceo@example.com' }, { email: 'admin@example.com' }, { email: 'not-an-address' }] }));
    }) as unknown as typeof fetch;
    expect(await portalRecipients('https://portal.example/api/integrations/retention-recipients', 's3cret', fake)).toEqual(['admin@example.com', 'ceo@example.com']);
    expect((calls[0]![1].headers as Record<string, string>).authorization).toBe('Bearer s3cret');
  });

  test('stop the run when the portal cannot be asked', async () => {
    const refused = (async () => new Response('no', { status: 401 })) as unknown as typeof fetch;
    await expect(portalRecipients('https://portal.example/x', 'wrong', refused)).rejects.toThrow('401');
  });

  test('can still be listed in configuration', () => {
    expect(listedRecipients(' a@example.com, ,b@example.com ')).toEqual(['a@example.com', 'b@example.com']);
  });
});

describe('Deletion notice emails', () => {
  const cycle = cycleEndingAt(pht('2027-01-01'));
  test('say the logs are deleted only after a download', () => {
    const notice = emailFor(cycle, 'notice_7d', 1200, 'https://portal.example/settings/log-retention');
    expect(notice.body).toContain('The audit logs up to December 31, 2026 (1,200 events) are due for automatic deletion in 7 days, on January 8, 2027');
    expect(notice.body).toContain('deleted only after an Admin, the CEO or a VP has downloaded them');
    expect(notice.button.link).toBe('https://portal.example/settings/log-retention?cycle=2026-Q4');
  });

  test('remind that a deletion is waiting for a download', () => {
    const reminder = emailFor(cycle, 'overdue', 5, 'https://portal.example/settings/log-retention');
    expect(reminder.title).toBe('Audit logs are waiting to be downloaded before deletion');
    expect(reminder.body).toContain('were due for deletion on January 8, 2027, but nobody has downloaded them yet');
  });
});
