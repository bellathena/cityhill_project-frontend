export const satang = (value: number | string) => Math.round(Number(value) * 100);

export function invoiceAmounts(invoice: {
  grandTotal: number | string;
  payments?: { amountPaid: number | string }[];
}) {
  const amount = satang(invoice.grandTotal);
  const paid = (invoice.payments ?? []).reduce((sum, p) => sum + satang(p.amountPaid), 0);
  return { amount, paid, balance: amount - paid };
}

export function invoicePaymentState(invoice: Parameters<typeof invoiceAmounts>[0] & { paymentStatus: string }) {
  const totals = invoiceAmounts(invoice);
  const closed = invoice.paymentStatus === 'PAID';
  const zeroBill = totals.amount === 0 && !invoice.payments?.length && !closed;
  const mismatch = closed ? totals.balance !== 0 : totals.balance <= 0 && !zeroBill;
  return { ...totals, closed, zeroBill, mismatch };
}

export function paymentError(value: string, balance: number, zeroBill = false) {
  if (zeroBill && balance === 0) return /^0{1,8}(\.0{1,2})?$/.test(value) ? undefined : 'บิลนี้รับชำระได้เฉพาะ 0 บาท';
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(value) || satang(value) <= 0)
    return 'กรอกจำนวนเงินมากกว่า 0 บาท ทศนิยมไม่เกิน 2 ตำแหน่ง';
  if (satang(value) > balance) return 'ยอดรับเกินยอดคงเหลือ';
}

export function getContractFloor(contract?: { room?: { roomNumber: number; floor?: number | string } }) {
  const floor = Number(contract?.room?.floor);
  if (Number.isFinite(floor) && contract?.room?.floor != null) return floor;
  const derived = Math.floor(Number(contract?.room?.roomNumber) / 100);
  return derived > 0 ? derived : undefined;
}

export function inPeriod(c: { startDate: string; endDate?: string }, period: string) {
  return c.startDate?.slice(0, 7) <= period && (!c.endDate || c.endDate.slice(0, 7) >= period);
}

export function previewBills(
  contracts: { id: number; roomId: number; startDate: string; endDate?: string; contractStatus: string;
    monthlyRentRate: number; room?: { roomNumber: number; floor?: number | string } }[],
  invoices: { monthlyContractId: number; invoiceDate: string }[],
  usages: { roomId: number; monthlyContractId: number | null; month: number; year: number; uTypeId: number; utilityUnit: number | string }[],
  utilities: { id: number; ratePerUnit: number | string; useMeter: boolean; uType: string }[],
  period: string, floor: string,
) {
  const [year, month] = period.split('-').map(Number);
  const existing = new Set(invoices.filter(i => i.invoiceDate.startsWith(period)).map(i => i.monthlyContractId));
  return contracts.filter(c => ['ACTIVE', 'NOTICE'].includes(c.contractStatus) && inPeriod(c, period)
    && (floor === 'all' || getContractFloor(c) === Number(floor)) && !existing.has(c.id))
    .sort((a, b) => a.roomId - b.roomId)
    .map(c => {
      const records = usages.filter(u => u.roomId === c.roomId && u.year === year && u.month === month &&
        (u.monthlyContractId == null || u.monthlyContractId === c.id));
      const missing: string[] = [];
      // Units and rates each have two decimal places. Round once per bill.
      let cost = 0;
      for (const type of utilities) {
        const record = records.find(u => u.uTypeId === type.id);
        if (record) cost += satang(record.utilityUnit) * satang(type.ratePerUnit);
        else if (type.useMeter) missing.push(type.uType);
      }
      return { monthlyContractId: c.id, roomId: c.roomId, missing, total: satang(c.monthlyRentRate) + Math.round(cost / 100) };
    });
}
