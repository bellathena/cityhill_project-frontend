import { getContractFloor, invoicePaymentState, satang } from './billing.ts';
import { canPrintAdvance, validReceiptPayment, type ReceiptEntry, type ReceiptInvoice } from './printInvoice.ts';

export function receiptList(invoices: ReceiptInvoice[], period: string, floor: string) {
  const entries: ReceiptEntry[] = [];
  const excluded: number[] = [];
  let total = 0;
  for (const invoice of invoices) {
    if (!invoice.invoiceDate.startsWith(period)) continue;
    const contract = invoice.monthlyContract;
    if (floor !== 'all' && getContractFloor(contract) !== Number(floor)) continue;
    const payments = invoice.payments;
    if (!contract?.customer?.fullName) {
      excluded.push(invoice.id);
      continue;
    }
    if (invoice.paymentStatus !== 'PAID') {
      if (canPrintAdvance(invoice)) {
        entries.push({ invoice, payment: null });
        total += invoicePaymentState(invoice).balance;
      } else excluded.push(invoice.id);
      continue;
    }
    if (!payments?.length || invoicePaymentState(invoice).mismatch ||
        !payments.every(p => validReceiptPayment(invoice, p))) {
      excluded.push(invoice.id);
      continue;
    }
    for (const payment of payments) {
      entries.push({ invoice, payment });
      total += satang(payment.amountPaid);
    }
  }
  entries.sort((a, b) => a.invoice.monthlyContract!.roomId - b.invoice.monthlyContract!.roomId ||
    a.invoice.id - b.invoice.id || (a.payment && b.payment
      ? Date.parse(a.payment.paymentDate) - Date.parse(b.payment.paymentDate) || a.payment.id - b.payment.id
      : 0));
  return { entries, total, excluded };
}
