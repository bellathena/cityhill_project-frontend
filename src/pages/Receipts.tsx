import { useEffect, useState } from 'react';
import { Printer, ReceiptText } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Loading } from '../component/Loading';
import { Button } from '../component/ui/button';
import { Select } from '../component/ui/select';
import { useToast } from '../context/ToastContext';
import api from '../lib/axios';
import { getContractFloor } from '../lib/billing';
import { fmtNum, receiptAmount, printReceipts, THAI_MONTHS, type ReceiptInvoice, type ReceiptEntry } from '../lib/printInvoice';
import { receiptList } from '../lib/receipts';

const paymentDate = new Intl.DateTimeFormat('th-TH', {
  timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', year: 'numeric',
});

export default function Receipts() {
  const now = new Date();
  const [month, setMonth] = useState(now.getMonth());
  const [year, setYear] = useState(now.getFullYear());
  const [floor, setFloor] = useState('all');
  const [invoices, setInvoices] = useState<ReceiptInvoice[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const { addToast } = useToast();

  useEffect(() => {
    if (state !== 'loading') return;
    const controller = new AbortController();
    api.get<ReceiptInvoice[]>('/invoices', { signal: controller.signal })
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        if (!Array.isArray(data)) return setState('error');
        setInvoices(data);
        setState('ready');
      })
      .catch(() => { if (!controller.signal.aborted) setState('error'); });
    return () => controller.abort();
  }, [state]);

  const period = `${year}-${String(month + 1).padStart(2, '0')}`;
  const years = Array.from({ length: 5 }, (_, i) => now.getFullYear() - 2 + i);
  const floors = Array.from(new Set(invoices.map(i => getContractFloor(i.monthlyContract))
    .filter((f): f is number => f != null))).sort((a, b) => a - b);
  const { entries, total, excluded } = receiptList(invoices, period, floor);
  const print = (items: ReceiptEntry[]) => {
    if (!printReceipts(items)) addToast('เปิดใบเสร็จไม่ได้ กรุณาตรวจสอบข้อมูลและอนุญาตป๊อปอัป', 'error');
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="hidden rounded-xl bg-indigo-100 p-2.5 text-indigo-700 sm:block"><ReceiptText size={20} /></div>
          <div>
            <h1 className="text-2xl font-bold text-gray-800">ออกใบเสร็จ</h1>
            <p className="text-sm text-gray-600">พิมพ์ต้นฉบับและสำเนาอย่างละ 1 หน้า บิลที่ยังชำระไม่ครบจะพิมพ์เฉพาะยอดคงเหลือ</p>
          </div>
        </div>
        <Button className="gap-2" aria-keyshortcuts="Control+p Meta+p" title="พิมพ์ทั้งหมด (Ctrl+P)"
          disabled={state !== 'ready' || !entries.length} onClick={() => print(entries)}>
          <Printer size={17} /> พิมพ์ทั้งหมด{entries.length > 0 && ` (${entries.length * 2} หน้า)`}
        </Button>
      </header>

      <div className="flex flex-wrap items-end gap-4 rounded-lg bg-white p-4 text-sm font-medium text-gray-700 shadow">
        <label className="grid w-full gap-1 sm:w-44">เดือนที่ออกบิล
          <Select value={month} onChange={e => setMonth(Number(e.target.value))}>
            {THAI_MONTHS.map((name, i) => <option key={name} value={i}>{name}</option>)}
          </Select>
        </label>
        <label className="grid w-full gap-1 sm:w-44">ปี พ.ศ. (ค.ศ.)
          <Select value={year} onChange={e => setYear(Number(e.target.value))}>
            {years.map(y => <option key={y} value={y}>{y + 543} ({y})</option>)}
          </Select>
        </label>
        <label className="grid w-full gap-1 sm:w-40">ชั้น
          <Select value={floor} onChange={e => setFloor(e.target.value)}>
            <option value="all">ทุกชั้น</option>
            {floors.map(f => <option key={f} value={f}>ชั้น {f}</option>)}
          </Select>
        </label>
      </div>

      {state === 'loading' ? <Loading label="กำลังโหลดใบเสร็จ…" /> : state === 'error' ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-red-700">
          โหลดใบเสร็จไม่สำเร็จ <Button variant="outline" onClick={() => setState('loading')}>ลองอีกครั้ง</Button>
        </div>
      ) : <>
        {excluded.length > 0 && <div role="alert" className="rounded-lg bg-amber-50 p-4 text-amber-900">
          ข้ามบิลที่ข้อมูลไม่ครบหรือยอดไม่ตรงกัน กรุณาตรวจสอบ
          {excluded.map(id => <Link key={id} className="ml-2 inline-block underline" to={`/billing/payment/${id}`}>บิล #{id}</Link>)}
        </div>}
        <section className="overflow-hidden rounded-lg bg-white shadow">
          <div className="flex flex-wrap items-center justify-between gap-2 p-4 tabular-nums" aria-live="polite">
            <h2 className="font-semibold text-slate-800">ใบเสร็จ {entries.length} รายการ</h2>
            <p>ยอดรวมในใบเสร็จ <strong className="text-lg text-blue-700">{fmtNum(total / 100)} บาท</strong></p>
          </div>
          {!entries.length ? <p className="px-4 py-10 text-center text-gray-600">ไม่มีใบเสร็จที่พิมพ์ได้ ลองเปลี่ยนเดือนหรือชั้น</p> : (
            <div className="data-grid overflow-x-auto">
              <table className="w-full text-left text-sm tabular-nums max-md:block">
                <thead className="bg-slate-100 max-md:sr-only">
                  <tr>{['ห้อง', 'ผู้เช่า', 'เลขที่อ้างอิง', 'วันที่รับเงิน', 'จำนวนเงิน (บาท)', 'จัดการ'].map((heading, i) =>
                    <th key={heading} scope="col" className={i >= 4 ? 'text-right' : ''}>{heading}</th>)}</tr>
                </thead>
                <tbody className="max-md:block">
                  {entries.map(({ invoice, payment }) => (
                    <tr key={payment ? `rc-${payment.id}` : `bill-${invoice.id}`} className="max-md:grid max-md:grid-cols-2 max-md:gap-2 max-md:border-t max-md:border-slate-200 max-md:p-4">
                      <th scope="row" className="px-3 text-base max-md:px-0"><span className="md:sr-only">ห้อง </span>{invoice.monthlyContract?.roomId}</th>
                      <td className="break-words max-md:col-span-2">{invoice.monthlyContract?.customer?.fullName}</td>
                      <td className="whitespace-nowrap max-md:col-start-2 max-md:row-start-1 max-md:text-right">{payment ? `RC-${payment.id}` : `บิล #${invoice.id}`}</td>
                      <td className="whitespace-nowrap">{payment ? paymentDate.format(new Date(payment.paymentDate)) : '—'}</td>
                      <td className="self-center text-right font-semibold">{fmtNum(receiptAmount({ invoice, payment }) / 100)}<span className="md:sr-only"> บาท</span></td>
                      <td className="max-md:col-span-2"><Button className="ml-auto min-h-9 gap-2 whitespace-nowrap" variant="outline" size="sm"
                        aria-label={`พิมพ์ใบเสร็จ ${payment ? 'RC-' + payment.id : 'บิล #' + invoice.id} ห้อง ${invoice.monthlyContract?.roomId}`}
                        onClick={() => print([{ invoice, payment }])}><Printer size={16} /> พิมพ์</Button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </>}
    </div>
  );
}
