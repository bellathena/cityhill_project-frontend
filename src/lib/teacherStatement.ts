import type { CustomerType } from '../types';

export interface StatementInvoice {
  id: number;
  monthlyContractId: number;
  monthlyContract?: { roomId: number; customer?: { fullName: string; customerType?: CustomerType } };
  dueDate: string;
  grandTotal: number | string;
  paymentStatus: string;
  payments?: { amountPaid: number | string }[];
}

const satang = (amount: number | string) => Math.round(Number(amount) * 100);

// The caller supplies one billing month. Never choose between duplicate invoices by date alone.
export function teacherStatement(invoices: StatementInvoice[], choices: Record<number, number>) {
  const groups = new Map<number, StatementInvoice[]>();
  for (const invoice of invoices) {
    if (invoice.monthlyContract?.customer?.customerType !== 'TEACHER') continue;
    const id = invoice.monthlyContractId;
    const group = groups.get(id) ?? [];
    group.push(invoice);
    groups.set(id, group);
  }

  const duplicates: StatementInvoice[][] = [];
  const conflicts: number[] = [];
  const rows: { id: number; room: number; name: string; amount: number; paid: number; balance: number }[] = [];
  for (const [contractId, group] of groups) {
    if (group.length > 1) duplicates.push(group);
    const invoice = group.length === 1 ? group[0] : group.find(i => i.id === choices[contractId]);
    if (!invoice) {
      conflicts.push(contractId);
      continue;
    }
    if (invoice.paymentStatus === 'PAID') continue;
    const amount = satang(invoice.grandTotal);
    const paid = (invoice.payments ?? []).reduce((sum, p) => sum + satang(p.amountPaid), 0);
    const balance = amount - paid;
    if (balance <= 0) continue;
    rows.push({ id: invoice.id, room: invoice.monthlyContract.roomId,
      name: invoice.monthlyContract.customer.fullName, amount, paid, balance });
  }
  rows.sort((a, b) => a.room - b.room || a.id - b.id);
  return { rows, duplicates, conflicts, total: rows.reduce((sum, row) => sum + row.balance, 0) };
}
