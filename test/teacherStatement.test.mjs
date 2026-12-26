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
    assert.match(html, /<tr class="net-total">\s*<td><\/td><td>.*<\/table>\s*<div class="signatures">/s);
  } finally {
    delete globalThis.window;
  }
});

const contract = {
  id: 10, roomId: 201, contractStatus: 'ACTIVE', startDate: '2026-10-10T00:00:00.000Z',
  room: { roomNumber: 201, floor: 2 }, customer: { customerType: 'TEACHER', fullName: 'ทดสอบ' },
};

test('statement lists every current teacher contract at a fixed 4,000 baht', () => {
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
