import { expect, test } from 'vitest';
import { actionCatalog, hrmsEmployeeImportActions } from '../../src/audit-events/catalog.ts';
import { employeeImportMetadataForbidden } from '../../src/audit-events/employee-import-metadata.ts';

test('the employees imported Action is in the HRMS catalog and only there', () => {
  expect([...hrmsEmployeeImportActions]).toEqual(['employees.imported']);
  expect(actionCatalog.HRMS as readonly string[]).toContain('employees.imported');
  expect(actionCatalog.Authentication as readonly string[]).not.toContain('employees.imported');
});

test('counts pass; a name, employee number, contact detail, Biometric ID or file name is forbidden', () => {
  expect(employeeImportMetadataForbidden('employees.imported', { ready_count: 45, created_count: 44, rejected_count: 3 })).toBe(false);
  expect(employeeImportMetadataForbidden('employees.imported', undefined)).toBe(false);
  expect(employeeImportMetadataForbidden('employees.imported', {})).toBe(false);
  for (const extra of [{ file_name: 'staff.xlsx' }, { employee_name: 'Ellaine Torres' }, { employee_number: 'BR-0001' }, { email: 'a@b.test' }, { phone: '09171234567' }, { biometric_id: '1001' }, { nested: [{ biometric_id: '1' }] }]) {
    expect(employeeImportMetadataForbidden('employees.imported', { ready_count: 1, ...extra }), JSON.stringify(extra)).toBe(true);
  }
  expect(employeeImportMetadataForbidden('employees.imported', { ready_count: -1 })).toBe(true);
  expect(employeeImportMetadataForbidden('employees.imported', { ready_count: 1.5 })).toBe(true);
  expect(employeeImportMetadataForbidden('employees.imported', { ready_count: '4' })).toBe(true);
  expect(employeeImportMetadataForbidden('employees.imported', 'Ellaine Torres')).toBe(true);
  expect(employeeImportMetadataForbidden('employees.imported', [1])).toBe(true);
  expect(employeeImportMetadataForbidden('rating.saved', { anything: 1 })).toBe(false);
});
