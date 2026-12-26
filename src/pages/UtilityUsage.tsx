import { useBlocker } from 'react-router-dom';
import { ConfirmDialog } from '../component/dialog';
import { getContractFloor, inPeriod } from '../lib/billing';
import { draftMonth, readDrafts, storeDrafts, type ReadingDraft } from '../lib/meterDrafts';
import { useConfirmation } from '../component/useConfirmation';
import { focusInvalid } from '../lib/focusInvalid';
import { Loading } from '../component/Loading';
import React, { useState, useEffect, useCallback } from 'react';
import { isAxiosError } from 'axios';
import { ClipboardList, Save, Zap, Droplets } from 'lucide-react';
import { Button } from '../component/ui/button';
import { Input } from '../component/ui/input';
import { Select } from '../component/ui/select';
import api from '../lib/axios';
import { useToast } from '../context/ToastContext';

const THAI_MONTHS = [
  'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
];

interface UtilityType {
  id: number;
  uType: string;
  ratePerUnit: number;
  useMeter: boolean;
}

interface Contract {
  id: number;
  roomId: number;
  customerId: number;
  monthlyRentRate: number;
  contractStatus: string;
  startDate: string;
  endDate?: string;
  invoices: { invoiceDate: string; paymentStatus: string; _count?: { payments: number } }[];
  customer?: { fullName: string };
  room?: { roomNumber: number; floor?: number };
}

interface UsageRecord {
  id: number;
  roomId: number;
  recordDate: string;
  utilityUnit: string;
  monthlyContractId: number | null;
  previousReading: string | null;
  currentReading: string | null;
  uTypeId: number;
  month: number;
  year: number;
}

interface Draft extends ReadingDraft {
  error?: string;
  conflict?: UsageRecord;
}

function readingBase(record: UsageRecord | undefined, meter: boolean, previous: string) {
  return JSON.stringify([record?.id, meter, String(record?.currentReading ?? record?.utilityUnit ?? ''), previous]);
}

const validReading = (input: string) => /^\d{1,10}(\.\d{1,2})?$/.test(input);

function usageUnits({ value, previous }: Draft, meter: boolean) {
  if (!validReading(value) || (meter && !validReading(previous))) return null;
  const units = (Math.round(Number(value) * 100) - (meter ? Math.round(Number(previous) * 100) : 0)) / 100;
  return units >= 0 && units < 100000000 ? units : null;
}

const getUtilityIcon = (uType: string) => {
  const lower = uType.toLowerCase();
  if (lower.includes('ไฟ') || lower.includes('electric')) return <Zap size={16} className="text-yellow-500" />;
  if (lower.includes('น้ำ') || lower.includes('water')) return <Droplets size={16} className="text-blue-500" />;
  return <div className="w-4 h-4 rounded-full bg-gray-400" />;
};

const getUtilityColor = (uType: string) => {
  const lower = uType.toLowerCase();
  if (lower.includes('ไฟ') || lower.includes('electric')) return { bg: 'bg-yellow-50', border: 'border-yellow-200', text: 'text-yellow-700', badge: 'bg-yellow-100 text-yellow-800' };
  if (lower.includes('น้ำ') || lower.includes('water')) return { bg: 'bg-blue-50', border: 'border-blue-200', text: 'text-blue-700', badge: 'bg-blue-100 text-blue-800' };
  return { bg: 'bg-gray-50', border: 'border-gray-200', text: 'text-gray-700', badge: 'bg-gray-100 text-gray-800' };
};

export const UtilityUsage: React.FC = () => {
  const { addToast } = useToast();
  const now = new Date();
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth());
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [selectedFloor, setSelectedFloor] = useState<string>('all');

  const [utilityTypes, setUtilityTypes] = useState<UtilityType[]>([]);
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [usages, setUsages] = useState<UsageRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [drafts, setDrafts] = useState<Record<string, Draft>>(readDrafts);
  const draftKeys = Object.keys(drafts);
  const hasDrafts = draftKeys.length > 0;
  const [backupFailed, setBackupFailed] = useState(false);
  const blocker = useBlocker(hasDrafts);
  useEffect(() => {
    if (!hasDrafts && blocker.state === 'blocked') blocker.proceed();
  }, [hasDrafts, blocker]);

  useEffect(() => { setBackupFailed(!storeDrafts(drafts)); }, [drafts]);
  useEffect(() => {
    if (!hasDrafts) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = true; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [hasDrafts]);

  function discard(key: string) {
    setDrafts(prev => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }
  const [progress, setProgress] = useState<{ key: string; index: number; total: number } | null>(null);
  const saving = progress !== null;
  const { ask, confirmation } = useConfirmation();

  const fetchData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [typesRes, contractsRes, usagesRes] = await Promise.all([
        api.get('/utilities'),
        api.get('/monthly-contracts'),
        api.get('/utility-usages'),
      ]);
      setUtilityTypes(typesRes.data || []);
      const active = (contractsRes.data || []).filter(
        (c: Contract) => c.contractStatus === 'ACTIVE' || c.contractStatus === 'NOTICE'
      );
      setContracts(active);
      setUsages(usagesRes.data || []);
    } catch {
      addToast('เกิดข้อผิดพลาดในการโหลดข้อมูล', 'error');
    } finally {
      setIsLoading(false);
    }
  }, [addToast]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const month = selectedMonth + 1;
  const period = selectedYear * 12 + month;
  const monthKey = `${selectedYear}-${String(month).padStart(2, '0')}`;
  const records = new Map(usages.map(u => [`${u.roomId}:${u.uTypeId}:${u.year * 12 + u.month}`, u]));
  const rowData = Object.fromEntries(contracts.map(c => {
    const paid = c.invoices?.some(i => i.invoiceDate.startsWith(monthKey) && (i.paymentStatus === 'PAID' || i._count?.payments > 0));
    const cells = utilityTypes.map(ut => {
      const prefix = `${c.roomId}:${ut.id}:`;
      const key = `${c.id}:${ut.id}:${period}`;
      const existing = records.get(prefix + period);
      const prior = records.get(prefix + (period - 1));
      const meter = existing ? existing.currentReading != null : ut.useMeter;
      const carried = meter && prior?.monthlyContractId === c.id ? prior.currentReading : null;
      const otherTenant = existing?.currentReading != null && existing.monthlyContractId !== c.id;
      const original = {
        value: String(existing?.currentReading ?? existing?.utilityUnit ?? ''),
        previous: String(carried ?? existing?.previousReading ?? ''),
      };
      const base = readingBase(existing, meter, original.previous);
      const draft: Draft = { ...original, base, ...drafts[key] };
      if (carried != null) draft.previous = String(carried);
      const dirty = draft.value !== original.value || draft.previous !== original.previous;
      const changed = draft.base !== base;
      const units = usageUnits(draft, meter);
      return [ut.id, { key, existing, meter, locked: carried != null, otherTenant, paid,
        draft, dirty, original, changed, units, cost: (units ?? 0) * Number(ut.ratePerUnit) }] as const;
    });
    return [c.id, Object.fromEntries(cells)] as const;
  }));

  const getCellCost = (contractId: number, ut: UtilityType) => {
    const cell = rowData[contractId][ut.id];
    return cell.otherTenant ? 0 : cell.cost;
  };

  const getRoomTotal = (contractId: number, rent: number): number => {
    let total = rent;
    utilityTypes.forEach((ut) => { total += getCellCost(contractId, ut); });
    return total;
  };

  const floorOptions = Array.from(
    new Set(
      contracts
        .map((c) => getContractFloor(c))
        .filter((floor): floor is number => typeof floor === 'number')
    )
  ).sort((a, b) => a - b);

  const displayedContracts = contracts.filter((c) => {
    if (!inPeriod(c, monthKey)) return false;
    if (selectedFloor === 'all') return true;
    return getContractFloor(c) === Number(selectedFloor);
  }).sort((a, b) => a.roomId - b.roomId);

  const visible = displayedContracts.flatMap(c => utilityTypes.map(ut => ({ c, ut, cell: rowData[c.id][ut.id] })));
  const visibleKeys = new Set(visible.map(({ cell }) => cell.key));
  const hiddenKeys = draftKeys.filter(key => !visibleKeys.has(key));
  const edits = visible.filter(({ cell }) => cell.dirty && !cell.otherTenant && !cell.paid);
  const handleSave = async () => {
    if (saving) return;
    const stale = edits.find(({ cell }) => cell.changed || cell.draft.conflict);
    if (stale) return addToast(`ตรวจสอบค่าล่าสุดของห้อง ${stale.c.roomId} ก่อนบันทึก`, 'warning');
    if (!edits.length) return addToast('ไม่มีข้อมูลที่ต้องบันทึก', 'warning');
    const invalid = edits.find(({ cell }) => cell.units == null);
    if (invalid) {
      focusInvalid();
      return addToast(`ตรวจสอบ${invalid.ut.uType} ห้อง ${invalid.c.roomId} ก่อนบันทึก`, 'warning');
    }

    let saved = 0;
    let cancelled = 0;
    const failures: string[] = [];
    try {
      for (const [index, { c, ut, cell }] of edits.entries()) {
        const { key, existing, draft, meter } = cell;
        setProgress({ key, index: index + 1, total: edits.length });
        const payload = meter
          ? { monthlyContractId: c.id, currentReading: draft.value, previousReading: draft.previous }
          : { utilityUnit: draft.value };
        const expected = meter
          ? { currentReading: existing?.currentReading, previousReading: existing?.previousReading }
          : { utilityUnit: existing?.utilityUnit };
        const save = (confirmation?: string) => existing
          ? api.put(`/utility-usages/${existing.id}`, { ...payload, expected, confirmation })
          : api.post('/utility-usages', { roomId: c.roomId, uTypeId: ut.id, year: selectedYear, month, ...payload, confirmation });

        try {
          const response = await save().catch(async err => {
            const message = err.response?.data?.confirmation;
            if (!message) throw err;
            const approved = await ask({ title: 'ยืนยันการปรับยอด?', description: message, confirmText: 'ปรับยอด' });
            return approved ? save(message) : null;
          });
          if (!response) {
            cancelled++;
            continue;
          }
          const { adjustedNext, ...record } = response.data;
          const updates: UsageRecord[] = adjustedNext ? [record, adjustedNext] : [record];
          setUsages(prev => [...prev.filter(u => !updates.some(item => item.id === u.id)), ...updates]);
          discard(key);
          saved++;
        } catch (err) {
          const details = isAxiosError(err) ? err.response?.data : undefined;
          const error = details?.error || 'ตรวจสอบการเชื่อมต่อแล้วลองอีกครั้ง';
          failures.push(`ห้อง ${c.roomId} ${ut.uType}`);
          setDrafts(prev => ({ ...prev, [key]: { ...draft, error, conflict: details?.currentUsage } }));
        }
      }
    } finally {
      setProgress(null);
    }
    if (saved === edits.length) return addToast(`บันทึกครบ ${saved} รายการ`, 'success');
    const summary = [`บันทึกแล้ว ${saved}/${edits.length} รายการ`];
    if (failures.length) summary.push(`ไม่สำเร็จ ${failures.length} รายการ (${failures[0]}${failures.length > 1 ? ' และรายการที่แสดงสีแดง' : ''})`);
    if (cancelled) summary.push(`ยกเลิก ${cancelled} รายการ`);
    addToast(summary.join(' · '), failures.length && !saved ? 'error' : 'warning');
  };

  const buddhistYears = Array.from({ length: 5 }, (_, i) => now.getFullYear() - 2 + i);
  const fmt = (n: number) => n.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const savedCount = (c: Contract) => utilityTypes.filter(ut => {
    const cell = rowData[c.id][ut.id];
    return cell.existing && !cell.otherTenant;
  }).length;
  const complete = (c: Contract) => utilityTypes.length > 0 && savedCount(c) === utilityTypes.length;
  const filledCount = displayedContracts.filter(complete).length;
  const partialCount = displayedContracts.filter(c => savedCount(c) > 0 && !complete(c)).length;
  const hidden = hiddenKeys.length ? draftMonth(hiddenKeys[0]) : null;

  return (
    <div className="space-y-6">
      {confirmation}
      <ConfirmDialog isOpen={blocker.state === 'blocked'} title={saving ? 'กำลังบันทึกข้อมูล' : 'ยังมีรายการที่ไม่ได้บันทึก'}
        description={saving ? 'โปรดรอให้บันทึกเสร็จก่อนออกจากหน้า' :
          `รอบันทึก ${draftKeys.length} รายการ รวมทุกชั้นและทุกเดือน\n` +
          (backupFailed ? 'เก็บร่างไม่ได้ หากออกข้อมูลจะหาย' : 'กลับมาแก้ต่อได้ในแท็บนี้จนกว่าจะปิดแท็บ')}
        confirmText={saving ? 'รอบันทึก' : backupFailed ? 'ออกและทิ้งข้อมูล' : 'ออกและเก็บร่าง'}
        isDangerous={backupFailed && !saving}
        onCancel={() => blocker.reset?.()} onConfirm={() => saving ? blocker.reset?.() : blocker.proceed?.()} />
      <div className="rounded-2xl bg-gradient-to-r from-sky-50 via-white to-emerald-50 border border-sky-100 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-indigo-100 rounded-xl flex items-center justify-center">
              <ClipboardList size={20} className="text-indigo-600" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-gray-800">จัดการการใช้สาธารณูปโภค</h1>
              <p className="text-sm text-gray-500">บันทึกหน่วยการใช้งานรายเดือนและคำนวณยอดรวมรายห้อง</p>
            </div>
          </div>
        </div>
      </div>

      {/* Month/Year + Save */}
      <div className="bg-white rounded-xl shadow p-5">
        <div className="flex flex-wrap items-end gap-4">
          <div className="flex-1 min-w-[160px]">
            <label className="block text-sm font-medium text-gray-700 mb-1">เดือน</label>
            <Select disabled={saving} value={selectedMonth} onChange={(e) => setSelectedMonth(Number(e.target.value))}>
              {THAI_MONTHS.map((m, i) => (<option key={i} value={i}>{m}</option>))}
            </Select>
          </div>
          <div className="flex-1 min-w-[160px]">
            <label className="block text-sm font-medium text-gray-700 mb-1">ปี พ.ศ. (ค.ศ.)</label>
            <Select disabled={saving} value={selectedYear} onChange={(e) => setSelectedYear(Number(e.target.value))}>
              {buddhistYears.map((y) => (<option key={y} value={y}>{y + 543} ({y})</option>))}
            </Select>
          </div>
          <div className="flex-1 min-w-[160px]">
            <label className="block text-sm font-medium text-gray-700 mb-1">ชั้น</label>
            <Select disabled={saving} value={selectedFloor} onChange={(e) => setSelectedFloor(e.target.value)}>
              <option value="all">ทุกชั้น</option>
              {floorOptions.map((floor) => (
                <option key={floor} value={String(floor)}>ชั้น {floor}</option>
              ))}
            </Select>
          </div>
          <Button title="บันทึก (Ctrl+S)" aria-keyshortcuts="Control+s Meta+s" disabled={saving || isLoading} onClick={handleSave} className="flex items-center gap-2 whitespace-nowrap">
            <Save size={16} />
            <span role="status">{progress ? `กำลังบันทึก ${progress.index}/${progress.total}` : `บันทึก${selectedFloor === 'all' ? 'ทุกชั้น' : 'ชั้น ' + selectedFloor} (${edits.length})`}</span>
          </Button>
        </div>
      </div>

      {hasDrafts && <div className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-950">
        <span role="status">รอบันทึก {draftKeys.length} รายการ · {backupFailed ? 'เก็บร่างไม่ได้ กรุณาบันทึกก่อนออก' : 'เก็บร่างไว้ในแท็บนี้'}</span>
        {hidden && <Button size="sm" variant="outline" disabled={saving} onClick={() => {
          setSelectedMonth(hidden.monthIndex);
          setSelectedYear(hidden.year);
          setSelectedFloor('all');
        }}>นอกตัวกรอง {hiddenKeys.length} รายการ · ดู {THAI_MONTHS[hidden.monthIndex]} {hidden.year + 543}</Button>}
        <Button size="sm" variant="ghost" disabled={saving} onClick={async () => {
          if (await ask({ title: 'ทิ้งร่างทุกงวด?', description: `ล้างข้อมูลที่ยังไม่ได้บันทึก ${draftKeys.length} รายการ รวมทุกชั้นและทุกเดือน`, confirmText: 'ทิ้งร่างทั้งหมด', isDangerous: true })) setDrafts({});
        }}>ทิ้งร่างทั้งหมด</Button>
      </div>}
      {/* Rate summary + status */}
      <div className="flex flex-wrap gap-4">
        {utilityTypes.map((ut) => {
          const colors = getUtilityColor(ut.uType);
          return (
            <div key={ut.id} className={`flex items-center gap-3 px-4 py-3 rounded-xl border ${colors.bg} ${colors.border}`}>
              {getUtilityIcon(ut.uType)}
              <div>
                <p className="text-xs font-medium text-gray-500">{ut.uType}</p>
                <p className={`text-lg font-bold ${colors.text}`}>{Number(ut.ratePerUnit)} <span className="text-xs font-normal">บาท/หน่วย</span></p>
              </div>
            </div>
          );
        })}
        <div className="flex items-center gap-3 px-4 py-3 rounded-xl border bg-emerald-50 border-emerald-200">
          <div>
            <p className="text-xs font-medium text-gray-500">บันทึกครบ</p>
            <p className="text-lg font-bold text-emerald-700">{filledCount} <span className="text-xs font-normal">/ {displayedContracts.length} ห้อง</span></p>
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl shadow overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3 border-b bg-gray-50">
          <h2 className="font-semibold text-gray-700">
            บันทึกเดือน {THAI_MONTHS[selectedMonth]} {selectedYear + 543}
          </h2>
          <span className="text-sm text-gray-500">
            ครบ {filledCount}/{displayedContracts.length} ห้อง · บางส่วน {partialCount} ห้อง
          </span>
        </div>

        {isLoading ? (
          <Loading />
        ) : displayedContracts.length === 0 ? (
          <div className="py-16 text-center text-gray-400">ไม่พบสัญญาที่ใช้งาน</div>
        ) : (
          <div className="data-grid overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 border-b">
                  <th className="px-4 py-3 text-left font-semibold text-gray-600 w-16">ห้อง</th>
                  <th className="px-4 py-3 text-left font-semibold text-gray-600">ผู้เช่า</th>
                  <th className="px-4 py-3 text-right font-semibold text-gray-600 whitespace-nowrap">
                    ค่าเช่า (บาท)
                  </th>
                  {utilityTypes.map((ut) => {
                    const colors = getUtilityColor(ut.uType);
                    return (
                      <th key={ut.id} className={`px-4 py-3 font-semibold whitespace-nowrap ${colors.text}`}>
                        <div className="flex items-center justify-center gap-1.5">
                          {getUtilityIcon(ut.uType)}
                          <span>{ut.uType}</span>
                        </div>
                        <div className="text-[11px] font-normal text-gray-400 mt-0.5">
                          {Number(ut.ratePerUnit)} บาท/หน่วย
                        </div>
                      </th>
                    );
                  })}
                  <th className="px-4 py-3 text-right font-semibold text-indigo-700 whitespace-nowrap">
                    รวม (บาท)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {displayedContracts.map((c) => {
                  const hasData = complete(c);
                  const roomTotal = getRoomTotal(c.id, c.monthlyRentRate);

                  return (
                    <tr key={c.id} className={`hover:bg-gray-50/70 transition-colors ${hasData ? 'bg-emerald-50/30' : ''}`}>
                      {/* ห้อง */}
                      <td className="px-4 py-3">
                        <div className="w-9 h-9 bg-indigo-100 rounded-lg flex items-center justify-center">
                          <span className="text-sm font-black text-indigo-700">
                            {c.room?.roomNumber ?? c.roomId}
                          </span>
                        </div>
                      </td>
                      {/* ผู้เช่า */}
                      <td className="px-4 py-3">
                        <p className="font-medium text-gray-800">{c.customer?.fullName ?? '-'}</p>
                      </td>
                      {/* ค่าเช่า */}
                      <td className="px-4 py-3 text-right text-gray-600 font-medium whitespace-nowrap">
                        {fmt(c.monthlyRentRate)}
                      </td>
                      {/* utility inputs */}
                      {utilityTypes.map((ut) => {
                        const colors = getUtilityColor(ut.uType);
                        const cell = rowData[c.id][ut.id];
                        const { draft, meter, units, dirty, existing, paid } = cell;
                        const pending = progress?.key === cell.key;
                        const failed = dirty && !pending && draft.error;
                        const latest = draft.conflict;
                        const field = (name: 'value' | 'previous', label: string) => (
                          <label className="flex flex-col gap-1 2xl:flex-row 2xl:items-center 2xl:justify-between 2xl:gap-2 whitespace-nowrap text-xs text-gray-700">
                            {label}
                            <Input type="number" min="0" step="0.01" inputMode="decimal"
                              aria-label={`ห้อง ${c.roomId} ${ut.uType} ${label}`}
                              aria-invalid={dirty && units == null && (name === 'value' || !validReading(draft.previous))}
                              disabled={saving || paid || !!latest || cell.changed} value={draft[name]} placeholder="—"
                              onChange={e => {
                                const value = e.target.value;
                                const next = { ...draft, [name]: value, error: undefined };
                                if (next.value === cell.original.value && next.previous === cell.original.previous) discard(cell.key);
                                else setDrafts(prev => ({ ...prev, [cell.key]: next }));
                              }}
                              className="2xl:max-w-32 bg-white text-right text-sm tabular-nums disabled:bg-gray-100" />
                          </label>
                        );

                        return (
                          <td key={ut.id} className="px-3 py-2">
                            {drafts[cell.key] && (cell.changed || paid || cell.otherTenant || !dirty) && (
                              <div className="mb-1 text-sm text-amber-900">
                                {cell.changed ? 'ข้อมูลเปลี่ยนแล้ว' : 'ตรวจสอบร่าง'} · ร่าง {draft.value || '—'} / ล่าสุด {cell.original.value || '—'}
                                <Button size="sm" variant="outline" disabled={saving} onClick={() => discard(cell.key)}>ใช้ค่าล่าสุดแทนร่าง</Button>
                              </div>
                            )}
                            {cell.otherTenant ? <p className="text-xs text-amber-800">มีรายการของสัญญาอื่นแล้ว</p> : (
                              <div className={`min-w-32 2xl:min-w-48 space-y-1.5 rounded-lg border p-2 ${colors.bg} ${colors.border}`}>
                                {meter && (cell.locked ? (
                                  <p className="flex flex-wrap justify-between gap-1 px-1 text-xs text-gray-600">
                                    มิเตอร์ก่อน <span className="tabular-nums">{draft.previous}</span>
                                  </p>
                                ) : field('previous', 'มิเตอร์ก่อน'))}
                                {field('value', meter ? 'มิเตอร์ปัจจุบัน' : 'หน่วย')}
                                {units != null ? (
                                  <p className={`text-right text-xs font-medium tabular-nums ${colors.text}`}>
                                    {meter && `${units} หน่วย · `}{fmt(cell.cost)} บาท
                                  </p>
                                ) : dirty && (
                                  <p className="text-xs text-red-700">
                                    {meter && draft.previous && draft.value && Number(draft.value) < Number(draft.previous)
                                      ? 'มิเตอร์ปัจจุบันต่ำกว่ามิเตอร์ก่อน' : 'กรอกให้ครบ ทศนิยมไม่เกิน 2 ตำแหน่ง'}
                                  </p>
                                )}
                                <p className={`text-right text-xs ${failed ? 'text-red-700' : pending ? 'text-blue-700' : dirty ? 'text-amber-800' : existing ? 'text-emerald-700' : 'text-gray-600'}`}>
                                  {paid ? 'ล็อก · รับชำระแล้ว' : pending ? 'กำลังบันทึก' : failed ? `บันทึกไม่สำเร็จ · ${failed}` :
                                    dirty ? 'รอบันทึก' : existing ? 'บันทึกแล้ว' : 'ยังไม่ได้จด'}
                                </p>
                                {latest && (
                                  <button type="button" disabled={saving} className="text-xs text-blue-800 underline"
                                    onClick={() => {
                                      setUsages(prev => prev.map(u => u.id === latest.id ? latest : u));
                                      const base = readingBase(latest, meter, cell.locked ? cell.original.previous : String(latest.previousReading ?? ''));
                                      setDrafts(prev => ({ ...prev, [cell.key]: { value: draft.value, previous: draft.previous, base } }));
                                    }}>
                                    ค่าล่าสุด {meter ? `${latest.previousReading} → ${latest.currentReading}` : latest.utilityUnit} · รับทราบและแก้ไขต่อ
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                        );
                      })}
                      {/* รวม */}
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <span className="font-bold text-indigo-700">{fmt(roomTotal)}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              {/* Footer summary */}
              {displayedContracts.length > 0 && (
                <tfoot className="border-t-2 border-gray-200 bg-gray-50">
                  <tr>
                    <td colSpan={2} className="px-4 py-3 font-semibold text-gray-600">รวมทั้งหมด</td>
                    <td className="px-4 py-3 text-right font-semibold text-gray-700 whitespace-nowrap">
                      {fmt(displayedContracts.reduce((s, c) => s + c.monthlyRentRate, 0))}
                    </td>
                    {utilityTypes.map((ut) => {
                      const totalCost = displayedContracts.reduce((s, c) => s + getCellCost(c.id, ut), 0);
                      const colors = getUtilityColor(ut.uType);
                      return (
                        <td key={ut.id} className="px-3 py-3 text-center">
                          <span className={`text-sm font-semibold ${colors.text}`}>
                            {totalCost > 0 ? fmt(totalCost) : '-'}
                          </span>
                        </td>
                      );
                    })}
                    <td className="px-4 py-3 text-right font-bold text-indigo-700 whitespace-nowrap">
                      {fmt(displayedContracts.reduce((s, c) => s + getRoomTotal(c.id, c.monthlyRentRate), 0))}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default UtilityUsage;
