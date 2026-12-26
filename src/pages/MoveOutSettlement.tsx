import { focusInvalid } from '../lib/focusInvalid';
import { Loading } from '../component/Loading';
import React, { useState, useEffect } from 'react';
import { DoorOpen, Plus } from 'lucide-react';
import { Button } from '../component/ui/button';
import { Input } from '../component/ui/input';
import { Select } from '../component/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../component/dialog';
import api from '../lib/axios';
import { useToast } from '../context/ToastContext';

interface Settlement {
  id: number;
  contractId: number;
  moveOutDate: string;
  totalDeposit: number;
  damageDeduction: number;
  cleaningFee: number;
  outstandingBalance: number;
  netRefund: number;
  refundStatus: string;
  contract?: {
    id: number;
    roomId: number;
    monthlyRentRate: number;
    customer?: { fullName: string; phone: string };
    room?: { roomNumber: number };
  };
}

interface ActiveContract {
  id: number;
  roomId: number;
  customerId: number;
  depositAmount: number;
  monthlyRentRate: number;
  contractStatus: string;
  customer?: { fullName: string };
  room?: { roomNumber: number };
}

interface InvoiceSummary {
  id: number;
  monthlyContractId: number | string;
  grandTotal?: number | string;
  totalAmount?: number | string;
  total?: number | string;
  paymentStatus: string;
  outstandingBalance?: number | string;
  remainingBalance?: number | string;
  balanceDue?: number | string;
  amountDue?: number | string;
  payments?: { amountPaid?: number | string; paidAmount?: number | string; amount?: number | string }[];
}

interface InvoiceDetail {
  id: number;
  grandTotal?: number | string;
  totalAmount?: number | string;
  total?: number | string;
  outstandingBalance?: number | string;
  remainingBalance?: number | string;
  balanceDue?: number | string;
  amountDue?: number | string;
  payments?: { amountPaid?: number | string; paidAmount?: number | string; amount?: number | string }[];
}

const toNumber = (value: unknown): number => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'string') {
    const normalized = value.replace(/,/g, '').trim();
    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
};

const calculatePaidTotal = (payments: Array<{ amountPaid?: number | string; paidAmount?: number | string; amount?: number | string }> = []): number => {
  return payments.reduce((sum, payment) => {
    const paid = toNumber(payment.amountPaid ?? payment.paidAmount ?? payment.amount ?? 0);
    return sum + paid;
  }, 0);
};

const calculateInvoiceOutstanding = (invoice: InvoiceSummary | InvoiceDetail): number => {
  const directOutstanding = toNumber(
    invoice.outstandingBalance ?? invoice.remainingBalance ?? invoice.balanceDue ?? invoice.amountDue ?? 0
  );
  if (directOutstanding > 0) return directOutstanding;

  const total = toNumber(invoice.grandTotal ?? invoice.totalAmount ?? invoice.total ?? 0);
  const paid = calculatePaidTotal(invoice.payments || []);
  return Math.max(total - paid, 0);
};

export const MoveOutSettlement: React.FC = () => {
  const { addToast } = useToast();
  const [showErrors, setShowErrors] = useState(false);
  const [settlements, setSettlements] = useState<Settlement[]>([]);
  const [contracts, setContracts] = useState<ActiveContract[]>([]);
  const [loading, setLoading] = useState(true);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const now = new Date();
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth());
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [contractSearch, setContractSearch] = useState('');
  const [showDropdown, setShowDropdown] = useState(false);
  const [loadingDeposit, setLoadingDeposit] = useState(false);
  const [loadingOutstanding, setLoadingOutstanding] = useState(false);
  const [form, setForm] = useState({
    contractId: '',
    moveOutDate: new Date().toISOString().split('T')[0],
    totalDeposit: '',
    damageDeduction: '0',
    cleaningFee: '0',
    outstandingBalance: '0',
  });

  useEffect(() => { fetchData(); }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [settRes, contRes] = await Promise.all([
        api.get('/move-out-settlements'),
        api.get('/monthly-contracts'),
      ]);
      setSettlements(settRes.data);
      const existingContractIds = new Set(settRes.data.map((s: Settlement) => s.contractId));
      const available = (contRes.data || []).filter(
        (c: ActiveContract) =>
          (c.contractStatus === 'ACTIVE' || c.contractStatus === 'NOTICE') &&
          !existingContractIds.has(c.id)
      );
      setContracts(available);
    } catch {
      addToast('ไม่สามารถโหลดข้อมูลได้', 'error');
    } finally {
      setLoading(false);
    }
  };

  const filteredContracts = contracts.filter((c) => {
    const q = contractSearch.toLowerCase();
    return String(c.room?.roomNumber).includes(q) || (c.customer?.fullName || '').toLowerCase().includes(q);
  }).sort((a, b) => a.roomId - b.roomId);

  const handleContractChange = async (contractId: string, label: string) => {
    setShowDropdown(false);
    setContractSearch(label);
    setForm((f) => ({ ...f, contractId, totalDeposit: '', outstandingBalance: '0' }));
    if (!contractId) return;

    const cached = contracts.find((c) => c.id === Number(contractId));
    if (cached?.depositAmount !== undefined && Number(cached.depositAmount) > 0) {
      setForm((f) => ({ ...f, totalDeposit: String(Number(cached.depositAmount)) }));
    }

    try {
      setLoadingDeposit(!(cached?.depositAmount !== undefined && Number(cached.depositAmount) > 0));
      setLoadingOutstanding(true);

      const [invoiceListRes, contractRes] = await Promise.all([
        api.get('/invoices'),
        api.get(`/monthly-contracts/${contractId}`),
      ]);

      const invoiceList = Array.isArray(invoiceListRes.data)
        ? (invoiceListRes.data as InvoiceSummary[])
        : [];

      const fromList = invoiceList.filter(
        (inv) => Number(inv.monthlyContractId) === Number(contractId)
      );
      const fromContract = Array.isArray(contractRes.data?.invoices)
        ? (contractRes.data.invoices as InvoiceSummary[])
        : [];

      const mergedMap = new Map<number, InvoiceSummary>();
      [...fromList, ...fromContract].forEach((inv) => {
        mergedMap.set(Number(inv.id), inv);
      });
      const contractInvoices = Array.from(mergedMap.values());

      const invoiceDetails = contractInvoices.length > 0
        ? await Promise.all(
            contractInvoices.map(async (inv) => {
              try {
                const res = await api.get(`/invoices/${inv.id}`);
                return res.data as InvoiceDetail;
              } catch {
                return inv as InvoiceDetail;
              }
            })
          )
        : [];

      const deposit = Number(contractRes.data?.depositAmount) || 0;
      const fromContractDirect = toNumber(
        contractRes.data?.outstandingBalance ??
        contractRes.data?.remainingBalance ??
        contractRes.data?.balanceDue ??
        contractRes.data?.totalOutstanding ??
        contractRes.data?.unpaidAmount
      );

      const calculatedOutstanding = (invoiceDetails.length > 0 ? invoiceDetails : contractInvoices).reduce(
        (sum, invoice) => sum + calculateInvoiceOutstanding(invoice),
        0
      );
      const outstanding = Math.max(fromContractDirect, calculatedOutstanding);

      setForm((f) => ({
        ...f,
        contractId,
        totalDeposit: String(deposit),
        outstandingBalance: String(outstanding),
      }));
    } catch {
      addToast('ไม่สามารถดึงข้อมูลเงินประกันห้อง/ยอดค้างชำระได้', 'error');
    } finally {
      setLoadingDeposit(false);
      setLoadingOutstanding(false);
    }
  };

  const calcNetRefund = () => {
    const deposit = parseFloat(form.totalDeposit) || 0;
    const damage = parseFloat(form.damageDeduction) || 0;
    const cleaning = parseFloat(form.cleaningFee) || 0;
    const outstanding = parseFloat(form.outstandingBalance) || 0;
    return deposit - damage - cleaning - outstanding;
  };

  const handleCreate = async () => {
    try {
      if (!form.contractId) {
        setShowErrors(true);
        focusInvalid();
        addToast('กรุณาเลือกสัญญา', 'warning');
        return;
      }
      await api.post('/move-out-settlements', {
        contractId: Number(form.contractId),
        moveOutDate: form.moveOutDate,
        totalDeposit: parseFloat(form.totalDeposit) || 0,
        damageDeduction: parseFloat(form.damageDeduction) || 0,
        cleaningFee: parseFloat(form.cleaningFee) || 0,
        outstandingBalance: parseFloat(form.outstandingBalance) || 0,
        netRefund: calcNetRefund(),
      });
      addToast('สร้างรายการย้ายออกสำเร็จ', 'success');
      setIsDialogOpen(false);
      fetchData();
    } catch (err: any) {
      addToast(err.response?.data?.error || 'เกิดข้อผิดพลาด', 'error');
    }
  };

  const handleRefund = async (id: number) => {
    try {
      await api.put(`/move-out-settlements/${id}`, { refundStatus: 'REFUNDED' });
      addToast('อัปเดตสถานะคืนเงินสำเร็จ', 'success');
      fetchData();
    } catch {
      addToast('เกิดข้อผิดพลาด', 'error');
    }
  };

  const formatDate = (d: string) =>
    new Date(d).toLocaleDateString('th-TH', { year: 'numeric', month: 'long', day: 'numeric' });

  const fmt = (n: number) => n.toLocaleString('th-TH', { minimumFractionDigits: 2 });

  const THAI_MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
  const buddhistYears = Array.from({ length: 5 }, (_, i) => now.getFullYear() - 2 + i);

  const filteredSettlements = settlements.filter((s) => {
    const d = new Date(s.moveOutDate);
    return d.getMonth() === selectedMonth && d.getFullYear() === selectedYear;
  }).sort((a, b) => (a.contract?.roomId ?? Infinity) - (b.contract?.roomId ?? Infinity));

  if (loading) return <Loading />;

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-gradient-to-r from-sky-50 via-white to-emerald-50 border border-sky-100 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-indigo-100 rounded-xl flex items-center justify-center">
              <DoorOpen size={20} className="text-indigo-600" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-gray-800">จัดการการย้ายออก</h1>
              <p className="text-sm text-gray-500">สรุปรายการย้ายออกและติดตามสถานะการคืนเงิน</p>
            </div>
          </div>
          <Button
            onClick={() => {
              setForm({ contractId: '', moveOutDate: new Date().toISOString().split('T')[0], totalDeposit: '', damageDeduction: '0', cleaningFee: '0', outstandingBalance: '0' });
              setContractSearch('');
              setShowDropdown(false);
              setShowErrors(false);
              setIsDialogOpen(true);
            }}
            className="flex items-center gap-2"
            disabled={contracts.length === 0}
          >
            <Plus size={20} /> สร้างรายการย้ายออก
          </Button>
        </div>
      </div>

      <div className="space-y-4">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex flex-wrap items-end gap-4">
          <div className="min-w-[160px]">
            <label className="block text-sm font-medium text-gray-700 mb-1">เดือน</label>
            <Select value={selectedMonth} onChange={(e) => setSelectedMonth(Number(e.target.value))}>
              {THAI_MONTHS.map((m, i) => (
                <option key={i} value={i}>{m}</option>
              ))}
            </Select>
          </div>
          <div className="min-w-[160px]">
            <label className="block text-sm font-medium text-gray-700 mb-1">ปี (ค.ศ.)</label>
            <Select value={selectedYear} onChange={(e) => setSelectedYear(Number(e.target.value))}>
              {buddhistYears.map((y) => (
                <option key={y} value={y}>{y + 543} ({y})</option>
              ))}
            </Select>
          </div>
        </div>

        <section className="bg-white rounded-3xl border border-slate-200 shadow-xl shadow-slate-200/50 overflow-hidden">
          <div className="p-6 border-b border-slate-100 flex items-center gap-3">
            <div className="w-2 h-6 rounded-full bg-blue-400" />
            <h3 className="text-lg font-bold text-slate-800">
              รายการย้ายออก ({filteredSettlements.length} รายการ)
            </h3>
          </div>

          {filteredSettlements.length === 0 ? (
            <div className="px-6 py-12 text-center text-slate-400 italic">ไม่มีรายการในเดือนที่เลือก</div>
          ) : (
            <div className="data-grid overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-left border-b border-slate-50 bg-slate-50/20">
                    <th className="px-6 py-4 text-[11px] font-bold text-slate-400 uppercase tracking-widest">ห้อง</th>
                    <th className="px-6 py-4 text-[11px] font-bold text-slate-400 uppercase tracking-widest">ลูกค้า</th>
                    <th className="px-6 py-4 text-[11px] font-bold text-slate-400 uppercase tracking-widest">วันย้ายออก</th>
                    <th className="px-6 py-4 text-[11px] font-bold text-slate-400 uppercase tracking-widest text-right">เงินประกันห้อง</th>
                    <th className="px-6 py-4 text-[11px] font-bold text-slate-400 uppercase tracking-widest text-right">หักค่าเสียหาย</th>
                    <th className="px-6 py-4 text-[11px] font-bold text-slate-400 uppercase tracking-widest text-right">คืนสุทธิ</th>
                    <th className="px-6 py-4 text-[11px] font-bold text-slate-400 uppercase tracking-widest text-center">สถานะ</th>
                    <th className="px-6 py-4 text-[11px] font-bold text-slate-400 uppercase tracking-widest text-center">จัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {filteredSettlements.map((s) => (
                    <tr key={s.id} className="hover:bg-emerald-50/30 transition-colors">
                      <td className="px-6 py-4 font-black text-slate-700">{s.contract?.room?.roomNumber ?? '-'}</td>
                      <td className="px-6 py-4">
                        <p className="font-bold text-slate-800">{s.contract?.customer?.fullName ?? '-'}</p>
                        <p className="text-[11px] text-slate-400 font-medium">{s.contract?.customer?.phone ?? '-'}</p>
                      </td>
                      <td className="px-6 py-4 text-sm text-slate-500 italic">{formatDate(s.moveOutDate)}</td>
                      <td className="px-6 py-4 text-right font-bold text-slate-700">฿{fmt(s.totalDeposit)}</td>
                      <td className="px-6 py-4 text-right font-bold text-red-600">฿{fmt((+s.damageDeduction || 0) + (+s.cleaningFee || 0) + (+s.outstandingBalance || 0))} </td>
                      <td className="px-6 py-4 text-right font-bold text-emerald-600">฿{fmt(s.netRefund)}</td>
                      <td className="px-6 py-4 text-center">
                        <span className={`px-2 py-1 rounded-full text-xs font-semibold ${s.refundStatus === 'REFUNDED' ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}>
                          {s.refundStatus === 'REFUNDED' ? 'คืนแล้ว' : 'รอคืน'}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-center">
                        {s.refundStatus === 'PENDING' && (
                          <Button size="sm" onClick={() => handleRefund(s.id)} className="text-xs">
                            คืนเงินแล้ว
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>สร้างรายการย้ายออก</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div>
              <label className="text-sm font-medium">สัญญาเช่า *</label>
              <div className="relative">
                <input
                  type="text"
                  placeholder="ค้นหาห้อง หรือชื่อลูกค้า..."
                  aria-invalid={showErrors && !form.contractId} value={contractSearch}
                  onChange={(e) => { setContractSearch(e.target.value); setShowDropdown(true); }}
                  onFocus={() => setShowDropdown(true)}
                  onBlur={() => setTimeout(() => setShowDropdown(false), 150)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                />
                {showDropdown && filteredContracts.length > 0 && (
                  <div className="absolute z-20 w-full mt-1 bg-white border border-gray-200 rounded-lg shadow-lg max-h-48 overflow-y-auto">
                    {filteredContracts.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => handleContractChange(String(c.id), `ห้อง ${c.room?.roomNumber} - ${c.customer?.fullName}`)}
                        className="w-full text-left px-4 py-2.5 hover:bg-blue-50 text-sm border-b last:border-0"
                      >
                        <span className="font-medium">ห้อง {c.room?.roomNumber}</span>
                        <span className="text-gray-500 ml-2">{c.customer?.fullName}</span>
                      </button>
                    ))}
                  </div>
                )}
                {showDropdown && contractSearch && filteredContracts.length === 0 && (
                  <div className="absolute z-20 w-full mt-1 bg-white border border-gray-200 rounded-lg shadow-lg px-4 py-3 text-sm text-gray-400">
                    ไม่พบสัญญาที่ตรงกัน
                  </div>
                )}
              </div>
              {form.contractId && (
                <p className="mt-1 text-xs text-blue-600">เลือกแล้ว: {contractSearch}</p>
              )}
            </div>
            <div>
              <label className="text-sm font-medium">วันย้ายออก *</label>
              <Input type="date" value={form.moveOutDate} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, moveOutDate: e.target.value })} />
            </div>
            <div>
              <label className="text-sm font-medium">เงินประกันห้อง {loadingDeposit && <span className="text-xs text-gray-400 font-normal">(กำลังโหลด...)</span>}</label>
              <Input type="number" value={form.totalDeposit} placeholder={loadingDeposit ? 'กำลังดึงข้อมูล...' : '0'} disabled={loadingDeposit} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, totalDeposit: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-sm font-medium">หักค่าเสียหาย</label>
                <Input type="number" value={form.damageDeduction} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, damageDeduction: e.target.value })} />
              </div>
              <div>
                <label className="text-sm font-medium">ค่าทำความสะอาด</label>
                <Input type="number" value={form.cleaningFee} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, cleaningFee: e.target.value })} />
              </div>
            </div>
            <div>
              <label className="text-sm font-medium">ยอดค้างชำระ {loadingOutstanding && <span className="text-xs text-gray-400 font-normal">(กำลังโหลด...)</span>}</label>
              <Input type="number" value={form.outstandingBalance} placeholder={loadingOutstanding ? 'กำลังดึงข้อมูล...' : '0'} disabled={loadingOutstanding} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, outstandingBalance: e.target.value })} />
            </div>
            <div className="p-3 bg-green-50 rounded-lg">
              <div className="flex justify-between items-center">
                <span className="text-sm font-semibold text-green-700">ยอดคืนสุทธิ</span>
                <span className="text-lg font-bold text-green-700">{fmt(calcNetRefund())} บาท</span>
              </div>
            </div>
            <Button disabled={loadingDeposit || loadingOutstanding} aria-keyshortcuts="Control+s Meta+s" onClick={handleCreate} className="w-full">บันทึก</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};
