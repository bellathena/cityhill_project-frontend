import writeXlsxFile, { type Row, type Cell } from 'write-excel-file';
import { period, type Report } from './financialReport.ts';

export function workbookRows(report: Report): Row[] {
  const money = (value: string): Cell => Number(value) ? { type: Number, value: Number(value), format: '#,##0.00' } : null;
  const formula = (value: string): Cell => ({ type: 'Formula', value, format: '#,##0.00', fontWeight: 'bold' });
  const last = report.items.length + 2;
  const items = [...report.items].sort((a, b) => a.date.localeCompare(b.date));
  return [
    [{ value: (report.title || 'บัญชีรายรับ-รายจ่าย') + ' วันที่ ' + period(report), span: 5, fontWeight: 'bold' }],
    ['วัน/เดือน/ปี', 'รายการ', 'รายรับ', 'รายจ่าย', 'หมายเหตุ'].map(value => ({ value, fontWeight: 'bold' })),
    ...items.map((item): Row => [
      { type: Date, value: new Date(item.date), format: 'dd/mm/yyyy' },
      { type: String, value: item.description }, money(item.income), money(item.expense), { type: String, value: item.note },
    ]),
    [null, { value: 'รวม' }, formula(`SUM(C3:C${last})`), formula(`SUM(D3:D${last})`)],
    [null, { value: 'กำไร (ขาดทุน)' }, formula(`C${last + 1}-D${last + 1}`)],
  ];
}

export function exportExcel(report: Report) {
  return writeXlsxFile(workbookRows(report), {
    fileName: `รายรับ-รายจ่าย_${report.startDate}_${report.endDate}.xlsx`,
    columns: [17, 36, 20, 20, 38].map(width => ({ width })),
    stickyRowsCount: 2,
  });
}
