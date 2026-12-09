import { hrmsWorkplaceActions } from './catalog.ts';

// Workplace Actions (fjdvm/hrms) carry ids, counts and flags only. Never a workplace name: a name can be a person's neighbourhood or an
// employer detail, and the id is enough to find it. An allow-list: any other key is refused.
const allowedKeys = ['workplace_id', 'pos_branch_id', 'source', 'added_count', 'renamed_count', 'closed_count', 'reopened_count', 'unchanged_count', 'linked_count', 'created_count', 'employee_count', 'offer_count', 'posting_count'];

/** True when the Action's metadata has a key outside its allow-list, or a value that is not a non-negative whole number or a short code. */
export function workplaceMetadataForbidden(action: string, metadata: unknown): boolean {
  if (!(hrmsWorkplaceActions as readonly string[]).includes(action)) return false;
  if (metadata === undefined || metadata === null) return false;
  if (typeof metadata !== 'object' || Array.isArray(metadata)) return true;
  return Object.entries(metadata).some(([key, value]) => !allowedKeys.includes(key)
    || (key === 'source' ? value !== 'pos' && value !== 'hrms' && value !== 'read' && value !== 'change-call' : !Number.isInteger(value) || (value as number) < 0));
}
