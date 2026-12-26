import test from 'node:test';
import assert from 'node:assert/strict';
import { printInvoice, printAllInvoices } from '../src/lib/printInvoice.ts';

test('single and batch invoices show complete meter pairs only on their own charges', async () => {
  const bill = {
    roomNumber: '102', customerName: 'Test', createdAt: '2026-12-01', month: 11, year: 2569,
    rent: 1000, electricityUnits: 8, electricityAmount: 64, waterUnits: 2.5, waterAmount: 50, total: 1114,
    electricityReadings: [{ previousReading: '13092.00', currentReading: '13100' }],
    waterReadings: [{ previousReading: 0, currentReading: '2.50' }],
  };
  let html;
  globalThis.window = { open: () => ({
    document: { write: text => { html = text; }, close() {}, fonts: { ready: Promise.resolve() }, querySelectorAll: () => [] },
    print() {},
  }) };
  try {
    printInvoice(bill);
    assert.match(html, /<caption>รายการประจำเดือน มกราคม 2570<\/caption>/);
    assert.match(html, /ค่าไฟฟ้า <span class="meter">\(ก่อน 13092 หลัง 13100\)<\/span><\/th>\s*<td>8<\/td>\s*<td>64.00<\/td>/);
    assert.match(html, /ค่าน้ำ <span class="meter">\(ก่อน 0 หลัง 2.5\)/);
    assert.match(html, /1,114\.00/);
    printAllInvoices([bill, { ...bill, roomNumber: '103', month: 10, createdAt: '2026-11-01', electricityReadings: [], waterReadings: [{ previousReading: null, currentReading: 8 }] }]);
    const pages = html.split('<div class="page">').slice(1);
    assert.equal(pages.length, 2);
    assert.match(pages[0], /รายการประจำเดือน มกราคม 2570/);
    assert.match(pages[1], /รายการประจำเดือน ธันวาคม 2569/);
    assert.match(pages[0], /ก่อน 13092 หลัง 13100/);
    assert.doesNotMatch(pages[1], /class="meter"/);
  } finally {
    delete globalThis.window;
  }
});
