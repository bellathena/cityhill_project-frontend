import test from 'node:test';
import assert from 'node:assert/strict';
import { receiptList } from '../src/lib/receipts.ts';
import { printReceipts } from '../src/lib/printInvoice.ts';

function bill(id, room, amounts) {
  return {
    id, invoiceDate: '2026-12-01', paymentStatus: 'PAID',
    grandTotal: amounts.reduce((sum, n) => sum + n, 0).toFixed(2),
    monthlyContract: { roomId: room, room: { roomNumber: room, floor: Math.floor(room / 100) }, customer: { fullName: 'A & B' } },
    payments: amounts.map((amount, i) => ({
      id: id * 10 + i, paymentMethod: 'CASH', amountPaid: amount.toFixed(2), paymentDate: '2027-01-02T01:00:00Z',
    })),
  };
}

test('receipts use invoice month and floor, and exclude inconsistent payments', () => {
  const invoices = [
    bill(1, 302, [99.99]), bill(2, 201, [0]), bill(3, 101, [1.01, 2]),
    { ...bill(4, 202, [50]), paymentStatus: 'PENDING' },
    { ...bill(5, 203, [100]), invoiceDate: '2026-11-30' },
    { ...bill(6, 204, [50]), grandTotal: '70' }, bill(7, 205, []), bill(8, 206, [0, 20]),
  ];
  const all = receiptList(invoices, '2026-12', 'all');
  assert.deepEqual(all.entries.map(e => e.payment.id), [30, 31, 20, 10]);
  assert.equal(all.total, 10300);
  assert.deepEqual(all.excluded, [4, 6, 7, 8]);
  const second = receiptList(invoices, '2026-12', '2');
  assert.deepEqual(second.entries.map(e => e.payment.id), [20]);
  assert.equal(second.total, 0);
  assert.equal(receiptList(invoices, '2027-01', 'all').entries.length, 0);
});

test('print all opens once with adjacent original and watermarked copy for every payment', async () => {
  const { entries } = receiptList([bill(1, 301, [0]), bill(2, 101, [20, 30])], '2026-12', 'all');
  let html, opened = 0, printed = 0;
  globalThis.window = { open() {
    opened++;
    return {
      document: { write: text => { html = text; }, close() {}, fonts: { ready: Promise.resolve() }, querySelectorAll: () => [] },
      print: () => printed++,
    };
  } };
  try {
    assert.equal(printReceipts([]), false);
    assert.ok(printReceipts(entries));
    await Promise.resolve();
    assert.equal(opened, 1);
    assert.equal(printed, 1);
    const pages = html.split('<div class="page">').slice(1);
    assert.deepEqual(pages.map(page => page.match(/ยอดรับเงิน \(บาท\)<\/th><td>([\d.,]+)/)[1]), ['20.00', '20.00', '30.00', '30.00', '0.00', '0.00']);
    assert.doesNotMatch(html, /RC-|เลขที่ใบเสร็จ/);
    for (const [index, page] of pages.entries()) {
      assert.ok(page.includes(index % 2 ? 'สำเนา' : 'ต้นฉบับ'));
      assert.equal(page.includes('class="watermark"'), index % 2 === 1);
    }
    globalThis.window.open = () => null;
    assert.equal(printReceipts(entries), false);
  } finally {
    delete globalThis.window;
  }
});

test('advance originals and copies use the remaining balance without posting a payment', async () => {
  const unpaid = { ...bill(11, 102, []), grandTotal: '4000.00', paymentStatus: 'PENDING' };
  const partial = { ...bill(12, 103, [1000.25]), grandTotal: '4000', paymentStatus: 'OVERDUE' };
  const zero = { ...bill(13, 104, []), paymentStatus: 'PENDING' };
  const invoices = [unpaid, partial, zero, bill(14, 105, [80])];
  const original = structuredClone(invoices);
  const { entries, total, excluded } = receiptList(invoices, '2026-12', 'all');
  assert.deepEqual(excluded, []);
  assert.equal(total, 707975);
  assert.equal(entries.length, 4);
  let html;
  globalThis.window = { open: () => ({
    document: { write: text => { html = text; }, close() {}, fonts: { ready: Promise.resolve() }, querySelectorAll: () => [] },
    print() {},
  }) };
  try {
    assert.ok(printReceipts([entries[0]]));
    assert.match(html, /4,000\.00/);
    assert.ok(printReceipts(entries));
    await Promise.resolve();
    const pages = html.split('<div class="page">').slice(1);
    assert.equal(pages.length, 8);
    assert.doesNotMatch(html, /รอชำระ|รอรับชำระ|วิธีชำระ|เงินสด|โอนเงิน/);
    for (const [index, page] of pages.slice(0, 6).entries()) {
      assert.doesNotMatch(page, /RC-|ได้รับเงินจาก|ยอดรับเงิน/);
      assert.ok(page.includes(['4,000.00', '2,999.75', '0.00'][Math.floor(index / 2)]));
      assert.ok(page.includes(index % 2 ? 'สำเนา' : 'ต้นฉบับ'));
    }
    assert.match(pages[6], /ยอดรับเงิน \(บาท\)<\/th><td>80\.00/);
    assert.doesNotMatch(html, /RC-|เลขที่ใบเสร็จ/);
    assert.deepEqual(invoices, original);
  } finally {
    delete globalThis.window;
  }
});
