import { describe, expect, it } from 'vitest';
import { actionCatalog, hrmsWorkplaceActions } from '../../src/audit-events/catalog.ts';
import { workplaceMetadataForbidden } from '../../src/audit-events/workplace-metadata.ts';

describe('workplace Actions', () => {
  it('are in the HRMS catalog', () => {
    for (const action of hrmsWorkplaceActions) expect(actionCatalog.HRMS).toContain(action);
  });
  it('allow ids, counts and a source code', () => {
    expect(workplaceMetadataForbidden('workplaces.synced_from_pos', { source: 'change-call', added_count: 1, renamed_count: 0, closed_count: 2 })).toBe(false);
    expect(workplaceMetadataForbidden('workplace.renamed', { workplace_id: 4 })).toBe(false);
  });
  it('allow the link counts', () => {
    expect(workplaceMetadataForbidden('workplaces.linked_existing', { linked_count: 3, created_count: 1, employee_count: 5, offer_count: 0, posting_count: 2 })).toBe(false);
  });
  it('refuse a name, any other key, a negative count or an unknown source', () => {
    expect(workplaceMetadataForbidden('workplace.created', { name: 'Main kitchen' })).toBe(true);
    expect(workplaceMetadataForbidden('workplace.created', { workplace_id: -1 })).toBe(true);
    expect(workplaceMetadataForbidden('workplaces.synced_from_pos', { source: 'somewhere' })).toBe(true);
  });
  it('leave other Actions alone', () => {
    expect(workplaceMetadataForbidden('employees.imported', { name: 'x' })).toBe(false);
  });
});
