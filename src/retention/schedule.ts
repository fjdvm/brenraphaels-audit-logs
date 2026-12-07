// Retention cycle maths (ADR-0006). Pure: no clock, no database.
// Cycles are calendar quarters in Philippine time, which is UTC+08:00 all year (no daylight saving).
export const DAY_MS = 86_400_000;
const OFFSET_MS = 8 * 3_600_000;
export const GRACE_DAYS = 7;
export const LATE_NOTICE_DAYS = 3;
export const PRESET_MONTHS = [1, 3, 6] as const;
export type PresetMonths = typeof PRESET_MONTHS[number];
export type Stage = 'notice_7d' | 'notice_3d' | 'purge';

export type Cycle = {
  label: string; start: Date; end: Date;
  notice7At: Date; notice3At: Date; deletionAt: Date;
};

const local = (at: Date) => {
  const shifted = new Date(at.getTime() + OFFSET_MS);
  return { year: shifted.getUTCFullYear(), month: shifted.getUTCMonth(), day: shifted.getUTCDate() };
};
// Date.UTC normalises month overflow and underflow, so month - 3 or month + 3 is safe.
const fromLocal = (year: number, month: number, day: number) => new Date(Date.UTC(year, month, day) - OFFSET_MS);
const addDays = (at: Date, days: number) => new Date(at.getTime() + days * DAY_MS);

/** 00:00 PHT on the first day of the quarter containing `at`: the end of the previous cycle. */
export function quarterStart(at: Date): Date {
  const { year, month } = local(at);
  return fromLocal(year, month - (month % 3), 1);
}

/** The cycle that ends at `end`, which must be a quarter start. */
export function cycleEndingAt(end: Date): Cycle {
  const { year, month } = local(end);
  const start = fromLocal(year, month - 3, 1);
  const first = local(start);
  const deletionAt = addDays(end, GRACE_DAYS);
  return {
    label: `${first.year}-Q${first.month / 3 + 1}`, start, end,
    notice7At: end, notice3At: addDays(deletionAt, -LATE_NOTICE_DAYS), deletionAt,
  };
}

/** The most recently ended cycle: the one the daily job is working on at `now`. */
export const currentCycle = (now: Date) => cycleEndingAt(quarterStart(now));

/** The cycle whose deletion comes next, for the settings page. */
export function upcomingCycle(now: Date): Cycle {
  const current = currentCycle(now);
  if (now < current.deletionAt) return current;
  const { year, month } = local(current.end);
  return cycleEndingAt(fromLocal(year, month + 3, 1));
}

/** What the schedule calls for at `now` for the current cycle; the job still checks the ledger. */
export function stageAt(cycle: Cycle, now: Date): Stage {
  if (now >= cycle.deletionAt) return 'purge';
  if (now >= cycle.notice3At) return 'notice_3d';
  return 'notice_7d';
}

/** The Delete logs dropdown: 00:00 PHT today minus N calendar months, day clamped to the month's length. */
export function beforeForMonths(now: Date, months: number): Date {
  const { year, month, day } = local(now);
  const lastDay = new Date(Date.UTC(year, month - months + 1, 0)).getUTCDate();
  return fromLocal(year, month - months, Math.min(day, lastDay));
}

const dateFormat = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', year: 'numeric', month: 'long', day: 'numeric' });
/** A PHT calendar date such as "January 8, 2027". */
export const phtDate = (at: Date) => dateFormat.format(at);
/** The last PHT day a cycle covers, such as "December 31, 2026". */
export const cycleLastDay = (cycle: Cycle) => phtDate(addDays(cycle.end, -1));
/** "October 1, 2026 to December 31, 2026": the last day shown is the day before the cycle ends. */
export const cycleRange = (cycle: Cycle) => `${phtDate(cycle.start)} to ${phtDate(addDays(cycle.end, -1))}`;
