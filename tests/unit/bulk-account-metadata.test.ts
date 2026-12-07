import { expect, test } from 'vitest';
import { bulkAccountMetadataForbidden } from '../../src/audit-events/bulk-account-metadata.ts';
import { actionCatalog } from '../../src/audit-events/catalog.ts';

const requested = 'account_request.bulk_requested';
const none = 'account_request.bulk_no_account_needed';

test('both bulk Account request Actions are in the HRMS catalog and only there', () => {
  for (const action of [requested, none]) {
    expect(actionCatalog.HRMS as readonly string[]).toContain(action);
    expect(actionCatalog.Authentication as readonly string[]).not.toContain(action);
  }
});

test('counts are accepted, and so is no metadata at all', () => {
  expect(bulkAccountMetadataForbidden(requested, { requested_count: 9, not_sent_count: 1 })).toBe(false);
  expect(bulkAccountMetadataForbidden(requested, { requested_count: 0 })).toBe(false);
  expect(bulkAccountMetadataForbidden(none, { count: 4 })).toBe(false);
  expect(bulkAccountMetadataForbidden(requested, undefined)).toBe(false);
  expect(bulkAccountMetadataForbidden(none, null)).toBe(false);
});

test('any other key is rejected, whatever it is called, and at any depth', () => {
  for (const extra of [{ employee_name: 'Ellaine Torres' }, { email: 'a@b.test' }, { position: 'Cashier' }, { note: 'urgent' }, { hires: [{ name: 'x' }] }, { employee_ids: 7 }, { count: 4 }]) {
    expect(bulkAccountMetadataForbidden(requested, { requested_count: 9, ...extra }), JSON.stringify(extra)).toBe(true);
  }
  expect(bulkAccountMetadataForbidden(none, { requested_count: 4 })).toBe(true);
  expect(bulkAccountMetadataForbidden(none, { count: 4, position: 'Cook' })).toBe(true);
});

test('a value that is not a non-negative whole number is rejected, and so is metadata that is not an object', () => {
  for (const value of ['9', -1, 1.5, null, true, { n: 1 }, [1]]) expect(bulkAccountMetadataForbidden(none, { count: value }), String(value)).toBe(true);
  for (const metadata of ['Ellaine Torres', 7, ['x']]) expect(bulkAccountMetadataForbidden(requested, metadata), String(metadata)).toBe(true);
});

test('other Actions are not touched by this check', () => {
  expect(bulkAccountMetadataForbidden('resignation.recorded', { position: 'Cashier' })).toBe(false);
  expect(bulkAccountMetadataForbidden('record.created', { anything: 'goes' })).toBe(false);
});
