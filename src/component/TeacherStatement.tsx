import { useState } from 'react';
import { Input } from './ui/input';
import { ThaiDateField } from './ui/ThaiDateField';
import { Printer } from 'lucide-react';
import { Button } from './ui/button';
import { useToast } from '../context/ToastContext';
import { TEACHER_RENT_SATANG, teacherStatement, type StatementContract } from '../lib/teacherStatement';
import { fmtNum, printStatement } from '../lib/printInvoice';

interface Props {
  contracts: StatementContract[];
  period: string;
  periodLabel: string;
  floor: string;
  floorLabel: string;
  defaultNumber: string;
}

export function TeacherStatement({ contracts, period, periodLabel, floor, floorLabel, defaultNumber }: Props) {
  const { rows, total } = teacherStatement(contracts, period, floor);
  const [number, setNumber] = useState(defaultNumber);
  const [date, setDate] = useState(() => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Bangkok' }));
  const { addToast } = useToast();
  return (
    <>
      <p className="mb-4 text-sm text-gray-600">มหาวิทยาลัยสงขลานครินทร์ · {periodLabel} · {floorLabel} · ค่าเช่าห้องอาจารย์ห้องละ {fmtNum(TEACHER_RENT_SATANG / 100)} บาท</p>
      <div className="mb-4 grid gap-3 text-sm sm:grid-cols-2">
        <label>เลขที่ใบวางบิล<Input value={number} maxLength={24} onChange={e => setNumber(e.target.value)} /></label>
        <label>วันที่วางบิล<ThaiDateField value={date} onChange={setDate} /></label>
      </div>
      {!rows.length ? (
        <p className="py-8 text-center text-gray-600">ไม่พบสัญญาเช่าของอาจารย์ในรอบนี้ กรุณาตรวจสอบประเภทลูกค้าและสถานะสัญญา</p>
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
                  <td className="p-3 font-semibold">{fmtNum(row.amount / 100)}</td>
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
        <Button aria-keyshortcuts="Control+p Meta+p" title="พิมพ์ (Ctrl+P)" disabled={!rows.length || !number.trim() || !date} onClick={() => {
          if (!printStatement(number.trim(), date, periodLabel, { rows, total })) addToast('โปรดอนุญาตป๊อปอัปเพื่อพิมพ์ใบวางบิล', 'error');
        }}>
          <Printer size={16} /> พิมพ์ใบวางบิล
        </Button>
      </div>
    </>
  );
}
