import { expect, test } from 'vitest';
import { actionCatalog, hrmsHrReportActions } from '../../src/audit-events/catalog.ts';
import { hrReportMetadataForbidden } from '../../src/audit-events/hr-report-metadata.ts';

test('the HR Report Action is in the HRMS catalog and only there', () => {
  expect([...hrmsHrReportActions]).toEqual(['hr_report.exported']);
  expect(actionCatalog.HRMS as readonly string[]).toContain('hr_report.exported');
  expect(actionCatalog.Authentication as readonly string[]).not.toContain('hr_report.exported');
});

test('a range, a format, the signed flag and a section count pass; anything else is forbidden', () => {
  const ok = { range_start: '2026-01-01', range_end: '2026-12-09', format: 'pdf', signed: true, section_count: 9 };
  expect(hrReportMetadataForbidden('hr_report.exported', ok)).toBe(false);
  expect(hrReportMetadataForbidden('hr_report.exported', { ...ok, format: 'csv', signed: false })).toBe(false);
  expect(hrReportMetadataForbidden('hr_report.exported', { ...ok, format: 'docx' })).toBe(true);
  expect(hrReportMetadataForbidden('hr_report.exported', { ...ok, range_start: 'January' })).toBe(true);
  expect(hrReportMetadataForbidden('hr_report.exported', { ...ok, signed: 'yes' })).toBe(true);
  expect(hrReportMetadataForbidden('hr_report.exported', { ...ok, signature: 'data:image/png' })).toBe(true);
  expect(hrReportMetadataForbidden('hr_report.exported', { ...ok, section_count: -1 })).toBe(true);
  expect(hrReportMetadataForbidden('hr_report.exported', 'x')).toBe(true);
  expect(hrReportMetadataForbidden('rating.saved', { anything: 1 })).toBe(false);
});
