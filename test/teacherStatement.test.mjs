import test from 'node:test';
import assert from 'node:assert/strict';
import { teacherStatement } from '../src/lib/teacherStatement.ts';
import { printStatement } from '../src/lib/printInvoice.ts';

test('university statement prints one net total and both signature lines after 34 rooms', () => {
  let html;
  globalThis.window = { open: () => ({
    document: { write: text => { html = text; }, close() {}, fonts: { ready: Promise.resolve() }, querySelectorAll: () => [] },
    print() {},
  }) };
  try {
    const rows = Array.from({ length: 34 }, (_, i) => ({
      name: 'อาจารย์ <ทดสอบ>', room: 101 + i, balance: i ? 400000 : 200000,
    }));
    assert.ok(printStatement('691101', '2026-11-06', 'พฤศจิกายน 2569', { rows, total: 13400000 }));
    assert.match(html, /@page statement\{size:A4 portrait;margin:0\}/);
    assert.match(html, /\.statement\{page:statement;padding:15mm 0;box-decoration-break:clone\}/);
    assert.match(html, /เลขที่ 691101.*6 พฤศจิกายน 2569/);
    assert.match(html, /ค่าเช่าห้องพักเดือน พฤศจิกายน 2569/);
    assert.match(html, /มหาวิทยาลัยสงขลานครินทร์/);
    assert.match(html, /<td>34<\/td><td>อาจารย์ &lt;ทดสอบ&gt;/);
    assert.match(html, /หนึ่งแสนสามหมื่นสี่พันบาทถ้วน.*รวมสุทธิ.*134,000.00.*ผู้วางบิล.*ผู้รับบิล/s);
    assert.equal(html.match(/รวมสุทธิ/g).length, 1);
    assert.match(html, /<tr class="net-total">\s*<td><\/td><td>.*<\/table>\s*<div class="signatures">/s);
  } finally {
    delete globalThis.window;
  }
});

const bill = {
  id: 1, monthlyContractId: 10, paymentStatus: 'PENDING', grandTotal: '4000.10',
  monthlyContract: { roomId: 201, customer: { customerType: 'TEACHER', fullName: 'ทดสอบ' } },
  payments: [{ amountPaid: '100.05' }, { amountPaid: '25.05' }],
};

test('monthly statement includes only teacher balances and sums in satang', () => {
  const result = teacherStatement([
    bill,
    { ...bill, id: 2, monthlyContractId: 11, paymentStatus: 'PAID' },
    { ...bill, id: 3, monthlyContractId: 12, monthlyContract: { customer: { customerType: 'GENERAL' } } },
    { ...bill, id: 4, monthlyContractId: 13, grandTotal: '125.10' },
    { ...bill, id: 5, monthlyContractId: 14, paymentStatus: 'OVERDUE', grandTotal: '150', payments: [] },
  ], {});
  assert.deepEqual(result.rows.map(row => row.id), [1, 5]);
  assert.equal(result.total, 402500);
  assert.equal(result.rows[0].paid, 12510);
});

test('multiple invoices for a contract need an explicit selection, even when one is paid', () => {
  const bills = [bill, { ...bill, id: 7, paymentStatus: 'PAID' }];
  assert.equal(teacherStatement(bills, {}).conflicts.length, 1);
  assert.equal(teacherStatement(bills, { 10: 99 }).total, 0);
  assert.equal(teacherStatement(bills, { 10: 7 }).total, 0);
  const selected = teacherStatement(bills, { 10: 1 });
  assert.equal(selected.total, 387500);
  assert.equal(selected.conflicts.length, 0);
});
