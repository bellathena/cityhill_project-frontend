import test from 'node:test';
import assert from 'node:assert/strict';
import { teacherStatement, statementAmountKey } from '../src/lib/teacherStatement.ts';
import { printStatement } from '../src/lib/printInvoice.ts';

test('university statement prints one net total and both signature lines after 34 rooms', () => {
  let html;
  globalThis.window = { open: () => ({
    document: { write: text => { html = text; }, close() {}, fonts: { ready: Promise.resolve() }, querySelectorAll: () => [] },
    print() {},
  }) };
  try {
    const rows = Array.from({ length: 34 }, (_, i) => ({
      name: 'อาจารย์ <ทดสอบ>', room: 101 + i, amount: i ? 400000 : 200000,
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
    const adjusted = teacherStatement([contract, { ...contract, id: 11, roomId: 202 }], '2026-12', 'all', { 10: '3,500.25' });
    assert.ok(printStatement('691201', '2026-12-06', 'ธันวาคม 2569', adjusted));
    assert.match(html, /201<\/td><td>3,500.25/);
    assert.match(html, /202<\/td><td>4,000.00/);
    assert.match(html, /เจ็ดพันห้าร้อยบาทยี่สิบห้าสตางค์.*รวมสุทธิ.*7,500.25/s);
    assert.match(html, /<tr class="net-total">\s*<td><\/td><td>.*<\/table>\s*<div class="signatures">/s);
  } finally {
    delete globalThis.window;
  }
});

const contract = {
  id: 10, roomId: 201, contractStatus: 'ACTIVE', startDate: '2026-10-10T00:00:00.000Z',
  room: { roomNumber: 201, floor: 2 }, customer: { customerType: 'TEACHER', fullName: 'ทดสอบ' },
};

test('statement lists every current teacher contract at 4,000 baht by default', () => {
  const result = teacherStatement([
    { ...contract, id: 11, roomId: 305, room: { roomNumber: 305, floor: 3 } },
    contract,
    { ...contract, id: 12, contractStatus: 'NOTICE', roomId: 102, room: { roomNumber: 102, floor: 1 } },
    { ...contract, id: 13, customer: { customerType: 'GENERAL', fullName: 'ทั่วไป' } },
    { ...contract, id: 14, contractStatus: 'CLOSED' },
    { ...contract, id: 15, contractStatus: 'PENDING' },
    { ...contract, id: 16, startDate: '2027-01-05T00:00:00.000Z' },
    { ...contract, id: 17, endDate: '2026-11-30T00:00:00.000Z' },
  ], '2026-12', 'all');
  assert.deepEqual(result.rows.map(row => [row.id, row.room, row.amount]), [[12, 102, 400000], [10, 201, 400000], [11, 305, 400000]]);
  assert.equal(result.total, 1200000);
});

test('statement respects the floor filter', () => {
  const result = teacherStatement([contract, { ...contract, id: 11, roomId: 305, room: { roomNumber: 305, floor: 3 } }], '2026-12', '3');
  assert.deepEqual(result.rows.map(row => row.id), [11]);
  assert.equal(result.total, 400000);
});

test('claim adjustments allow zero, retain satang and exclude other floors', () => {
  const contracts = [contract, { ...contract, id: 11, roomId: 301, room: { roomNumber: 301, floor: 3 } }];
  const changes = { 10: '0', 11: '3999.99' };
  assert.equal(teacherStatement(contracts, '2026-12', 'all', changes).total, 399999);
  assert.equal(teacherStatement(contracts, '2026-12', '2', changes).total, 0);
  assert.equal(teacherStatement(contracts, '2026-12', 'all', { 11: '3999.99' }).total, 799999);
  for (const value of ['', '-1', '0.001', '4000.01', '3,50', '1e3']) {
    assert.equal(teacherStatement(contracts, '2026-12', 'all', { 10: value }).total, null);
  }
});

test('saved amounts are isolated by period, contract and room', () => {
  const key = statementAmountKey('2026-12', 10, 201);
  assert.notEqual(key, statementAmountKey('2027-01', 10, 201));
  assert.notEqual(key, statementAmountKey('2026-12', 11, 201));
  assert.notEqual(key, statementAmountKey('2026-12', 10, 202));
});
