import { hrmsHrReportActions } from './catalog.ts';

// The HR Report export Action (fjdvm/hrms) carries a Dashboard Range, a format, whether it was signed and a section count only.
// Never a figure, a name, a file name or the signature itself. An allow-list: any other key is refused.
type Kind = 'day' | 'format' | 'flag' | 'count';
const allowedKeys: Record<string, Record<string, Kind>> = {
  'hr_report.exported': { range_start: 'day', range_end: 'day', format: 'format', signed: 'flag', section_count: 'count' },
};
const formats = ['pdf', 'xlsx', 'csv'];
const dayPattern = /^\d{4}-\d{2}-\d{2}$/;

function valueOk(kind: Kind, value: unknown): boolean {
  if (kind === 'count') return Number.isInteger(value) && (value as number) >= 0;
  if (kind === 'flag') return typeof value === 'boolean';
  if (kind === 'format') return typeof value === 'string' && formats.includes(value);
  return typeof value === 'string' && dayPattern.test(value);
}

/** True when an HR Report Action's metadata has any key outside its allow-list, or a value of the wrong shape. */
export function hrReportMetadataForbidden(action: string, metadata: unknown): boolean {
  if (!(hrmsHrReportActions as readonly string[]).includes(action)) return false;
  if (metadata === undefined || metadata === null) return false;
  if (typeof metadata !== 'object' || Array.isArray(metadata)) return true;
  const allowed = allowedKeys[action] ?? {};
  return Object.entries(metadata).some(([key, value]) => !(key in allowed) || !valueOk(allowed[key]!, value));
}
