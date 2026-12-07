import { hrmsErasureActions, hrmsRetentionActions } from './catalog.ts';

// The retention Actions (fjdvm/hrms#629) carry ids, counts and flags only, never a reason, name, file name or remark.
// The erasure Actions (fjdvm/hrms#633) are held to the same rule: the record kind and id, who asked as a fixed code, the date received, counts and the state of the Careers account.
// An allow-list: a hold names its record kind and id and whether it has an end date; a run holds counts.
type Kind = 'string' | 'count' | 'flag';
const holdKeys: Record<string, Kind> = { subject_kind: 'string', subject_id: 'string', has_end_date: 'flag' };
const runKeys: Record<string, Kind> = { data_type: 'string', due_count: 'count', anonymized_count: 'count', files_deleted_count: 'count', held_count: 'count', failed_count: 'count', report_only: 'flag' };
const erasureKeys: Record<string, Kind> = { subject_kind: 'string', subject_id: 'string', requested_by: 'string', received_on: 'string', anonymized_count: 'count', files_deleted_count: 'count', careers_account: 'string' };
const careersKeys: Record<string, Kind> = { subject_kind: 'string', subject_id: 'string' };
const allowedKeys: Record<string, Record<string, Kind>> = {
  'retention_hold.placed': holdKeys,
  'retention_hold.lifted': holdKeys,
  'retention_hold.expired': holdKeys,
  'retention.run_completed': runKeys,
  'data_erasure.completed': erasureKeys,
  'data_erasure.careers_account_removed': careersKeys,
};
const requesters = ['subject', 'representative', 'authority'];
const careersStates = ['none', 'removed', 'pending'];
const holdKinds = ['employee', 'applicant'];
const dataTypes = ['applications', 'careers_accounts', 'employees', 'portal_users', 'audit_events'];

function valueOk(kind: Kind, key: string, value: unknown): boolean {
  if (kind === 'count') return Number.isInteger(value) && (value as number) >= 0;
  if (kind === 'flag') return typeof value === 'boolean';
  if (key === 'subject_kind') return typeof value === 'string' && holdKinds.includes(value);
  if (key === 'data_type') return typeof value === 'string' && dataTypes.includes(value);
  if (key === 'requested_by') return typeof value === 'string' && requesters.includes(value);
  if (key === 'careers_account') return typeof value === 'string' && careersStates.includes(value);
  if (key === 'received_on') return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value);
}

/** True when a retention Action's metadata has any key outside its allow-list, or a value of the wrong shape. */
export function retentionMetadataForbidden(action: string, metadata: unknown): boolean {
  if (![...hrmsRetentionActions, ...hrmsErasureActions].includes(action as never)) return false;
  if (metadata === undefined || metadata === null) return false;
  if (typeof metadata !== 'object' || Array.isArray(metadata)) return true;
  const allowed = allowedKeys[action] ?? {};
  return Object.entries(metadata).some(([key, value]) => !(key in allowed) || !valueOk(allowed[key]!, key, value));
}
