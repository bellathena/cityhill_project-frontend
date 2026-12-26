import test from 'node:test';
import assert from 'node:assert/strict';
import { printReceipt } from '../src/lib/printInvoice.ts';

test('only saved payments print an original and one watermarked copy', async () => {
  const payment = { id: 27, paymentMethod: 'TRANSFER', paymentDate: '2026-12-01T18:00:00Z', amountPaid: '1234.50' };
  const invoice = { id: 81, invoiceDate: '2026-11-30', paymentStatus: 'PAID', grandTotal: '2000',
    monthlyContract: { roomId: 101, customer: { fullName: 'A <B>' } }, payments: [payment] };
  let html;
  let printed = 0;
  globalThis.window = { open: () => ({
    document: { write: text => { html = text; }, close() {}, fonts: { ready: Promise.resolve() },
      querySelectorAll: () => [{ getBoundingClientRect: () => ({ height: 990 }) }] },
    getComputedStyle: () => ({ minHeight: '1005px' }), print: () => printed++,
  }) };
  try {
    assert.equal(printReceipt({ ...invoice, paymentStatus: 'PENDING' }, 27), false);
    assert.equal(printReceipt(invoice, 28), false);
    assert.equal(html, undefined);
    assert.equal(printReceipt(invoice, 27), true);
    await Promise.resolve();
    assert.equal(printed, 1);
    const pages = html.split('<div class="page">').slice(1);
    assert.equal(pages.length, 2);
    assert.match(pages[0], /ต้นฉบับ/);
    assert.doesNotMatch(pages[0], /ใบเสร็จฉบับนี้เป็นสำเนา/);
    assert.match(pages[1], /ใบเสร็จฉบับนี้เป็นสำเนา/);
    for (const page of pages) {
      assert.doesNotMatch(page, /RC-27|เลขที่ใบเสร็จ|#81/);
      assert.match(page, /ชำระตามใบแจ้งหนี้<br\/>ประจำเดือน/);
      assert.match(page, /1,234.50/);
      assert.doesNotMatch(page, /วิธีชำระ|โอนเงิน|รอชำระ/);
      assert.match(page, /ประจำเดือน ธันวาคม 2569/);
      assert.match(page, /วันที่รับเงิน \.{10} \/ \.{10} \/ \.{10}/);
      assert.doesNotMatch(page, /2 ธันวาคม/);
      assert.match(page, /A &lt;B&gt;/);
      assert.doesNotMatch(page, /2,000|กรุณาโอนเงิน/);
    }
    const zero = { ...invoice, payments: [{ ...payment, amountPaid: '0.00' }] };
    assert.equal(printReceipt(zero, 27), false);
    assert.equal(printReceipt({ ...zero, grandTotal: 0 }, 27), true);
    await Promise.resolve();
    assert.match(html, /0\.00/);
  } finally {
    delete globalThis.window;
  }
});
