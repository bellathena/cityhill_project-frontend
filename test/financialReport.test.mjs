import test from 'node:test';
import assert from 'node:assert/strict';
import { printFinancialReport, reportError, totals } from '../src/lib/financialReport.ts';

test('manual report prints sorted dates once and keeps exact net including losses', () => {
  const entry = { date: '2026-12-17', description: 'R105', income: '0.10', expense: '', note: '<test>' };
  const report = { startDate: entry.date, endDate: '2026-12-23', items: [
    { ...entry, date: '2026-12-23', description: 'ซ่อมไฟ', income: '', expense: '1' },
    entry, { ...entry, income: '0.20' },
  ] };
  assert.deepEqual(totals(report.items), { income: 0.3, expense: 1, net: -0.7 });
  assert.equal(reportError(report), undefined);
  assert.ok(reportError({ ...report, endDate: '2026-12-22' }));
  assert.ok(reportError({ ...report, items: [{ ...entry, expense: '1' }] }));
  let html;
  globalThis.window = { open: () => ({ document: { write: s => { html = s; }, close() {},
    fonts: { ready: Promise.resolve() }, querySelectorAll: () => [] }, print() {} }) };
  try {
    assert.ok(printFinancialReport(report));
    assert.equal(html.match(/17\/12\/69/g).length, 1);
    assert.match(html, /R105.*&lt;test&gt;.*ซ่อมไฟ.*กำไร.*-0\.70/s);
    assert.match(html, /<tr class="total"><td colspan="2">รวม<\/td><td>0\.30<\/td><td>1\.00<\/td><td><\/td><\/tr>/);
  } finally { delete globalThis.window; }
});

import { matchesReport, pastedRows } from '../src/lib/financialReport.ts';
import { workbookRows } from '../src/lib/reportExcel.ts';

test('Excel paste accepts Thai dates, repeats blank dates and rejects ambiguous amounts', () => {
  const range = { title: 'รายงาน ABC', startDate: '2024-12-17', endDate: '2024-12-23' };
  const rows = pastedRows('17/12/67\t=R105\t12,000.00\t\tแรกเข้า\r\n\tซ่อมไฟ\t\t300\t\r\n', '', range);
  assert.equal(rows.length, 2);
  assert.equal(rows[1].date, range.startDate);
  assert.deepEqual(totals(rows), { income: 12000, expense: 300, net: 11700 });
  for (const text of ['32/12/67\tR\t1\t\t', 'R\t1,20\t', 'R\t1\t2', 'R\t1\t\nค่าซ่อม\t\t-1'])
    assert.throws(() => pastedRows(text, range.startDate, range));
  assert.ok(matchesReport(range, 'abc', range.endDate, '2025-01-02'));
  assert.ok(!matchesReport(range, '', '2024-12-24', ''));
  const sheet = workbookRows({ ...range, items: rows });
  assert.equal(sheet[2][1].type, String);
  assert.equal(sheet[2][2].value, 12000);
  assert.equal(sheet[4][2].value, 'SUM(C3:C4)');
  assert.equal(sheet[5][2].value, 'C5-D5');
});
