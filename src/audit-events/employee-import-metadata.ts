import { hrmsEmployeeImportActions } from './catalog.ts';

// The employees imported Action (fjdvm/hrms#641) carries counts only. Never a name, an employee number, a contact detail,
// a Biometric ID or a file name. An allow-list: any other key is refused.
const allowedKeys = ['ready_count', 'created_count', 'rejected_count'];

/** True when the Action's metadata has any key outside its allow-list, or a count that is not a non-negative whole number. */
export function employeeImportMetadataForbidden(action: string, metadata: unknown): boolean {
  if (!(hrmsEmployeeImportActions as readonly string[]).includes(action)) return false;
  if (metadata === undefined || metadata === null) return false;
  if (typeof metadata !== 'object' || Array.isArray(metadata)) return true;
  return Object.entries(metadata).some(([key, value]) => !allowedKeys.includes(key) || !Number.isInteger(value) || (value as number) < 0);
}
