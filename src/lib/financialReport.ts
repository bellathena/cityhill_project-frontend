import { escapeText, fmtNum, printPages } from './printInvoice.ts';

export interface Entry {
  date: string;
  description: string;
  income: string;
  expense: string;
  note: string;
}

export interface Report {
  title: string;
  locked: boolean;
  id?: number;
  version?: number;
  startDate: string;
  endDate: string;
  items: Entry[];
}

export function totals(items: Pick<Entry, 'income' | 'expense'>[]) {
  let income = 0, expense = 0;
  for (const item of items) {
    income += Math.round(Number(item.income) * 100);
    expense += Math.round(Number(item.expense) * 100);
  }
  return { income: income / 100, expense: expense / 100, net: (income - expense) / 100 };
}

export function reportError({ startDate, endDate, items }: Report) {
  if (!startDate || !endDate || startDate > endDate) return { field: !startDate ? 'startDate' : 'endDate', message: 'กรุณาตรวจสอบช่วงวันที่รายงาน' };
  if (!items.length) return { field: 'add', message: 'กรุณาเพิ่มรายการ' };
  for (const [i, item] of items.entries()) {
    const label = 'แถวที่ ' + (i + 1) + ' ';
    if (!item.date || item.date < startDate || item.date > endDate) return { row: i, field: 'date', message: label + 'เลือกวันที่ภายในช่วงรายงาน' };
    if (!item.description.trim()) return { row: i, field: 'description', message: label + 'กรุณากรอกรายการ' };
    if (![item.income, item.expense].every(n => /^(?:\d{1,8}(?:\.\d{1,2})?)?$/.test(n))
      || (Number(item.income) > 0) === (Number(item.expense) > 0))
      return { row: i, field: 'amount', message: label + 'กรอกรายรับหรือรายจ่ายเพียงช่องเดียว ตั้งแต่ 0.01 ถึง 99,999,999.99 บาท' };
  }
}

const periodFormat = new Intl.DateTimeFormat('th-TH', {
  timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric',
});

export function period(report: Pick<Report, 'startDate' | 'endDate'>) {
  return periodFormat.formatRange(new Date(report.startDate), new Date(report.endDate));
}

export function printFinancialReport(report: Report, preview = false) {
  const title = (report.title?.trim() || 'บัญชีรายรับ-รายจ่าย') + ' วันที่ ' + period(report);
  const { income, expense, net } = totals(report.items);
  const items = [...report.items].sort((a, b) => a.date.localeCompare(b.date));
  const rows = items.map((item, i) => {
    const day = item.date === items[i - 1]?.date ? '' : new Date(item.date).toLocaleDateString('th-TH',
      { day: '2-digit', month: '2-digit', year: '2-digit', timeZone: 'UTC' });
    return `<tr><td>${day}</td><td>${escapeText(item.description)}</td>
      <td>${Number(item.income) ? fmtNum(Number(item.income)) : ''}</td>
      <td>${Number(item.expense) ? fmtNum(Number(item.expense)) : ''}</td><td>${escapeText(item.note)}</td></tr>`;
  });
  const last = rows.pop();
  return printPages(title, `
    <style>
      .ledger{width:180mm;margin:auto;font:16pt/1.5 'TH Sarabun New','Angsana New',Sarabun,serif}
      @media print{body>button{display:none!important}}
      .ledger h1{font-size:18pt;text-align:center;margin-bottom:2mm;overflow-wrap:anywhere}
      .ledger table{width:100%;border-collapse:collapse;table-layout:fixed}
      .ledger th,.ledger td{border:1px solid #000;padding:5px 8px;overflow-wrap:anywhere}
      .ledger tr,.ledger tbody:last-child{break-inside:avoid}
      .ledger td:first-child{text-align:center}
      .ledger td:nth-child(3),.ledger td:nth-child(4){text-align:right;font-variant-numeric:tabular-nums}
      /* The merged label shifts the totals one cell left. */
      .ledger .total{font-weight:bold}
      .ledger .total td:nth-child(2){text-align:right;font-variant-numeric:tabular-nums}
      .ledger .summary{border:none;text-align:left;padding:9mm 12% 0;font-weight:bold;line-height:2.4}
      .ledger .summary div{display:flex;justify-content:space-between}
      .ledger .summary div:last-child b{text-decoration:underline double}
    </style>
    <main class="ledger"><h1>${escapeText(title)}</h1>
    <table><colgroup><col style="width:16%"/><col style="width:30%"/><col style="width:17%"/><col style="width:17%"/><col/></colgroup>
    <thead><tr><th>วัน/เดือน/ปี</th><th>รายการ</th><th>รายรับ</th><th>รายจ่าย</th><th>หมายเหตุ</th></tr></thead>
    <tbody>${rows.join('')}</tbody>
    <tbody>${last}
      <tr class="total"><td colspan="2">รวม</td><td>${fmtNum(income)}</td><td>${fmtNum(expense)}</td><td></td></tr>
      <tr><td colspan="5" class="summary">สรุป รายรับ-รายจ่าย
        <div>รายรับ <b>${fmtNum(income)}</b></div>
        <div>รายจ่าย <b><u>${fmtNum(expense)}</u></b></div>
        <div>กำไร (ขาดทุน) <b>${fmtNum(net)}</b></div>
      </td></tr>
    </tbody></table></main>`, preview);
}

function pastedDate(text: string) {
  const match = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})$/);
  if (!match) return text;
  let year = Number(match[3]);
  if (match[3].length === 2) year += 2500;
  if (year >= 2400) year -= 543;
  return [year, match[2].padStart(2, '0'), match[1].padStart(2, '0')].join('-');
}

export function pastedRows(text: string, date: string, report: Report) {
  const lines = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n');
  if (lines[0].startsWith('วัน/เดือน/ปี\tรายการ\t')) lines.shift();
  if (!lines.length) throw new Error('ไม่มีรายการให้วาง');
  return lines.map((line, index) => {
    const fields = line.split('\t').map(field => field.trim());
    const invalid = new Error('ตรวจสอบข้อมูลที่วางบรรทัด ' + (index + 1) + ' และช่วงวันที่รายงาน');
    if (fields.length === 5 || (fields.length === 4 && /^\d+[/-]\d+[/-]\d+$/.test(fields[0]))) {
      const value = fields.shift();
      if (value) date = pastedDate(value);
    }
    if (fields.length < 3 || fields.length > 4 || !/^[1-9]\d{3}-\d\d-\d\d$/.test(date)
      || !Number.isFinite(Date.parse(date)) || !new Date(date).toISOString().startsWith(date)) throw invalid;
    const [description, income, expense, note = ''] = fields;
    const amount = (s: string) => /^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(s) ? s.replaceAll(',', '') : s;
    const row = { date, description, income: amount(income), expense: amount(expense), note };
    if (description.length > 255 || note.length > 255 || reportError({ ...report, items: [row] })) throw invalid;
    return row;
  });
}

export function matchesReport(report: Pick<Report, 'title' | 'startDate' | 'endDate'>, search: string, from: string, to: string) {
  return (!from || report.endDate.slice(0, 10) >= from) && (!to || report.startDate.slice(0, 10) <= to)
    && (report.title || 'บัญชีรายรับ-รายจ่าย').toLowerCase().includes(search.trim().toLowerCase());
}
