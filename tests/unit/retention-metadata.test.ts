import { expect, test } from 'vitest';
import { actionCatalog, hrmsRetentionActions } from '../../src/audit-events/catalog.ts';
import { retentionMetadataForbidden } from '../../src/audit-events/retention-metadata.ts';

const hold = { subject_kind: 'employee', subject_id: '12', has_end_date: true };
const run = { data_type: 'applications', due_count: 4, anonymized_count: 3, files_deleted_count: 9, held_count: 1, failed_count: 0, report_only: false };

test('the four retention Actions are in the HRMS catalog and only there', () => {
  expect([...hrmsRetentionActions]).toEqual(['retention_hold.placed', 'retention_hold.lifted', 'retention_hold.expired', 'retention.run_completed']);
  for (const action of hrmsRetentionActions) {
    expect(actionCatalog.HRMS as readonly string[]).toContain(action);
    expect(actionCatalog.Authentication as readonly string[]).not.toContain(action);
  }
});

test('ids, counts and flags are accepted, and so is no metadata at all', () => {
  for (const action of ['retention_hold.placed', 'retention_hold.lifted', 'retention_hold.expired']) expect(retentionMetadataForbidden(action, hold)).toBe(false);
  expect(retentionMetadataForbidden('retention_hold.placed', { subject_kind: 'applicant', subject_id: '7f3c-aa', has_end_date: false })).toBe(false);
  expect(retentionMetadataForbidden('retention.run_completed', run)).toBe(false);
  expect(retentionMetadataForbidden('retention.run_completed', { data_type: 'audit_events', due_count: 0 })).toBe(false);
  expect(retentionMetadataForbidden('retention_hold.placed', undefined)).toBe(false);
  expect(retentionMetadataForbidden('retention.run_completed', null)).toBe(false);
});

test('any other key, at any depth, is rejected', () => {
  for (const extra of [{ reason: 'Complaint' }, { employee_name: 'Ellaine Torres' }, { file_name: 'cv.pdf' }, { remark: 'dispute' }, { ends_on: '2027-01-01' }, { nested: [{ reason: 'x' }] }]) {
    expect(retentionMetadataForbidden('retention_hold.placed', { ...hold, ...extra }), JSON.stringify(extra)).toBe(true);
    expect(retentionMetadataForbidden('retention.run_completed', { ...run, ...extra }), JSON.stringify(extra)).toBe(true);
  }
  expect(retentionMetadataForbidden('retention.run_completed', hold)).toBe(true);
  expect(retentionMetadataForbidden('retention_hold.placed', run)).toBe(true);
});

test('values of the wrong shape are rejected', () => {
  for (const value of ['4', -1, 1.5, null, true]) expect(retentionMetadataForbidden('retention.run_completed', { due_count: value }), String(value)).toBe(true);
  for (const value of ['yes', 1, null]) expect(retentionMetadataForbidden('retention_hold.placed', { has_end_date: value }), String(value)).toBe(true);
  for (const value of ['person', 'Ellaine Torres', 12]) expect(retentionMetadataForbidden('retention_hold.placed', { subject_kind: value }), String(value)).toBe(true);
  for (const value of ['Ellaine Torres', 'a@b.test', '', 12]) expect(retentionMetadataForbidden('retention_hold.placed', { subject_id: value }), String(value)).toBe(true);
  for (const value of ['everything', 'Ellaine Torres']) expect(retentionMetadataForbidden('retention.run_completed', { data_type: value }), String(value)).toBe(true);
  expect(retentionMetadataForbidden('retention_hold.placed', 'Ellaine Torres')).toBe(true);
  expect(retentionMetadataForbidden('retention_hold.placed', [hold])).toBe(true);
});

test('other Actions are not affected', () => {
  expect(retentionMetadataForbidden('resignation.recorded', { anything: 'goes here' })).toBe(false);
});

const erasure = { subject_kind: 'employee', subject_id: '12', requested_by: 'subject', received_on: '2026-12-05', anonymized_count: 1, files_deleted_count: 9, careers_account: 'none' };

test('the two erasure Actions are in the HRMS catalog and take ids, counts and fixed codes only', async () => {
  const { hrmsErasureActions } = await import('../../src/audit-events/catalog.ts');
  expect([...hrmsErasureActions]).toEqual(['data_erasure.completed', 'data_erasure.careers_account_removed']);
  for (const action of hrmsErasureActions) expect(actionCatalog.HRMS as readonly string[]).toContain(action);
  expect(retentionMetadataForbidden('data_erasure.completed', erasure)).toBe(false);
  expect(retentionMetadataForbidden('data_erasure.completed', { ...erasure, careers_account: 'pending' })).toBe(false);
  expect(retentionMetadataForbidden('data_erasure.careers_account_removed', { subject_kind: 'applicant', subject_id: '7' })).toBe(false);
  for (const extra of [{ remark: 'ID checked' }, { requester_name: 'Ana' }, { file_name: 'cv.pdf' }, { reason: 'x' }]) expect(retentionMetadataForbidden('data_erasure.completed', { ...erasure, ...extra }), JSON.stringify(extra)).toBe(true);
  for (const bad of [{ requested_by: 'Ana Cruz' }, { careers_account: 'maybe' }, { received_on: '5 Dec' }, { anonymized_count: -1 }]) expect(retentionMetadataForbidden('data_erasure.completed', { ...erasure, ...bad }), JSON.stringify(bad)).toBe(true);
  expect(retentionMetadataForbidden('data_erasure.careers_account_removed', erasure)).toBe(true);
});
