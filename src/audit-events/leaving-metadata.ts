import { hrmsLeavingActions } from './catalog.ts';

// HRMS leaving and returning Actions (resignation, access cut-off, certificate of employment, previous-employee flag, rehire record)
// carry counts, ids, flags and the Staff member only. Never a reason, a name, a file name, a remark or pay.

const forbiddenKey = /reason|name|file|remark|note|comment|message|pay|salary|wage|email|phone|address/i;

/** True when a leaving Action's metadata has a key (at any depth) that could hold a reason, name, file name, remark or pay. */
export function leavingMetadataForbidden(action: string, metadata: unknown): boolean {
  if (!(hrmsLeavingActions as readonly string[]).includes(action)) return false;
  const pending: unknown[] = [metadata];
  while (pending.length) {
    const current = pending.pop();
    if (current === null || typeof current !== 'object') continue;
    for (const [key, child] of Object.entries(current)) {
      if (forbiddenKey.test(key)) return true;
      pending.push(child);
    }
  }
  return false;
}
