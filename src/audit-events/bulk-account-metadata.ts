import { hrmsBulkAccountActions } from './catalog.ts';

// The bulk Account request Actions (fjdvm/hrms#625) carry counts and the Staff member only, never a name, an email, a position or note text.
// Unlike the leaving Actions this is an allow-list: only these keys, each a non-negative whole number.
const allowedKeys: Record<string, readonly string[]> = {
  'account_request.bulk_requested': ['requested_count', 'not_sent_count'],
  'account_request.bulk_no_account_needed': ['count'],
};

/** True when a bulk Account request Action's metadata has any key outside its allow-list, or a value that is not a non-negative whole number. */
export function bulkAccountMetadataForbidden(action: string, metadata: unknown): boolean {
  if (!(hrmsBulkAccountActions as readonly string[]).includes(action)) return false;
  if (metadata === undefined || metadata === null) return false;
  if (typeof metadata !== 'object' || Array.isArray(metadata)) return true;
  const allowed = allowedKeys[action] ?? [];
  return Object.entries(metadata).some(([key, value]) => !allowed.includes(key) || !Number.isInteger(value) || (value as number) < 0);
}
