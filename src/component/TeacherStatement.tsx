import { useState } from 'react';
import { Input } from './ui/input';
import { ThaiDateField } from './ui/ThaiDateField';
import { Printer } from 'lucide-react';
import { Button } from './ui/button';
import { Select } from './ui/select';
import { useToast } from '../context/ToastContext';
import { teacherStatement, type StatementInvoice } from '../lib/teacherStatement';
import { fmtNum, printStatement } from '../lib/printInvoice';

interface Props {
  invoices: StatementInvoice[];
  period: string;
  floor: string;
  defaultNumber: string;
}

export function TeacherStatement({ invoices, period, floor, defaultNumber }: Props) {
  const [choices, setChoices] = useState<Record<number, number>>({});
  const { rows, duplicates, conflicts, total } = teacherStatement(invoices, choices);
  const [number, setNumber] = useState(defaultNumber);
  const [date, setDate] = useState(() => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Bangkok' }));
  const { addToast } = useToast();
  return (
    <>
      <p className="mb-4 text-sm text-gray-600">มหาวิทยาลัยสงขลานครินทร์ · {period} · {floor} · เฉพาะยอดค้างชำระหลังหักเงินที่รับแล้ว</p>
      <div className="mb-4 grid gap-3 text-sm sm:grid-cols-2">
        <label>เลขที่ใบวางบิล<Input value={number} maxLength={24} onChange={e => setNumber(e.target.value)} /></label>
        <label>วันที่วางบิล<ThaiDateField value={date} onChange={setDate} /></label>
      </div>
      {duplicates.length > 0 && (
        <div className="mb-4 space-y-2 rounded-lg bg-amber-50 p-4 text-sm text-amber-950">
          <p>พบหลายบิลในสัญญาเดียวกัน เลือกใบที่ใช้วางบิลให้ครบก่อนพิมพ์ การเลือกนี้ไม่มีผลต่อบิลเดิม</p>
          {duplicates.map(group => {
            const { monthlyContractId: id, monthlyContract } = group[0];
            return (
              <label key={id} className="flex flex-wrap items-center gap-2">
                ห้อง {monthlyContract.roomId} · สัญญา #{id}
                <Select className="min-w-0 flex-1" value={choices[id] || ''}
                  onChange={e => setChoices({ ...choices, [id]: Number(e.target.value) })}>
                  <option value="">เลือกใบแจ้งหนี้</option>
                  {group.map(bill => (
                    <option key={bill.id} value={bill.id}>
                      #{bill.id} · ครบกำหนด {new Date(bill.dueDate).toLocaleDateString('th-TH')} · {Number(bill.grandTotal).toLocaleString('th-TH')} บาท
                      {bill.paymentStatus === 'PAID' ? ' · ชำระแล้ว' : ''}
                    </option>
                  ))}
                </Select>
              </label>
            );
          })}
        </div>
      )}
      {conflicts.length ? (
        <p role="status">รอตรวจสอบอีก {conflicts.length} สัญญา</p>
      ) : !rows.length ? (
        <p className="py-8 text-center text-gray-600">ไม่พบยอดค้างชำระของอาจารย์ในรอบนี้ กรุณาตรวจสอบประเภทลูกค้าและใบแจ้งหนี้</p>
      ) : (
        <div className="data-grid overflow-x-auto">
          <table className="w-full min-w-[600px] text-right text-sm tabular-nums">
            <thead className="bg-slate-100">
              <tr>
                <th scope="col" className="p-3">ลำดับ</th>
                <th scope="col" className="p-3 text-left">ชื่อ - สกุล</th>
                <th scope="col" className="p-3">ห้อง</th>
                <th scope="col" className="p-3">จำนวนเงิน</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={row.id} className="border-b border-gray-200">
                  <td className="p-3">{index + 1}</td>
                  <th scope="row" className="p-3 text-left font-normal">{row.name}</th>
                  <td className="p-3">{row.room}</td>
                  <td className="p-3 font-semibold">{fmtNum(row.balance / 100)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-indigo-50 font-bold text-indigo-900">
                <th scope="row" colSpan={3} className="p-3">ยอดวางบิลรวม {rows.length} รายการ (บาท)</th>
                <td className="p-3">{fmtNum(total / 100)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      <div className="mt-5 flex justify-end">
        <Button aria-keyshortcuts="Control+p Meta+p" title="พิมพ์ (Ctrl+P)" disabled={!!conflicts.length || !rows.length || !number.trim() || !date} onClick={() => {
          if (!printStatement(number.trim(), date, period, { rows, total })) addToast('โปรดอนุญาตป๊อปอัปเพื่อพิมพ์ใบวางบิล', 'error');
        }}>
          <Printer size={16} /> พิมพ์ใบวางบิล
        </Button>
      </div>
    </>
  );
}
