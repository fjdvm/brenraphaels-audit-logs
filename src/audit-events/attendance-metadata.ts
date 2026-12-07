import { hrmsAttendanceActions } from './catalog.ts';

// The attendance import, Biometric ID link and payroll inputs export Actions (fjdvm/hrms#634) carry counts, a period and a format only.
// Never a file name, a person name, a punch time, a Biometric ID or pay data. An allow-list: any other key is refused.
type Kind = 'count' | 'period' | 'format';
const allowedKeys: Record<string, Record<string, Kind>> = {
  'attendance_file.imported': { usable_count: 'count', rejected_count: 'count', replaced_count: 'count' },
  'biometric_id.linked': { linked_count: 'count' },
  'payroll_inputs.exported': { period: 'period', format: 'format', employee_count: 'count' },
};
const formats = ['csv', 'xlsx'];
// A month (2026-12), a day (2026-12-01) or a range of days (2026-12-01/2026-12-15).
const periodPattern = /^\d{4}-\d{2}(-\d{2})?(\/\d{4}-\d{2}-\d{2})?$/;

function valueOk(kind: Kind, value: unknown): boolean {
  if (kind === 'count') return Number.isInteger(value) && (value as number) >= 0;
  if (kind === 'format') return typeof value === 'string' && formats.includes(value);
  return typeof value === 'string' && periodPattern.test(value);
}

/** True when an attendance Action's metadata has any key outside its allow-list, or a value of the wrong shape. */
export function attendanceMetadataForbidden(action: string, metadata: unknown): boolean {
  if (!(hrmsAttendanceActions as readonly string[]).includes(action)) return false;
  if (metadata === undefined || metadata === null) return false;
  if (typeof metadata !== 'object' || Array.isArray(metadata)) return true;
  const allowed = allowedKeys[action] ?? {};
  return Object.entries(metadata).some(([key, value]) => !(key in allowed) || !valueOk(allowed[key]!, value));
}
