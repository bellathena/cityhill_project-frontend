import { invoiceAmounts, satang, paymentError } from '../lib/billing';
import { isAxiosError } from 'axios';
import { focusInvalid } from '../lib/focusInvalid';
import { Loading } from '../component/Loading';
import React, { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle, Printer } from 'lucide-react';
import { Button } from '../component/ui/button';
import { Input } from '../component/ui/input';
import api from '../lib/axios';
import { paymentMethodLabel, printReceipt, type ReceiptInvoice } from '../lib/printInvoice';
import { useToast } from '../context/ToastContext';

interface ApiInvoice extends ReceiptInvoice {
  monthlyContractId: number;
  dueDate: string;
  grandTotal: number;
  monthlyContract?: {
    id: number;
    roomId: number;
    monthlyRentRate: number;
    customer?: { fullName: string; phone: string };
    room?: { roomNumber: number };
  };
}

const Payment: React.FC = () => {
  const { invoiceId } = useParams<{ invoiceId: string }>();
  const { addToast } = useToast();
  const [showErrors, setShowErrors] = useState(false);
  const navigate = useNavigate();

  const [invoice, setInvoice] = useState<ApiInvoice | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [refreshRequired, setRefreshRequired] = useState(false);
  const [received, setReceived] = useState(false);
  const [form, setForm] = useState({
    paymentMethod: 'CASH',
    amountPaid: '',
    slipImage: '',
  });

  function showInvoice(data: ApiInvoice, afterPayment = false) {
    setInvoice(data);
    const { balance } = invoiceAmounts(data);
    setForm({ paymentMethod: 'CASH', amountPaid: (balance / 100).toFixed(2), slipImage: '' });
    setShowErrors(false);
    setRefreshRequired(false);
    setReceived(afterPayment);
  }

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setInvoice(null);
    api.get<ApiInvoice>(`/invoices/${invoiceId}`, { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) showInvoice(data); })
      .catch(() => { if (!controller.signal.aborted) addToast('โหลดใบแจ้งหนี้ไม่สำเร็จ', 'error'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [invoiceId, addToast]);

  const { paid, balance } = invoice ? invoiceAmounts(invoice) : { paid: 0, balance: 0 };
  const error = paymentError(form.amountPaid, balance);
  const handlePay = async () => {
    if (!invoice || submitting || received || refreshRequired || invoice.paymentStatus === 'PAID' || balance <= 0) return;
    if (error) {
      setShowErrors(true);
      focusInvalid();
      return;
    }
    try {
      setSubmitting(true);
      const { data } = await api.post<{ invoice: ApiInvoice }>('/payments', {
        invoiceId: invoice.id, paymentMethod: form.paymentMethod,
        amountPaid: form.amountPaid, expectedBalance: (balance / 100).toFixed(2),
        slipImage: form.slipImage || undefined,
      });
      if (data.invoice?.id !== invoice.id) {
        setRefreshRequired(true);
        return;
      }
      showInvoice(data.invoice, true);
      addToast(data.invoice.paymentStatus === 'PAID' ? 'รับชำระครบแล้ว' : 'บันทึกการชำระบางส่วนแล้ว', 'success');
    } catch (err) {
      setRefreshRequired(true);
      addToast((isAxiosError(err) && err.response?.data?.error) || 'ยังยืนยันผลไม่ได้ กรุณาตรวจประวัติก่อนรับเงินซ้ำ', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const fmt = (n: number) => Number(n).toLocaleString('th-TH', { minimumFractionDigits: 2 });
  const formatDate = (d: string) => new Date(d).toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'long', year: 'numeric' });

  if (loading) return <Loading />;
  if (!invoice) return <div role="alert">โหลดใบแจ้งหนี้ไม่สำเร็จ <Button onClick={() => window.location.reload()}>ลองอีกครั้ง</Button></div>;

  const contract = invoice.monthlyContract;
  const totalPaid = paid / 100;
  const remaining = balance / 100;
  const closed = invoice.paymentStatus === 'PAID';
  const mismatch = closed ? balance !== 0 : balance <= 0;

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center gap-4">
        <button aria-label="กลับไปใบแจ้งหนี้" onClick={() => navigate(-1)} className="p-2 hover:bg-gray-100 rounded-lg"><ArrowLeft size={20} /></button>
        <div>
          <h1 className="text-2xl font-semibold">{mismatch ? 'ตรวจสอบยอดรับเงิน' : closed ? 'ชำระเงินแล้ว' : paid > 0 ? 'ชำระบางส่วน' : 'ชำระเงิน'}</h1>
          <p className="text-sm text-gray-500">ใบแจ้งหนี้ #{invoice.id}</p>
        </div>
      </div>

      {/* Invoice Info */}
      <div className="bg-white rounded-lg shadow p-6 space-y-4">
        <h2 className="font-semibold text-lg border-b pb-2">รายละเอียดใบแจ้งหนี้</h2>
        <div className="grid grid-cols-2 gap-4 text-sm">
          <div><span className="text-gray-500">ห้อง: </span><strong>{contract?.room?.roomNumber}</strong></div>
          <div><span className="text-gray-500">ผู้เช่า: </span><strong>{contract?.customer?.fullName}</strong></div>
          <div><span className="text-gray-500">วันออกบิล: </span>{formatDate(invoice.invoiceDate)}</div>
          <div><span className="text-gray-500">วันครบกำหนด: </span>{formatDate(invoice.dueDate)}</div>
        </div>
        <div className="p-4 bg-blue-50 rounded-lg flex justify-between items-center">
          <span className="font-medium text-blue-700">ยอดรวม</span>
          <span className="text-2xl font-bold text-blue-800">{fmt(invoice.grandTotal)} บาท</span>
        </div>
        {totalPaid > 0 && (
          <div className="p-3 bg-green-50 rounded-lg flex justify-between items-center text-sm">
            <span className="text-green-700">ชำระแล้ว</span>
            <span className="font-bold text-green-700">{fmt(totalPaid)} บาท</span>
          </div>
        )}
        {remaining > 0 && remaining !== Number(invoice.grandTotal) && (
          <div className="p-3 bg-amber-50 rounded-lg flex justify-between items-center text-sm">
            <span className="text-amber-700">คงเหลือ</span>
            <span className="font-bold text-amber-700">{fmt(remaining)} บาท</span>
          </div>
        )}
      </div>

      {/* Existing Payments */}
      {invoice.payments && invoice.payments.length > 0 && (
        <div className="bg-white rounded-lg shadow p-6">
          <h2 className="font-semibold text-lg border-b pb-2 mb-4">ประวัติการชำระ</h2>
          <div className="space-y-2">
            {invoice.payments.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 text-sm p-3 bg-gray-50 rounded">
                <span>{formatDate(p.paymentDate)} · {paymentMethodLabel(p.paymentMethod)}</span>
                <span className="font-semibold">{fmt(p.amountPaid)} บาท</span>
                {closed && !mismatch && (
                  <Button aria-keyshortcuts={invoice.payments.length === 1 ? "Control+p Meta+p" : undefined} size="sm" onClick={() => {
                    if (!printReceipt(invoice, p.id)) addToast('เปิดใบเสร็จไม่ได้ กรุณาตรวจสอบข้อมูลและอนุญาตป๊อปอัป', 'error');
                  }}>
                    <Printer size={16} /> พิมพ์ใบเสร็จ
                  </Button>
                )}
              </div>
            ))}
          </div>
          {closed && !mismatch && (
            <p className="mt-3 text-sm text-gray-600">พิมพ์ครั้งละ 2 หน้า · ต้นฉบับและสำเนาพร้อมลายน้ำ</p>
          )}
        </div>
      )}

      {/* Payment Form */}
      {mismatch && <p role="alert" className="rounded-lg bg-amber-50 p-4 text-amber-900">
        สถานะบิลกับยอดรับไม่ตรงกัน กรุณาตรวจสอบประวัติและหลักฐานก่อนดำเนินการ
      </p>}
      {refreshRequired && <div role="alert" className="space-y-3 rounded-lg bg-amber-50 p-4">
        <p>กรุณาโหลดประวัติล่าสุดและตรวจสอบรายการก่อนรับเงินอีกครั้ง</p>
        <Button onClick={() => window.location.reload()}>โหลดประวัติล่าสุด</Button>
      </div>}
      {received && !closed && !mismatch && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-blue-50 p-4">
          <p role="status">บันทึกแล้ว · ยังมียอดค้าง {fmt(remaining)} บาท</p>
          <Button variant="outline" onClick={() => setReceived(false)}>รับเงินเพิ่ม</Button>
        </div>
      )}
      {!closed && !mismatch && !refreshRequired && !received && (
        <fieldset disabled={submitting} className="bg-white rounded-lg shadow p-6 space-y-4">
          <h2 className="font-semibold text-lg border-b pb-2">บันทึกการชำระเงิน</h2>
          <div>
            <label htmlFor="method" className="block text-sm font-medium text-gray-700 mb-1">วิธีชำระ</label>
            <select id="method"
              value={form.paymentMethod}
              onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="CASH">เงินสด</option>
              <option value="TRANSFER">โอนเงิน</option>
              <option value="CREDIT_CARD">บัตรเครดิต</option>
            </select>
          </div>
          <div>
            <label htmlFor="amount" className="block text-sm font-medium text-gray-700 mb-1">จำนวนเงินที่รับครั้งนี้ (บาท)</label>
            <Input
              id="amount" type="number" inputMode="decimal" aria-describedby="balance"
              aria-invalid={!!error && (showErrors || !!form.amountPaid)} value={form.amountPaid}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, amountPaid: e.target.value })}
              min="0.01" max={remaining}
              step="0.01"
            />
            <p id="balance" role="status" className={`mt-2 text-sm ${error ? 'text-red-700' : 'text-blue-800'}`}>
              {error ? (showErrors || form.amountPaid ? error : '') : balance === satang(form.amountPaid)
                ? 'รับยอดนี้แล้วจะชำระครบ' : `หลังรับเงินยังค้าง ${fmt((balance - satang(form.amountPaid)) / 100)} บาท`}
            </p>
          </div>
          {form.paymentMethod === 'TRANSFER' && (
            <div>
              <label htmlFor="slip" className="block text-sm font-medium text-gray-700 mb-1">URL สลิปโอนเงิน (ถ้ามี)</label>
              <Input
                id="slip" value={form.slipImage}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, slipImage: e.target.value })}
                placeholder="https://..."
              />
            </div>
          )}
          <Button onClick={handlePay} disabled={submitting} className="w-full flex items-center justify-center gap-2">
            <CheckCircle size={18} />
            {submitting ? 'กำลังบันทึก...' : 'บันทึกการชำระเงิน'}
          </Button>
        </fieldset>
      )}
    </div>
  );
};

export default Payment;
