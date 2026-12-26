import { invoiceAmounts } from '../lib/billing';
import { Loading } from '../component/Loading';
import React from 'react';
import { CreditCard, Printer, Receipt, Trash2, Edit2, Check, X } from 'lucide-react';
import { Button } from './ui/button';
import { ThaiDateField } from './ui/ThaiDateField';

interface InvoiceContractInfo {
  startDate: string;
  endDate?: string;
  id: number;
  roomId: number;
  customerId: number;
  monthlyRentRate: number;
  contractStatus: string;
  customer?: { fullName: string; phone: string };
  room?: { roomNumber: number };
}

interface InvoiceItem {
  id: number;
  monthlyContractId: number;
  invoiceDate: string;
  dueDate: string;
  grandTotal: number;
  paymentStatus: string;
  monthlyContract?: InvoiceContractInfo;
  payments?: { id: number; amountPaid: number; paymentMethod: string; paymentDate: string }[];
}

interface BillingInvoiceTableProps {
  loading: boolean;
  invoices: InvoiceItem[];
  title: string;
  emptyMessage: string;
  accentColorClass?: string;
  formatDate: (d: string) => string;
  fmt: (n: number) => string;
  statusBadge: (status: string) => React.ReactNode;
  onPay: (invoiceId: number) => void;
  onPrint: (invoice: InvoiceItem) => void;
  onReceipt: (invoice: InvoiceItem) => void;
  onDelete: (invoiceId: number) => void;
  editingInvoiceDateId?: number | null;
  editingInvoiceDateValue?: string;
  onEditInvoiceDate?: (invoice: InvoiceItem) => void;
  onSaveInvoiceDate?: (id: number, date: string) => void;
  onCancelEditInvoiceDate?: () => void;
}

export const BillingInvoiceTable: React.FC<BillingInvoiceTableProps> = ({
  loading,
  invoices,
  title,
  emptyMessage,
  accentColorClass = 'bg-blue-400',
  formatDate,
  fmt,
  statusBadge,
  onPay,
  onPrint,
  onReceipt,
  onDelete,
  editingInvoiceDateId,
  editingInvoiceDateValue,
  onEditInvoiceDate,
  onSaveInvoiceDate,
  onCancelEditInvoiceDate,
}) => {
  return (
    <section className="bg-white rounded-3xl border border-slate-200 shadow-xl shadow-slate-200/50 overflow-hidden">
      <div className="p-6 border-b border-slate-100 flex items-center gap-3">
        <div className={`w-2 h-6 rounded-full ${accentColorClass}`} />
        <h2 className="text-lg font-bold text-slate-800">{title}</h2>
      </div>

      {loading ? (
        <Loading />
      ) : invoices.length === 0 ? (
        <div className="px-6 py-12 text-center text-slate-400 italic">{emptyMessage}</div>
      ) : (
        <div className="data-grid overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="text-left border-b border-slate-50 bg-slate-50/20">
                <th className="px-6 py-4 text-[11px] font-bold text-slate-400 uppercase tracking-widest">ห้อง</th>
                <th className="px-6 py-4 text-[11px] font-bold text-slate-400 uppercase tracking-widest">ผู้เช่า</th>
                <th className="px-6 py-4 text-[11px] font-bold text-slate-400 uppercase tracking-widest">วันที่ออกบิล</th>
                <th className="px-6 py-4 text-[11px] font-bold text-slate-400 uppercase tracking-widest">วันครบกำหนด</th>
                <th className="px-6 py-4 text-[11px] font-bold text-slate-400 uppercase tracking-widest text-right">ยอดรวม</th>
                <th className="px-6 py-4 text-[11px] font-bold text-slate-400 uppercase tracking-widest text-center">สถานะ</th>
                <th className="px-6 py-4 text-[11px] font-bold text-slate-400 uppercase tracking-widest text-center">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {invoices.map((inv) => {
                const contract = inv.monthlyContract;
                const { paid, balance } = invoiceAmounts(inv);
                const closed = inv.paymentStatus === 'PAID';
                const locked = closed || !!inv.payments?.length;
                const mismatch = closed ? balance !== 0 : balance <= 0;
                return (
                  <tr key={inv.id} className="hover:bg-emerald-50/30 transition-colors">
                    <td className="px-6 py-4 font-black text-slate-700">{contract?.room?.roomNumber ?? '-'}</td>
                    <td className="px-6 py-4">
                      <p className="font-bold text-slate-800">{contract?.customer?.fullName ?? '-'}</p>
                      <p className="text-[11px] text-slate-400 font-medium">{contract?.customer?.phone ?? '-'}</p>
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-500 italic">
                      {!locked && editingInvoiceDateId === inv.id ? (
                        <div className="flex items-center gap-2">
                          <ThaiDateField
                            value={editingInvoiceDateValue ?? inv.invoiceDate}
                            onChange={(value) =>
                              onEditInvoiceDate?.({ ...inv, invoiceDate: value })
                            }
                            className="w-44 text-xs py-1"
                            autoFocus
                          />
                          <button
                            onClick={() => onSaveInvoiceDate?.(inv.id, editingInvoiceDateValue ?? inv.invoiceDate)}
                            className="p-1 hover:bg-green-100 rounded-lg text-green-600"
                            title="บันทึก"
                          >
                            <Check size={14} />
                          </button>
                          <button
                            onClick={() => onCancelEditInvoiceDate?.()}
                            className="p-1 hover:bg-red-100 rounded-lg text-red-600"
                            title="ยกเลิก"
                          >
                            <X size={14} />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <span>{formatDate(inv.invoiceDate)}</span>
                          {!locked && <button
                            onClick={() => onEditInvoiceDate?.(inv)}
                            className="p-1 hover:bg-blue-100 rounded-lg text-blue-600"
                            title="แก้ไขวันที่ออกบิล"
                          >
                            <Edit2 size={12} />
                          </button>}
                        </div>
                      )}
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-500 italic">{formatDate(inv.dueDate)}</td>
                    <td className="px-6 py-4 text-right font-bold text-emerald-600">฿{fmt(Number(inv.grandTotal))}</td>
                    <td className="px-6 py-4 text-center">
                      {statusBadge(mismatch ? 'CHECK' : !closed && paid > 0 ? 'PARTIAL' : inv.paymentStatus)}
                      {!closed && paid > 0 && balance > 0 && <p className="mt-1 text-sm whitespace-nowrap">
                        {inv.paymentStatus === 'OVERDUE' && 'เกินกำหนด · '}ค้าง ฿{fmt(balance / 100)}
                      </p>}
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex justify-center items-center gap-1">
                        {(!closed || mismatch) && (
                          <button
                            onClick={() => onPay(inv.id)}
                            className="p-2 hover:bg-green-100 rounded-lg text-green-600"
                            title={mismatch ? 'ตรวจสอบประวัติรับเงิน' : 'บันทึกการชำระเงิน'}
                          >
                            <CreditCard size={16} />
                          </button>
                        )}
                        {closed && !mismatch && !!inv.payments?.length && (
                          <button
                            onClick={() => onReceipt(inv)}
                            className="flex items-center gap-1 whitespace-nowrap rounded-lg p-2 text-emerald-700 hover:bg-emerald-50"
                            title={inv.payments.length === 1 ? 'พิมพ์ใบเสร็จต้นฉบับและสำเนา' : 'เลือกใบเสร็จจากประวัติการชำระ'}
                          >
                            <Receipt size={16} /> ใบเสร็จ
                          </button>
                        )}
                        <button
                          onClick={() => onPrint(inv)}
                          className="p-2 hover:bg-blue-100 rounded-lg text-blue-600"
                          title="พิมพ์ใบแจ้งหนี้"
                        >
                          <Printer size={16} />
                        </button>
                        {!locked && <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => onDelete(inv.id)}
                          className="text-slate-400 hover:text-red-600 hover:bg-red-50"
                          title="ลบใบแจ้งหนี้"
                        >
                          <Trash2 size={16} /> ลบ
                        </Button>}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
