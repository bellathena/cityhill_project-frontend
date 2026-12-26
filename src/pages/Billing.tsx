import { Loading } from '../component/Loading';
import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Receipt, Plus, Printer as PrintAll } from 'lucide-react';
import { Button } from '../component/ui/button';
import { Select } from '../component/ui/select';
import { ThaiDateField } from '../component/ui/ThaiDateField';
import { useConfirmation } from '../component/useConfirmation';
import { getContractFloor, previewBills } from '../lib/billing';
import { isAxiosError } from 'axios';
import { TeacherStatement } from '../component/TeacherStatement';
import type { CustomerType } from '../types';
import { BillingInvoiceTable } from '../component/BillingInvoiceTable';
import api from '../lib/axios';
import { useToast } from '../context/ToastContext';
import { printInvoice, printReceipt, printAllInvoices, type Invoice as PrintInvoice, type MeterReading, THAI_MONTHS } from '../lib/printInvoice';

interface UtilityType { id: number; uType: string; ratePerUnit: number; useMeter: boolean; }
interface UsageRecord extends MeterReading { monthlyContractId: number | null; id: number; roomId: number; recordDate: string; utilityUnit: number; uTypeId: number; month: number; year: number; }
interface Contract {
  startDate: string; endDate?: string;
  id: number; roomId: number; customerId: number; monthlyRentRate: number; contractStatus: string;
  customer?: { fullName: string; phone: string; customerType?: CustomerType };
  room?: { roomNumber: number; floor?: number };
}
interface ApiInvoice {
  id: number; monthlyContractId: number; invoiceDate: string; dueDate: string; grandTotal: number; paymentStatus: string;
  monthlyContract?: Contract;
  payments?: { id: number; amountPaid: number; paymentMethod: string; paymentDate: string }[];
}

const Billing = ({ statementOnly = false }: { statementOnly?: boolean }) => {
  const { addToast } = useToast();
  const navigate = useNavigate();
  const now = new Date();
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth());
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [selectedFloor, setSelectedFloor] = useState<string>('all');
  const [selectedInvoiceDate, setSelectedInvoiceDate] = useState(() => {
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    return `${now.getFullYear()}-${mm}-01`;
  });

  const [invoices, setInvoices] = useState<ApiInvoice[]>([]);
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [utilities, setUtilities] = useState<UtilityType[]>([]);
  const [usages, setUsages] = useState<UsageRecord[]>([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [creationProgress, setCreationProgress] = useState('');
  const creating = !!creationProgress;
  const [loading, setLoading] = useState(true);
  const { ask, confirmation } = useConfirmation();
  const [failures, setFailures] = useState<string[]>([]);
  const period = `${selectedYear}-${String(selectedMonth + 1).padStart(2, '0')}`;
  const wrongPeriod = !selectedInvoiceDate.startsWith(period + '-');
  const [editingInvoiceDate, setEditingInvoiceDate] = useState<{ id: number; value: string } | null>(null);

  // Update default invoice date when month/year changes
  useEffect(() => {
    setSelectedInvoiceDate(period + '-01');
    setEditingInvoiceDate(null);
  }, [period]);

  useEffect(() => { setFailures([]); }, [period, selectedFloor]);

  const fetchAll = useCallback(async () => {
    try {
      setLoading(true);
      setLoadFailed(false);
      const [invRes, contRes, utilRes, usageRes] = await Promise.all([
        statementOnly ? null : api.get('/invoices'),
        api.get('/monthly-contracts'),
        statementOnly ? null : api.get('/utilities'),
        statementOnly ? null : api.get('/utility-usages'),
      ]);
      setInvoices(invRes?.data || []);
      setContracts(contRes.data || []);
      setUtilities(utilRes?.data || []);
      setUsages(usageRes?.data || []);
    } catch {
      setLoadFailed(true);
      addToast('ไม่สามารถโหลดข้อมูลได้', 'error');
    } finally {
      setLoading(false);
    }
  }, [addToast, statementOnly]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  // Filter invoices for selected month
  const monthInvoices = invoices.filter(inv => inv.invoiceDate.startsWith(period));

  const floorOptions = Array.from(
    new Set(
      contracts
        .map((c) => getContractFloor(c))
        .filter((floor): floor is number => typeof floor === 'number')
    )
  ).sort((a, b) => a - b);

  const getInvoiceContract = (inv: ApiInvoice): Contract | undefined => {
    if (inv.monthlyContract) return inv.monthlyContract;
    return contracts.find((c) => c.id === inv.monthlyContractId);
  };

  const invoiceRoom = (inv: ApiInvoice) => getInvoiceContract(inv)?.roomId ?? Infinity;
  const filteredMonthInvoices = monthInvoices
    .filter((inv) => {
      if (selectedFloor === 'all') return true;
      const floor = getContractFloor(getInvoiceContract(inv));
      return floor === Number(selectedFloor);
    })
    .sort((a, b) => invoiceRoom(a) - invoiceRoom(b));

  const pendingCount = filteredMonthInvoices.filter((i) => i.paymentStatus === 'PENDING').length;
  const paidCount = filteredMonthInvoices.filter((i) => i.paymentStatus === 'PAID').length;
  const totalAmount = filteredMonthInvoices.reduce((s, i) => s + Number(i.grandTotal), 0);

  // Build breakdown for printing
  const buildPrintInvoice = (inv: ApiInvoice): PrintInvoice => {
    const contract = inv.monthlyContract;
    const roomNumber = contract?.room?.roomNumber ?? 0;
    const customerName = contract?.customer?.fullName ?? '-';
    const rent = contract?.monthlyRentRate ?? 0;
    const invDate = new Date(inv.invoiceDate);

    // Get utility breakdown (match by integer month/year fields)
    const invYear = invDate.getFullYear();
    const invMonth = invDate.getMonth();
    const roomUsages = usages.filter((u) =>
      (u.monthlyContractId == null || u.monthlyContractId === inv.monthlyContractId) &&
      u.roomId === (contract?.roomId ?? -1) && u.month === invMonth + 1 && u.year === invYear
    );

    // Find electricity and water specifically, rest as otherItems
    let electricityUnits = 0, electricityAmount = 0;
    let waterUnits = 0, waterAmount = 0;
    const electricityReadings: MeterReading[] = [];
    const waterReadings: MeterReading[] = [];
    const otherItems: PrintInvoice['otherItems'] = [];

    roomUsages.forEach((u) => {
      const ut = utilities.find((t) => t.id === u.uTypeId);
      if (!ut) return;
      const amount = u.utilityUnit * ut.ratePerUnit;
      const lowerType = ut.uType.toLowerCase();
      if (lowerType.includes('ไฟ') || lowerType.includes('electric')) {
        electricityReadings.push(u);
        electricityUnits += Number(u.utilityUnit);
        electricityAmount += amount;
      } else if (lowerType.includes('น้ำ') || lowerType.includes('water')) {
        waterReadings.push(u);
        waterUnits += Number(u.utilityUnit);
        waterAmount += amount;
      } else {
        otherItems.push({ name: ut.uType, readings: [u], units: Number(u.utilityUnit), amount });
      }
    });

    return {
      id: String(inv.id),
      contractId: inv.monthlyContractId,
      roomNumber: String(roomNumber),
      customerName,
      month: invDate.getMonth(),
      year: invDate.getFullYear() + 543,
      rent,
      electricityReadings,
      waterReadings,
      electricityUnits,
      electricityAmount,
      waterUnits,
      waterAmount,
      otherAmount: otherItems.reduce((s, i) => s + i.amount, 0),
      otherItems: otherItems.length > 0 ? otherItems : undefined,
      total: Number(inv.grandTotal),
      status: inv.paymentStatus as 'PENDING' | 'PAID',
      createdAt: inv.invoiceDate,
    };
  };

  const handleCreateAll = async () => {
    if (creating || loading || loadFailed || wrongPeriod) return;
    const bills = previewBills(contracts, invoices, usages, utilities, period, selectedFloor);
    if (!bills.length) return addToast('ไม่มีสัญญาที่ต้องออกบิลเพิ่มในงวดและชั้นนี้', 'info');
    const dueDate = new Date(Date.UTC(selectedYear, selectedMonth + 1, 5)).toISOString().slice(0, 10);
    const total = bills.reduce((sum, bill) => sum + bill.total, 0);
    const missing = bills.filter(b => b.missing.length).map(b => `ห้อง ${b.roomId} · ${b.missing.join(', ')}`);
    const ok = await ask({
      title: 'ตรวจสอบก่อนสร้างใบแจ้งหนี้',
      description: [
        `${THAI_MONTHS[selectedMonth]} ${selectedYear + 543} · ${selectedFloor === 'all' ? 'ทุกชั้น' : 'ชั้น ' + selectedFloor}`,
        `ออกบิล ${formatDate(selectedInvoiceDate)} · ครบกำหนด ${formatDate(dueDate)}`,
        `${bills.length} บิล · รวม ${fmt(total / 100)} บาท`,
        'ห้อง ' + bills.map(b => b.roomId).join(', '),
        ...(missing.length ? ['','ยังไม่รวมค่ามิเตอร์ที่ไม่ได้จด', ...missing] : []),
      ].join('\n'),
      confirmText: `สร้าง ${bills.length} บิล`,
    });
    if (!ok) return;
    setFailures([]);
    const errors: string[] = [];
    try {
      for (const [index, bill] of bills.entries()) {
        setCreationProgress(`${index + 1}/${bills.length}`);
        try {
          await api.post('/invoices', {
            monthlyContractId: bill.monthlyContractId, period, invoiceDate: selectedInvoiceDate,
            dueDate, grandTotal: bill.total / 100,
          });
        } catch (err) {
          const reason = isAxiosError(err) && err.response?.data?.error;
          errors.push(`ห้อง ${bill.roomId} · ${reason || 'ยืนยันผลไม่ได้ กรุณาตรวจรายการ'}`);
        }
      }
      setFailures(errors);
      addToast(`สร้างใบแจ้งหนี้แล้ว ${bills.length - errors.length}/${bills.length} บิล`, errors.length ? 'warning' : 'success');
      await fetchAll();
    } finally {
      setCreationProgress('');
    }
  };

  const handleDelete = async (id: number) => {
    const bill = invoices.find(i => i.id === id);
    if (!bill || bill.paymentStatus === 'PAID' || bill.payments?.length) return;
    const ok = await ask({
      title: `ลบใบแจ้งหนี้ #${id}?`,
      description: `ห้อง ${getInvoiceContract(bill)?.roomId ?? '—'} · ${THAI_MONTHS[selectedMonth]} ${selectedYear + 543}\nยอด ${fmt(Number(bill.grandTotal))} บาท · ลบแล้วกู้คืนไม่ได้`,
      confirmText: 'ลบบิล', isDangerous: true,
    });
    if (!ok) return;
    try {
      await api.delete(`/invoices/${id}`);
      addToast('ลบใบแจ้งหนี้สำเร็จ', 'success');
    } catch (err) {
      addToast((isAxiosError(err) && err.response?.data?.error) || 'ไม่สามารถลบได้', 'error');
    }
    await fetchAll();
  };

  const handlePrintOne = (inv: ApiInvoice) => printInvoice(buildPrintInvoice(inv));
  const handlePrintAll = () => printAllInvoices(filteredMonthInvoices.map(buildPrintInvoice));

  const handleEditInvoiceDate = (inv: ApiInvoice) => {
    setEditingInvoiceDate({ id: inv.id, value: inv.invoiceDate.slice(0, 10) });
  };

  const handleSaveInvoiceDate = async (id: number, newDate: string) => {
    if (!newDate.startsWith(period + '-')) return addToast('วันที่ออกบิลต้องอยู่ในงวดที่เลือก', 'warning');
    try {
      await api.put(`/invoices/${id}`, { invoiceDate: newDate });
      addToast('อัปเดตวันที่ออกบิลสำเร็จ', 'success');
      setEditingInvoiceDate(null);
      fetchAll();
    } catch (err) {
      addToast((isAxiosError(err) && err.response?.data?.error) || 'ไม่สามารถอัปเดตวันที่ออกบิลได้', 'error');
    }
  };

  const handleCancelEditInvoiceDate = () => {
    setEditingInvoiceDate(null);
  };

  const fmt = (n: number) => n.toLocaleString('th-TH', { minimumFractionDigits: 2 });
  const formatDate = (d: string) => new Date(d).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' });
  const buddhistYears = Array.from({ length: 5 }, (_, i) => now.getFullYear() - 2 + i);

  const statusBadge = (s: string) => {
    const map: Record<string, string> = {
      PARTIAL: 'bg-blue-100 text-blue-800',
      CHECK: 'bg-red-100 text-red-800',
      PENDING: 'bg-amber-100 text-amber-700',
      PAID: 'bg-green-100 text-green-700',
      OVERDUE: 'bg-red-100 text-red-700',
    };
    const labels: Record<string, string> = { PARTIAL: 'ชำระบางส่วน', CHECK: 'ตรวจสอบยอด', PENDING: 'รอชำระ', PAID: 'ชำระแล้ว', OVERDUE: 'เกินกำหนด' };
    return <span className={`px-2 py-1 rounded-full text-xs font-semibold ${map[s] || 'bg-gray-100 text-gray-700'}`}>{labels[s] || s}</span>;
  };

  const filters = (
    <fieldset disabled={creating} className="bg-white rounded-lg shadow p-4 flex flex-wrap items-end gap-4">
      <div className="min-w-[160px]">
        <label htmlFor="billingMonth" className="block text-sm font-medium text-gray-700 mb-1">เดือน</label>
        <Select id="billingMonth" value={selectedMonth} onChange={(e) => setSelectedMonth(Number(e.target.value))}>
          {THAI_MONTHS.map((m, i) => (<option key={i} value={i}>{m}</option>))}
        </Select>
      </div>
      <div className="min-w-[160px]">
        <label htmlFor="billingYear" className="block text-sm font-medium text-gray-700 mb-1">ปี พ.ศ. (ค.ศ.)</label>
        <Select id="billingYear" value={selectedYear} onChange={(e) => setSelectedYear(Number(e.target.value))}>
          {buddhistYears.map((y) => (<option key={y} value={y}>{y + 543} ({y})</option>))}
        </Select>
      </div>
      {!statementOnly && (
        <div className="min-w-[180px]">
          <label className="block text-sm font-medium text-gray-700 mb-1">วันที่ออกบิล</label>
          <ThaiDateField
            label="วันที่ออกบิล" invalid={wrongPeriod}
            value={selectedInvoiceDate}
            onChange={(value) => setSelectedInvoiceDate(value)}
          />
        </div>
      )}
      <div className="min-w-[160px]">
        <label htmlFor="billingFloor" className="block text-sm font-medium text-gray-700 mb-1">ชั้น</label>
        <Select id="billingFloor" value={selectedFloor} onChange={(e) => setSelectedFloor(e.target.value)}>
          <option value="all">ทุกชั้น</option>
          {floorOptions.map((floor) => (
            <option key={floor} value={String(floor)}>ชั้น {floor}</option>
          ))}
        </Select>
      </div>
    </fieldset>
  );

  if (statementOnly) {
    const statement = (
      <TeacherStatement
        key={`${selectedYear}-${selectedMonth}`}
        contracts={contracts}
        period={period}
        periodLabel={`${THAI_MONTHS[selectedMonth]} ${selectedYear + 543}`}
        floor={selectedFloor}
        floorLabel={selectedFloor === 'all' ? 'ทุกชั้น' : 'ชั้น ' + selectedFloor}
        defaultNumber={`${String(selectedYear + 543).slice(-2)}${String(selectedMonth + 1).padStart(2, '0')}01`}
      />
    );

    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-bold text-gray-800">ใบวางบิลหอพักอาจารย์</h1>
        {filters}
        <section className="rounded-lg bg-white p-5 shadow">
          {loading ? <Loading label="กำลังโหลดสัญญาเช่า…" /> : loadFailed ? (
            <div role="alert" className="flex items-center gap-3">
              โหลดสัญญาเช่าไม่สำเร็จ <Button onClick={fetchAll}>ลองอีกครั้ง</Button>
            </div>
          ) : statement}
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-gradient-to-r from-sky-50 via-white to-emerald-50 border border-sky-100 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-indigo-100 rounded-xl flex items-center justify-center">
              <Receipt size={20} className="text-indigo-600" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-gray-800">จัดการใบแจ้งหนี้</h1>
              <p className="text-sm text-gray-500">สร้างและติดตามสถานะใบแจ้งหนี้รายเดือนของผู้เช่า</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button disabled={creating || loading || loadFailed || wrongPeriod} onClick={handleCreateAll} className="flex items-center gap-2">
              <Plus size={16} /> {creating ? `กำลังสร้าง ${creationProgress}` : 'สร้างใบแจ้งหนี้'}
            </Button>
            {filteredMonthInvoices.length > 0 && (
              <Button aria-keyshortcuts="Control+p Meta+p" title="พิมพ์ทั้งหมด (Ctrl+P)" disabled={creating || loading || loadFailed} variant="secondary" onClick={handlePrintAll} className="flex items-center gap-2">
                <PrintAll size={16} /> พิมพ์ทั้งหมด
              </Button>
            )}
          </div>
        </div>
      </div>

      {filters}

      {wrongPeriod && <p role="alert" className="text-red-700">วันที่ออกบิลต้องอยู่ในเดือนและปีที่เลือก</p>}
      {failures.length > 0 && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">
        <strong>ตรวจสอบผลการสร้างบิล {failures.length} รายการ</strong>
        <ul>{failures.map((message, index) => <li key={index}>{message}</li>)}</ul>
      </div>}
      {/* Summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white rounded-lg shadow p-4"><p className="text-xs text-gray-500">ทั้งหมด</p><p className="text-2xl font-bold">{filteredMonthInvoices.length}</p></div>
        <div className="bg-white rounded-lg shadow p-4"><p className="text-xs text-gray-500">รอชำระ</p><p className="text-2xl font-bold text-amber-600">{pendingCount}</p></div>
        <div className="bg-white rounded-lg shadow p-4"><p className="text-xs text-gray-500">ชำระแล้ว</p><p className="text-2xl font-bold text-green-600">{paidCount}</p></div>
        <div className="bg-white rounded-lg shadow p-4"><p className="text-xs text-gray-500">ยอดรวม</p><p className="text-2xl font-bold text-blue-700">{fmt(totalAmount)}</p></div>
      </div>

      {loadFailed && <div role="alert" className="flex items-center gap-3 text-red-700">
        โหลดใบแจ้งหนี้ไม่สำเร็จ <Button variant="outline" onClick={fetchAll}>ลองอีกครั้ง</Button>
      </div>}
      {/* Invoice Table */}
      <BillingInvoiceTable
        loading={loading || creating}
        invoices={filteredMonthInvoices}
        title="ใบแจ้งหนี้รายเดือน"
        emptyMessage="ไม่มีใบแจ้งหนี้สำหรับเดือนนี้"
        accentColorClass="bg-blue-400"
        formatDate={formatDate}
        fmt={fmt}
        statusBadge={statusBadge}
        onPay={(invoiceId) => navigate(`/billing/payment/${invoiceId}`)}
        onPrint={handlePrintOne}
        onReceipt={(inv) => {
          if (inv.payments?.length !== 1) return navigate(`/billing/payment/${inv.id}`);
          if (!printReceipt(inv, inv.payments[0].id)) addToast('เปิดใบเสร็จไม่ได้ กรุณาตรวจสอบข้อมูลและอนุญาตป๊อปอัป', 'error');
        }}
        onDelete={handleDelete}
        editingInvoiceDateId={editingInvoiceDate?.id ?? null}
        editingInvoiceDateValue={editingInvoiceDate?.value ?? ''}
        onEditInvoiceDate={handleEditInvoiceDate}
        onSaveInvoiceDate={handleSaveInvoiceDate}
        onCancelEditInvoiceDate={handleCancelEditInvoiceDate}
      />

      {confirmation}
    </div>
  );
};

export default Billing;
