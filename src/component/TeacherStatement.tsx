import { useState } from 'react';
import { Input } from './ui/input';
import { ThaiDateField } from './ui/ThaiDateField';
import { Printer } from 'lucide-react';
import { Button } from './ui/button';
import { useToast } from '../context/ToastContext';
import { TEACHER_RENT_SATANG, teacherStatement, statementAmountKey, type StatementAmounts, type StatementContract } from '../lib/teacherStatement';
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
  const [draft, setDraft] = useState(() => {
    const amounts: StatementAmounts = {};
    try {
      for (const row of teacherStatement(contracts, period, 'all').rows) {
        const value = localStorage.getItem(statementAmountKey(period, row.id, row.room));
        if (value !== null) amounts[row.id] = value;
      }
      return { amounts, storageError: false };
    } catch {
      return { amounts, storageError: true };
    }
  });
  const { rows, total } = teacherStatement(contracts, period, floor, draft.amounts);
  const defaultAmount = fmtNum(TEACHER_RENT_SATANG / 100);

  function changeAmount(id: number, room: number, value?: string) {
    const key = statementAmountKey(period, id, room);
    const amounts = { ...draft.amounts };
    if (value === undefined) delete amounts[id];
    else amounts[id] = value;
    let storageError = draft.storageError;
    try {
      if (value === undefined) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch {
      storageError = true;
    }
    setDraft({ amounts, storageError });
  }

  const [number, setNumber] = useState(defaultNumber);
  const [date, setDate] = useState(() => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Bangkok' }));
  const { addToast } = useToast();
  return (
    <>
      <p className="mb-4 text-sm text-gray-600">มหาวิทยาลัยสงขลานครินทร์ · {periodLabel} · {floorLabel} · ยอดเบิกเริ่มต้นห้องละ {defaultAmount} บาท</p>
      <div className="mb-4 grid gap-3 text-sm sm:grid-cols-2">
        <label>เลขที่ใบวางบิล<Input value={number} maxLength={24} onChange={e => setNumber(e.target.value)} /></label>
        <label>วันที่วางบิล<ThaiDateField value={date} onChange={setDate} /></label>
      </div>
      {!rows.length ? (
        <p className="py-8 text-center text-gray-600">ไม่พบสัญญาเช่าของอาจารย์ในรอบนี้ กรุณาตรวจสอบประเภทลูกค้าและสถานะสัญญา</p>
      ) : (
        <div>
          <p className="mb-2 text-sm text-gray-600">แก้ยอดเบิกได้รายห้อง ระบบจำยอดแยกตามเดือนในเบราว์เซอร์นี้</p>
          {draft.storageError && <p role="alert" className="mb-2 text-sm text-red-700">เข้าถึงที่เก็บข้อมูลไม่ได้ กรุณาตรวจยอดก่อนพิมพ์และก่อนออกจากหน้านี้</p>}
          <div className="data-grid overflow-x-auto">
            <table className="w-full min-w-[600px] text-right text-sm tabular-nums">
              <thead className="bg-slate-100">
                <tr>
                  <th scope="col" className="p-3">ลำดับ</th>
                  <th scope="col" className="p-3 text-left">ชื่อ - สกุล</th>
                  <th scope="col" className="p-3">ห้อง</th>
                  <th scope="col" className="w-60 p-3">ยอดเบิก (บาท)</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => (
                  <tr key={row.id} className="border-b border-gray-200">
                    <td className="p-3">{index + 1}</td>
                    <th scope="row" className="p-3 text-left font-normal">{row.name}</th>
                    <td className="p-3">{row.room}</td>
                    <td className="p-3">
                      <div className="flex items-center justify-end gap-3">
                        {draft.amounts[row.id] !== undefined && (
                          <button type="button" className="text-sm text-indigo-700 underline underline-offset-2"
                            aria-label={`คืนยอดห้อง ${row.room} เป็น ${defaultAmount} บาท`}
                            onClick={() => changeAmount(row.id, row.room)}>คืนค่าเดิม</button>
                        )}
                        <div className="w-32">
                          <Input inputMode="decimal" className="text-right font-semibold tabular-nums"
                            aria-label={`ยอดเบิกห้อง ${row.room} ${row.name} (บาท)`}
                            aria-invalid={row.amount === null}
                            aria-describedby={row.amount === null ? `claim-error-${row.id}` : undefined}
                            value={draft.amounts[row.id] ?? defaultAmount}
                            onFocus={e => e.currentTarget.select()}
                            onChange={e => changeAmount(row.id, row.room, e.target.value)}
                            onBlur={() => {
                              if (row.amount !== null && draft.amounts[row.id] !== undefined)
                                changeAmount(row.id, row.room, row.amount === TEACHER_RENT_SATANG ? undefined : fmtNum(row.amount / 100));
                            }}
                          />
                        </div>
                      </div>
                      {row.amount === null && <p id={`claim-error-${row.id}`} className="mt-1 text-sm text-red-700">
                        กรอก 0–{defaultAmount} บาท ทศนิยมไม่เกิน 2 ตำแหน่ง
                      </p>}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-indigo-50 font-bold text-indigo-900">
                  <th scope="row" colSpan={3} className="p-3">ยอดวางบิลรวม {rows.length} รายการ (บาท)</th>
                  <td className="p-3">{total === null ? 'ตรวจสอบยอดเบิก' : fmtNum(total / 100)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}
      <div className="mt-5 flex justify-end">
        <Button aria-keyshortcuts="Control+p Meta+p" title="พิมพ์ (Ctrl+P)" disabled={total === null || !rows.length || !number.trim() || !date} onClick={() => {
          if (!printStatement(number.trim(), date, periodLabel, { rows, total })) addToast('โปรดอนุญาตป๊อปอัปเพื่อพิมพ์ใบวางบิล', 'error');
        }}>
          <Printer size={16} /> พิมพ์ใบวางบิล
        </Button>
      </div>
    </>
  );
}
