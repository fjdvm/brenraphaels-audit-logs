import { expect, test } from 'vitest';
import { actionCatalog, hrmsAttendanceActions } from '../../src/audit-events/catalog.ts';
import { attendanceMetadataForbidden } from '../../src/audit-events/attendance-metadata.ts';

test('the three attendance Actions are in the HRMS catalog and only there', () => {
  expect([...hrmsAttendanceActions]).toEqual(['attendance_file.imported', 'biometric_id.linked', 'payroll_inputs.exported']);
  for (const action of hrmsAttendanceActions) {
    expect(actionCatalog.HRMS as readonly string[]).toContain(action);
    expect(actionCatalog.Authentication as readonly string[]).not.toContain(action);
  }
});

test('counts, a period and a format pass; anything else is forbidden', () => {
  expect(attendanceMetadataForbidden('attendance_file.imported', { usable_count: 1, rejected_count: 0, replaced_count: 0 })).toBe(false);
  expect(attendanceMetadataForbidden('biometric_id.linked', { linked_count: 3 })).toBe(false);
  for (const period of ['2026-12', '2026-12-01', '2026-12-01/2026-12-15']) expect(attendanceMetadataForbidden('payroll_inputs.exported', { period, format: 'xlsx', employee_count: 2 })).toBe(false);
  expect(attendanceMetadataForbidden('payroll_inputs.exported', { period: 'December', format: 'csv', employee_count: 2 })).toBe(true);
  expect(attendanceMetadataForbidden('payroll_inputs.exported', { period: '2026-12', format: 'pdf', employee_count: 2 })).toBe(true);
  expect(attendanceMetadataForbidden('biometric_id.linked', { linked_count: 3, biometric_id: '1001' })).toBe(true);
  expect(attendanceMetadataForbidden('attendance_file.imported', { usable_count: 1.5 })).toBe(true);
  expect(attendanceMetadataForbidden('attendance_file.imported', 'x')).toBe(true);
  expect(attendanceMetadataForbidden('rating.saved', { anything: 1 })).toBe(false);
});
