import { focusInvalid } from '../lib/focusInvalid';
import { Loading } from '../component/Loading';
import { useConfirmation } from '../component/useConfirmation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useBlocker } from 'react-router-dom';
import { Plus, Printer, Trash2 } from 'lucide-react';
import { isAxiosError } from 'axios';
import api from '../lib/axios';
import { Button } from '../component/ui/button';
import { Input } from '../component/ui/input';
import { ThaiDateField } from '../component/ui/ThaiDateField';
import { ConfirmDialog } from '../component/dialog';
import { useToast } from '../context/ToastContext';
import { fmtNum } from '../lib/printInvoice';
import { matchesReport, pastedRows, period, printFinancialReport, reportError, totals, type Report, type Entry } from '../lib/financialReport';

const path = '/financial-reports';
type Summary = Required<Omit<Report, 'items'>> & { items: Pick<Entry, 'income' | 'expense'>[] };
const blank = (date: string): Entry => ({ date, description: '', income: '', expense: '', note: '' });
const day = (iso: string) => iso.slice(0, 10);
const prefix = 'cityhill:financial-draft:';

function recoveries() {
  const saved: { key: string; report: Report }[] = [];
  try {
    for (const key of Object.keys(localStorage).filter(key => key.startsWith(prefix))) {
      const report = JSON.parse(localStorage.getItem(key));
      if (Array.isArray(report?.items)) saved.push({ key, report });
    }
  } catch { /* Storage may be disabled. Editing still works. */ }
  return saved;
}

export default function FinancialReports() {
  const { addToast } = useToast();
  const [reports, setReports] = useState<Summary[]>([]);
  const [draft, setDraft] = useState<Report | null>(null);
  const [deleting, setDeleting] = useState<Summary | null>(null);
  const [busy, setBusy] = useState(true);
  const [dirty, setDirty] = useState(false);
  const [backups, setBackups] = useState(recoveries);
  const backupKey = useRef('');
  const [backedUp, setBackedUp] = useState(false);
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [focus, setFocus] = useState('');
  const { ask, confirmation } = useConfirmation();
  const [issue, setIssue] = useState<ReturnType<typeof reportError>>();
  const newRow = useRef<HTMLTableSectionElement>(null);
  const [failed, setFailed] = useState(false);
  const blocker = useBlocker(dirty && !backedUp);
  useEffect(() => {
    if (!dirty || backedUp) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, backedUp]);

  const run = useCallback(async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      const response = isAxiosError(error) && error.response;
      addToast(response && [400, 409].includes(response.status) && response.data?.error
        || 'ดำเนินการไม่สำเร็จ กรุณาตรวจสอบการเชื่อมต่อ', 'error');
    } finally { setBusy(false); }
  }, [addToast]);

  const load = useCallback(() => {
    run(async () => {
      setFailed(false);
      try { setReports((await api.get<Summary[]>(path)).data); }
      catch (error) { setFailed(true); throw error; }
    });
  }, [run]);
  useEffect(load, [load]);

  function valid(report: Report) {
    const error = reportError(report);
    if (!error) return true;
    if (draft) {
      setIssue(error);
      focusInvalid();
    } else addToast(error.message, 'warning');
    return false;
  }

  async function output(report: Report, mode: 'print' | 'preview' | 'excel') {
    if (!valid(report)) return;
    if (mode === 'excel') {
      const { exportExcel } = await import('../lib/reportExcel');
      await exportExcel(report);
    } else if (!printFinancialReport(report, mode === 'preview')) addToast('โปรดอนุญาตป๊อปอัปเพื่อพิมพ์รายงาน', 'error');
  }

  function open(id: number, mode?: 'print' | 'preview' | 'excel') {
    run(async () => {
      const { data } = await api.get<Report>(path + '/' + id);
      const report = { ...data, startDate: day(data.startDate), endDate: day(data.endDate),
        items: data.items.map(({ date, description, note, income, expense }) => ({
          date: day(date), description, note, income: Number(income) ? income : '', expense: Number(expense) ? expense : '',
        })) };
      if (mode) await output(report, mode);
      else setDraft(report);
    });
  }

  function edit(change: Partial<Report>) {
    const next = { ...draft, ...change };
    setIssue(undefined);
    setDraft(next);
    setDirty(true);
    try {
      backupKey.current ||= prefix + crypto.randomUUID();
      localStorage.setItem(backupKey.current, JSON.stringify(next));
      setBackedUp(true);
    } catch { setBackedUp(false); }
  }

  function leave(discard: boolean) {
    if (discard && backupKey.current) {
      try { localStorage.removeItem(backupKey.current); }
      catch { addToast('ลบสำเนาในเครื่องไม่สำเร็จ', 'warning'); }
    }
    backupKey.current = '';
    setBackups(recoveries());
    setDirty(false);
    setBackedUp(false);
    setIssue(undefined);
    setDraft(null);
  }

  async function save(locked = false) {
    if (!valid(draft)) return;
    if (locked && !await ask({ title: 'ทำรายงานให้เสร็จสมบูรณ์?', description: 'ต้องปลดล็อกก่อนจึงจะแก้ไขหรือลบได้', confirmText: 'บันทึกและล็อก' })) return;
    run(async () => {
      const body = { ...draft, locked };
      const { data } = draft.id ? await api.put(path + '/' + draft.id, body) : await api.post(path, body);
      setReports(current => [{ ...data, items: draft.items }, ...current.filter(r => r.id !== data.id)]
        .sort((a, b) => b.startDate.localeCompare(a.startDate) || b.id - a.id));
      leave(true);
      setSearch(''); setFrom(''); setTo('');
      addToast(locked ? 'บันทึกและล็อกรายงานแล้ว' : 'บันทึกฉบับร่างแล้ว', 'success');
    });
  }

  async function unlock(report: Summary) {
    if (!await ask({ title: 'ปลดล็อกรายงานเพื่อแก้ไขอีกครั้ง?', description: report.title || period(report), confirmText: 'ปลดล็อก' })) return;
    run(async () => {
      const { data } = await api.patch(path + '/' + report.id + '/unlock', { version: report.version });
      setReports(current => current.map(r => r.id === report.id ? { ...r, ...data } : r));
    });
  }

  function remove() {
    run(async () => {
      await api.delete(path + '/' + deleting.id, { data: { version: deleting.version } });
      setReports(current => current.filter(r => r.id !== deleting.id));
      setDeleting(null);
      addToast('ลบรายงานแล้ว', 'success');
    });
  }

  const visible = reports.filter(r => matchesReport(r, search, from, to));
  if (!draft) return (
    <section className="space-y-5">
      {confirmation}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">รายรับ-รายจ่าย</h1>
        <Button disabled={busy || failed} onClick={() => {
          const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Bangkok' });
          setDraft({ title: '', locked: false, startDate: today, endDate: today, items: [blank(today)] });
        }}><Plus size={18} className="mr-1" />สร้างรายงาน</Button>
      </div>
      {busy && reports.length > 0 && <p role="status">กำลังดำเนินการ…</p>}
      {backups.map(({ key, report }) => (
        <div key={key} className="flex flex-wrap items-center gap-3 rounded-lg bg-amber-50 p-3 text-sm">
          <span className="mr-auto">ร่างในเครื่อง · {report.title || report.startDate} · {report.items.length} แถว</span>
          <Button disabled={busy} size="sm" onClick={async () => {
            const stale = report.id && !reports.some(r => r.id === report.id && r.version === report.version && !r.locked);
            if (stale && !await ask({ title: 'กู้เป็นรายงานใหม่?', description: 'ต้นฉบับเปลี่ยนแล้ว ระบบจะเก็บร่างนี้แยกจากต้นฉบับ', confirmText: 'กู้รายงาน' })) return;
            backupKey.current = key;
            setDraft(stale ? { ...report, id: undefined, version: undefined } : report);
            setDirty(true); setBackedUp(true);
          }}>ทำต่อ</Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={async () => {
            if (await ask({ title: 'ลบเฉพาะร่างในเครื่องนี้?', description: report.title || report.startDate, confirmText: 'ลบร่าง', isDangerous: true })) { backupKey.current = key; leave(true); }
          }}>ลบร่างในเครื่อง</Button>
        </div>
      ))}
      <div className="grid items-end gap-3 text-sm sm:grid-cols-2 lg:grid-cols-[1fr_180px_180px_auto]">
        <label>ค้นหาชื่อรายงาน<Input type="search" value={search} onChange={e => setSearch(e.target.value)} /></label>
        <div>ตั้งแต่<ThaiDateField label="ค้นหาตั้งแต่" value={from} onChange={setFrom} /></div>
        <div>ถึง<ThaiDateField label="ค้นหาถึง" value={to} onChange={setTo} /></div>
        <Button variant="outline" onClick={() => { setSearch(''); setFrom(''); setTo(''); }}>ล้างตัวกรอง</Button>
      </div>
      {from && to && from > to ? <p role="alert">วันที่สิ้นสุดต้องไม่ก่อนวันที่เริ่มต้น</p> :
        busy && !reports.length ? <Loading /> : failed ? <Button onClick={load}>โหลดรายงานอีกครั้ง</Button> :
        <div className="data-grid overflow-x-auto rounded-xl border border-gray-200 bg-white">
          <table className="w-full min-w-[800px] text-right text-sm tabular-nums">
            <thead className="bg-slate-50 text-slate-600"><tr>
              <th className="p-4 text-left">ช่วงวันที่</th><th>รายรับ</th><th>รายจ่าย</th><th>กำไร (ขาดทุน)</th><th className="pr-4">จัดการ</th>
            </tr></thead>
            <tbody>
              {!visible.length && <tr><td colSpan={5} className="p-12 text-center text-gray-500">
                {busy ? 'กำลังโหลด…' : reports.length ? 'ไม่พบรายงานที่ค้นหา' : 'ยังไม่มีรายงาน กด “สร้างรายงาน” เพื่อเลือกช่วงวันที่และกรอกรายการ'}
              </td></tr>}
              {visible.map(report => {
                const sum = totals(report.items);
                return <tr key={report.id} className="border-t border-gray-100">
                  <th className="max-w-64 break-words p-4 text-left font-medium">
                    {report.title || 'บัญชีรายรับ-รายจ่าย'}
                    <div className="text-xs text-slate-600">{period(report)} · <span className={report.locked ? 'text-emerald-700' : 'text-amber-700'}>
                      {report.locked ? 'เสร็จสมบูรณ์' : 'ฉบับร่าง'}</span></div>
                  </th>
                  <td>{fmtNum(sum.income)}</td><td>{fmtNum(sum.expense)}</td>
                  <td className={sum.net < 0 ? 'text-red-700' : 'text-emerald-700'}>{fmtNum(sum.net)}</td>
                  <td><div className="flex justify-end gap-1 p-3">
                    <Button disabled={busy} size="sm" variant="outline" onClick={() => report.locked ? unlock(report) : open(report.id)}>
                      {report.locked ? 'ปลดล็อก' : 'แก้ไข'}</Button>
                    <Button disabled={busy} size="sm" variant="outline" onClick={() => open(report.id, 'preview')}>ตัวอย่าง</Button>
                    <Button disabled={busy} size="sm" variant="outline" onClick={() => open(report.id, 'print')}>พิมพ์</Button>
                    <Button disabled={busy} size="sm" variant="outline" onClick={() => open(report.id, 'excel')}>Excel</Button>
                    {!report.locked && <Button disabled={busy} size="sm" variant="ghost" className="text-red-700" onClick={() => setDeleting(report)}>ลบ</Button>}
                  </div></td>
                </tr>;
              })}
            </tbody>
          </table>
        </div>}
      <ConfirmDialog isOpen={!!deleting} isDangerous isLoading={busy} title="ลบรายงานนี้?"
        description={deleting && 'รายการทั้งหมดของรายงาน ' + deleting.title + ' ' + period(deleting) + ' จะถูกลบถาวร'}
        confirmText="ลบรายงาน" onCancel={() => setDeleting(null)} onConfirm={remove} />
    </section>
  );

  const { items, startDate, endDate } = draft;
  const sum = totals(items);
  function changeRow(index: number, change: Partial<Entry>) {
    edit({ items: items.map((row, i) => index === i ? { ...row, ...change } : row) });
  }
  function addRow(index = items.length - 1) {
    const next = [...items];
    next.splice(index + 1, 0, blank(items[index]?.date || startDate));
    edit({ items: next });
    requestAnimationFrame(() => newRow.current?.querySelectorAll<HTMLInputElement>('[data-description]')[index + 1]?.focus());
  }
  return (
    <fieldset disabled={busy} className="report-editor min-w-0 space-y-4">
      {confirmation}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">{draft.id ? 'แก้ไข' : 'สร้าง'}รายงานรายรับ-รายจ่าย</h1>
        {dirty && <span role="status" className={backedUp ? 'text-sm text-slate-600' : 'text-sm text-red-700'}>
          {backedUp ? 'เก็บร่างอัตโนมัติในเบราว์เซอร์นี้แล้ว' : 'เก็บร่างในเครื่องไม่ได้ กรุณากดบันทึกก่อนออก'}</span>}
      </div>
      <div className="grid gap-4 rounded-xl border border-gray-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr]">
        <label className="sm:col-span-2 lg:col-span-1">ชื่อรายงาน<Input value={draft.title} maxLength={120}
          onChange={e => edit({ title: e.target.value })} placeholder="บัญชีรายรับ-รายจ่าย" /></label>
        <div>วันที่เริ่มต้น<ThaiDateField invalid={issue?.field === "startDate"} label="วันที่เริ่มต้น" value={startDate} onChange={date => edit({
          startDate: date, endDate: endDate < date ? date : endDate,
          items: items.map(row => !row.description && !row.income && !row.expense && !row.note ? blank(date) : row),
        })} /></div>
        <div>วันที่สิ้นสุด<ThaiDateField invalid={issue?.field === "endDate"} label="วันที่สิ้นสุด" value={endDate} onChange={date => edit({ endDate: date })} /></div>
      </div>
      <p className="text-sm text-slate-600">กด Enter เพื่อแทรกแถวถัดไป หรือวางข้อมูลจาก Excel ในช่องรายการตามลำดับคอลัมน์ด้านล่าง (วัน/เดือน/ปี พ.ศ.)</p>
      <div className="data-grid overflow-x-auto rounded-xl border border-gray-200 bg-white">
        <table className="w-full min-w-[830px] table-fixed text-sm tabular-nums">
          <colgroup><col className="w-44"/><col/><col className="w-36"/><col className="w-36"/><col/><col className="w-12"/></colgroup>
          <thead className="bg-slate-50"><tr>{['วัน/เดือน/ปี', 'รายการ', 'รายรับ', 'รายจ่าย', 'หมายเหตุ', ''].map(h =>
            <th key={h} className="p-3 text-left">{h}</th>)}</tr></thead>
          <tbody ref={newRow}>{items.map((row, i) => <tr key={i} className="border-t border-gray-100"
            onKeyDown={event => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing && !event.defaultPrevented
                && event.target instanceof HTMLInputElement && event.target.type === 'text') {
                event.preventDefault();
                addRow(i);
              }
            }}>
            <td className="p-2"><ThaiDateField invalid={issue?.row === i && issue.field === 'date'} label={'วันที่แถว ' + (i + 1)} value={row.date} onChange={date => changeRow(i, { date })} /></td>
            <td className="p-1"><Input aria-invalid={issue?.row === i && issue.field === 'description'} data-description="" aria-label={'รายการแถว ' + (i + 1)} maxLength={255} value={row.description}
              onPaste={e => {
                const text = e.clipboardData.getData('text/plain');
                if (!text.includes('\t')) return;
                e.preventDefault();
                try {
                  const pasted = pastedRows(text, row.date, draft);
                  const next = [...items];
                  const filled = row.description || row.income || row.expense || row.note;
                  next.splice(i, filled ? 0 : 1, ...pasted);
                  edit({ items: next });
                  addToast('เพิ่ม ' + pasted.length + ' รายการแล้ว', 'success');
                } catch (error) { addToast((error as Error).message, 'warning'); }
              }}
              onChange={e => changeRow(i, { description: e.target.value })} /></td>
            {(['income', 'expense'] as const).map(key => <td className="p-1" key={key}>
              <Input aria-invalid={issue?.row === i && issue.field === 'amount'} aria-label={(key === 'income' ? 'รายรับแถว ' : 'รายจ่ายแถว ') + (i + 1)}
                className={`text-right ${key === 'income' ? 'text-emerald-700' : 'text-red-700'}`}
                inputMode="decimal" placeholder="0.00" value={focus === key + i || !row[key] ? row[key] : fmtNum(Number(row[key]))}
                onFocus={() => setFocus(key + i)} onBlur={() => {
                  setFocus('');
                  if (row[key].endsWith('.')) changeRow(i, { [key]: row[key].slice(0, -1) });
                }}
                onChange={e => {
                  const value = e.target.value;
                  if (/^(?:\d{1,8}(?:\.\d{0,2})?)?$/.test(value)) changeRow(i, { [key]: value });
                  else addToast('กรอกตัวเลขไม่เกิน 8 หลักและทศนิยมไม่เกิน 2 ตำแหน่ง', 'warning');
                }} />
            </td>)}
            <td className="p-1"><Input aria-label={'หมายเหตุแถว ' + (i + 1)} maxLength={255} value={row.note}
              onChange={e => changeRow(i, { note: e.target.value })} /></td>
            <td><Button size="icon" variant="ghost" aria-label={'ลบแถว ' + (i + 1)} onClick={async () => {
              if (!(row.description || row.income || row.expense || row.note) || await ask({ title: 'ลบแถวที่ ' + (i + 1) + '?', description: row.description, isDangerous: true, confirmText: 'ลบแถว' }))
                edit({ items: items.filter((_, index) => index !== i) });
            }}><Trash2 size={16} /></Button></td>
          </tr>)}</tbody>
          <tfoot className="border-t bg-slate-50 font-bold"><tr>
            <th className="p-3 text-left" colSpan={2}>รวม {items.length} รายการ</th>
            <td className="p-3 text-right text-emerald-700">{fmtNum(sum.income)}</td>
            <td className="p-3 text-right text-red-700">{fmtNum(sum.expense)}</td><td colSpan={2}/>
          </tr></tfoot>
        </table>
      </div>
      <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
        <Button aria-invalid={issue?.field === 'add'} variant="outline" onClick={() => addRow()}>
          <Plus size={16} /> เพิ่มแถว</Button>
        <span className="tabular-nums text-emerald-700">รายรับ {fmtNum(sum.income)}</span>
        <span className="tabular-nums text-red-700">รายจ่าย {fmtNum(sum.expense)}</span>
        <strong aria-live="polite" className="tabular-nums">กำไร (ขาดทุน) {fmtNum(sum.net)} บาท</strong>
        {issue && <p role="alert" className="w-full text-sm font-medium text-red-700">{issue.message}</p>}
        {busy && <span role="status">กำลังดำเนินการ…</span>}
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={async () => {
          if (!dirty || backedUp || await ask({ title: 'ทิ้งข้อมูลที่ยังไม่ได้บันทึก?', confirmText: 'ทิ้งข้อมูล', isDangerous: true })) leave(false);
        }}>กลับหน้ารายงาน</Button>
        <Button variant="outline" onClick={() => run(() => output(draft, 'excel'))}>Excel</Button>
        <Button variant="outline" onClick={() => run(() => output(draft, 'preview'))}>ดูตัวอย่าง</Button>
        <Button variant="outline" aria-keyshortcuts="Control+p Meta+p" onClick={() => run(() => output(draft, 'print'))}><Printer size={16} className="mr-2"/>พิมพ์รายงาน (Ctrl+P)</Button>
        <Button variant="outline" aria-keyshortcuts="Control+s Meta+s" onClick={() => save()}>บันทึกฉบับร่าง (Ctrl+S)</Button>
        <Button onClick={() => save(true)}>บันทึกและล็อก</Button>
      </div>
      <ConfirmDialog isOpen={blocker.state === 'blocked'} title="ออกโดยไม่บันทึก?" description="ข้อมูลที่แก้ไขจะหายไป"
        confirmText="ออกโดยไม่บันทึก" isDangerous onCancel={() => blocker.reset?.()} onConfirm={() => blocker.proceed?.()} />
    </fieldset>
  );
}
