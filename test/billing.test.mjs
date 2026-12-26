import test from 'node:test';
import assert from 'node:assert/strict';
import { previewBills, invoiceAmounts, invoicePaymentState, paymentError } from '../src/lib/billing.ts';
import { draftMonth, readDrafts, storeDrafts } from '../src/lib/meterDrafts.ts';

test('payment input uses exact remaining satang and rejects overpayment', () => {
  const { balance } = invoiceAmounts({ grandTotal: '4000.10', payments: [{ amountPaid: 1000.05 }, { amountPaid: '500.05' }] });
  assert.equal(balance, 250000);
  assert.equal(paymentError('2500.00', balance), undefined);
  assert.equal(paymentError('0.01', balance), undefined);
  for (const value of ['2500.01', '2e3', '', '0', '-1', '0.001']) assert.ok(paymentError(value, balance));
});

test('preview respects month overlap, floor, status, existing invoices, tenant and missing meters', () => {
  const contract = { roomId: 102, room: { roomNumber: 102, floor: '2' }, startDate: '2026-12-31T00:00:00.000Z',
    monthlyRentRate: 4000, contractStatus: 'ACTIVE' };
  const contracts = [{}, { contractStatus: 'NOTICE', roomId: 103, startDate: '2025-12-01', endDate: '2026-12-01' },
    { contractStatus: 'CLOSED' }, { startDate: '2027-01-01' }, { startDate: '2025-01-01', endDate: '2026-11-30' },
    { room: { roomNumber: 301 } }, {}].map((c, i) => ({ ...contract, ...c, id: i + 1 }));
  const invoices = [{ monthlyContractId: 7, invoiceDate: '2026-12-27' }, { monthlyContractId: 1, invoiceDate: '2026-11-30' }];
  const record = { roomId: 102, month: 12, year: 2026, utilityUnit: '10.50' };
  const usages = [{ ...record, uTypeId: 1, monthlyContractId: null }, { ...record, uTypeId: 2, monthlyContractId: 99 }];
  const types = [{ id: 1, uType: 'ไฟ', useMeter: true, ratePerUnit: '7.01' }, { id: 2, uType: 'น้ำ', useMeter: true, ratePerUnit: 10 }];
  assert.deepEqual(previewBills(contracts, invoices, usages, types, '2026-12', '2'), [
    { monthlyContractId: 1, roomId: 102, total: 407361, missing: ['น้ำ'] },
    { monthlyContractId: 2, roomId: 103, total: 400000, missing: ['ไฟ', 'น้ำ'] },
  ]);
});

test('meter drafts survive navigation by period, omit conflicts and clear after save', () => {
  const data = new Map();
  const dec = '12:1:' + (2026 * 12 + 12);
  const jan = '12:1:' + (2027 * 12 + 1);
  const draft = { base: 'v1', previous: '110', value: '122' };
  globalThis.sessionStorage = { getItem: k => data.get(k), setItem: (k, v) => data.set(k, v), removeItem: k => data.delete(k) };
  try {
    assert.equal(storeDrafts({ [dec]: { ...draft, error: 'network', conflict: {} }, [jan]: draft }), true);
    assert.deepEqual(readDrafts(), { [dec]: draft, [jan]: draft });
    assert.deepEqual(draftMonth(dec), { year: 2026, monthIndex: 11 });
    assert.deepEqual(draftMonth(jan), { year: 2027, monthIndex: 0 });
    storeDrafts({ [jan]: draft });
    assert.deepEqual(readDrafts(), { [jan]: draft });
    storeDrafts({});
    assert.equal(data.size, 0);
    globalThis.sessionStorage.setItem = () => { throw Error('quota'); };
    assert.equal(storeDrafts({ [dec]: draft }), false);
  } finally { delete globalThis.sessionStorage; }
});

test('a zero invoice can be settled once without hiding inconsistent payments', () => {
  const bill = { grandTotal: '0.00', paymentStatus: 'PENDING', payments: [] };
  const state = invoicePaymentState(bill);
  assert.equal(state.mismatch, false);
  assert.equal(paymentError('0.00', state.balance, state.zeroBill), undefined);
  assert.equal(paymentError('0', state.balance, state.zeroBill), undefined);
  for (const input of ['', '1', '-1']) assert.ok(paymentError(input, state.balance, state.zeroBill));
  const settled = invoicePaymentState({ ...bill, paymentStatus: 'PAID', payments: [{ amountPaid: '0' }] });
  assert.ok(settled.closed && !settled.mismatch && !settled.zeroBill);
  assert.ok(invoicePaymentState({ ...bill, payments: [{ amountPaid: 1 }] }).mismatch);
  assert.ok(invoicePaymentState({ ...bill, grandTotal: 1, payments: [{ amountPaid: 1 }] }).mismatch);
});
