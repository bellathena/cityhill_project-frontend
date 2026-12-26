import { invoicePaymentState, satang } from './billing.ts';
import type { teacherStatement } from './teacherStatement';

export const THAI_MONTHS = [
  'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
];

export interface MeterReading {
  previousReading: number | string | null;
  currentReading: number | string | null;
}

export interface Invoice {
  id: string;
  contractId: number;
  roomNumber: string;
  customerName: string;
  month: number;
  year: number;
  rent: number;
  electricityReadings?: MeterReading[];
  waterReadings?: MeterReading[];
  electricityUnits: number;
  electricityAmount: number;
  waterUnits: number;
  waterAmount: number;
  otherAmount: number;
  otherItems?: { readings?: MeterReading[]; name: string; units: number; amount: number }[];
  total: number;
  status: 'PENDING' | 'PAID';
  createdAt: string;
}

const thaiOnes = ['', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'];

function toThaiWords(n: number): string {
  if (n === 0) return '';
  if (n >= 1000000) return toThaiWords(Math.floor(n / 1000000)) + 'ล้าน' + toThaiWords(n % 1000000);
  let result = '';
  let rem = n;
  const bigUnits: [number, string][] = [[100000, 'แสน'], [10000, 'หมื่น'], [1000, 'พัน'], [100, 'ร้อย']];
  for (const [val, name] of bigUnits) {
    if (rem >= val) { result += thaiOnes[Math.floor(rem / val)] + name; rem %= val; }
  }
  let hadTens = false;
  if (rem >= 10) {
    const d = Math.floor(rem / 10);
    result += d === 2 ? 'ยี่สิบ' : d === 1 ? 'สิบ' : thaiOnes[d] + 'สิบ';
    rem %= 10; hadTens = true;
  }
  if (rem > 0) result += (hadTens && rem === 1) ? 'เอ็ด' : thaiOnes[rem];
  return result;
}

export function escapeText(value: string): string {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

export function fmtNum(n: number): string {
  return n.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function amountWords(total: number): string {
  const satang = Math.round(total * 100);
  const baht = Math.floor(satang / 100);
  return (baht === 0 ? 'ศูนย์' : toThaiWords(baht)) + 'บาท' +
    (satang % 100 ? toThaiWords(satang % 100) + 'สตางค์' : 'ถ้วน');
}

function meterDetails(readings: MeterReading[] = []) {
  return readings.map(({ previousReading, currentReading }) => {
    if (previousReading == null || currentReading == null) return '';
    const before = Number(previousReading);
    const after = Number(currentReading);
    if (!Number.isFinite(before) || !Number.isFinite(after)) return '';
    return ` <span class="meter">(ก่อน ${before} หลัง ${after})</span>`;
  }).join('');
}

function buildInvoicePage(inv: Invoice): string {
  const rentMonth = (inv.month + 1) % 12;
  const rentYear = inv.year + (rentMonth === 0 ? 1 : 0);
  const fmtUnits = (n: number) => Number(n).toLocaleString('th-TH');
  const dateStr = new Date(inv.createdAt).toLocaleDateString('th-TH', {
    day: 'numeric', month: 'long', year: 'numeric',
  });

  const items = [
    { name: 'ค่าเช่าห้องรวมเฟอร์นิเจอร์', units: null, amount: inv.rent },
    { name: 'ค่าไฟฟ้า', readings: inv.electricityReadings, units: inv.electricityUnits, amount: inv.electricityAmount },
    { name: 'ค่าน้ำ', readings: inv.waterReadings, units: inv.waterUnits, amount: inv.waterAmount },
    ...(inv.otherItems ?? []),
  ];

  return `
<div class="page">
  <div class="title-main">CITYHILL APARTMENT</div>
  <div class="title-sub">ใบแจ้งหนี้</div>

  <div class="top-right">
    <div class="top-right-block">
      หมายเลขห้อง&nbsp;<span class="uline">&nbsp;${escapeText(inv.roomNumber)}&nbsp;</span><br/>
      วันที่&nbsp;<span class="uline">&nbsp;${dateStr}&nbsp;</span>
    </div>
  </div>

  <div class="customer-row">
    ผู้เช่า <span class="uline">${escapeText(inv.customerName)}</span>
  </div>

  <table class="charges">
    <caption>รายการประจำเดือน ${THAI_MONTHS[rentMonth]} ${rentYear}</caption>
    <colgroup><col/><col style="width:23%"/><col style="width:30%"/></colgroup>
    <thead>
      <tr><th scope="col">รายการ</th><th scope="col">จำนวนหน่วย</th><th scope="col">จำนวนเงิน (บาท)</th></tr>
    </thead>
    <tbody>
      ${items.map(item => `
      <tr>
        <th scope="row">${escapeText(item.name)}${meterDetails(item.readings)}</th>
        <td>${item.units == null ? '—' : fmtUnits(item.units)}</td>
        <td>${fmtNum(item.amount)}</td>
      </tr>`).join('')}
    </tbody>
    <tfoot>
      <tr><th scope="row" colspan="2">ยอดรวมทั้งสิ้น (บาท)</th><td>${fmtNum(inv.total)}</td></tr>
    </tfoot>
  </table>

  <div class="words-row">
    (&nbsp;<span class="words-inner">${amountWords(inv.total)}</span>&nbsp;)
  </div>

  <div class="sig-section">
    <div class="sig-block">
      ลงชื่อ&nbsp;<span class="sig-line"></span><br/>
      ผู้แจ้ง
    </div>
  </div>

  <div class="notes">
    <strong>หมายเหตุ</strong>
    <ol>
      <li>กรุณาโอนเงินเข้าบัญชี &ldquo;นายณรงค์ชัย  เลาหวิริยานนท์&rdquo; ธนาคารกรุงเทพ เลขที่บัญชี 420-006181-2</li>
      <li>แจ้งหลักฐานการโอนเงินผ่าน Line:@0630827638</li>
      <li>ค่าเช่าชำระไม่เกินวันที่ห้าของเดือนเกินกำหนดปรับวันละ 100 บาท</li>
    </ol>
  </div>
</div>`;
}

const printStyles = `
  @page{size:A4 portrait;margin:15mm}
  @font-face{font-family:Sarabun;src:url('/fonts/sarabun/sarabun-latin-400-normal.woff2') format('woff2')}
  @font-face{font-family:Sarabun;src:url('/fonts/sarabun/sarabun-latin-700-normal.woff2') format('woff2');font-weight:700}
  @font-face{font-family:Sarabun;src:url('/fonts/sarabun/sarabun-thai-400-normal.woff2') format('woff2');unicode-range:U+0E00-0E7F}
  @font-face{font-family:Sarabun;src:url('/fonts/sarabun/sarabun-thai-700-normal.woff2') format('woff2');font-weight:700;unicode-range:U+0E00-0E7F}
  *{margin:0;padding:0;box-sizing:border-box}
  body{font:16px/1.5 Sarabun,'TH Sarabun New',Arial,sans-serif;background:#fff;color:#000}
  .page{position:relative;width:180mm;min-height:266mm;margin:20px auto;border:1.5px solid #000;padding:8mm;display:flex;flex-direction:column;font:16pt/1.5 'TH Sarabun New','Angsana New',Sarabun,serif}
  .receipt-label{position:absolute;top:8mm;right:8mm;border:1px solid #555;padding:3px 12px;font-size:16pt;font-weight:bold}
  .watermark{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%) rotate(-30deg);white-space:nowrap;font-size:48px;font-weight:bold;color:#000;opacity:.14;pointer-events:none;print-color-adjust:exact}
  .receipt-info{display:grid;grid-template-columns:1fr auto;gap:8px 20px;margin:24px 0 32px;overflow-wrap:anywhere}
  .receipt-info :nth-child(even){text-align:right}
  .receipt-signature{margin-top:28mm}
  .title-main{text-align:center;font-weight:bold;font-size:18pt;letter-spacing:2px}
  .title-sub{text-align:center;font-size:18pt;font-weight:bold;margin-bottom:14px}
  .top-right{display:flex;justify-content:flex-end;margin-bottom:8px}
  .top-right-block{line-height:1.9}
  .uline{display:inline-block;border-bottom:1px solid #555;min-width:180px;text-align:center}
  .customer-row{margin-bottom:20px}
  .customer-row .uline{min-width:320px;max-width:90%;overflow-wrap:anywhere}
  .charges{width:100%;border-collapse:collapse;table-layout:fixed;font-variant-numeric:tabular-nums;line-height:1.25}
  .charges caption{font-weight:bold;margin-bottom:12px}
  .charges tr{break-inside:avoid}
  .charges th,.charges td{border:1px solid #888;padding:4px 12px;text-align:right;overflow-wrap:anywhere}
  .charges thead th{font-size:16pt;background:#f2f2f2;border-bottom:1.5px solid #333}
  .charges thead th:first-child,.charges tbody th{text-align:left}
  .charges tbody th{font-weight:normal}
  .charges .meter{display:inline-block;max-width:100%}
  .charges tfoot th,.charges tfoot td{border-top:2px solid #333;font-weight:bold;padding-block:10px}
  .words-row{text-align:center;font-size:16pt;margin:12px 0 24px;line-height:1.7}
  .words-inner{display:inline-block;border-bottom:1px solid #000;min-width:340px;text-align:center;padding:0 8px}
  .sig-section{display:flex;justify-content:flex-end;font-size:16pt;line-height:2;margin:12px 0 24px}
  .sig-block{text-align:center}
  .sig-line{display:inline-block;border-bottom:1px solid #000;min-width:180px}
  .notes{margin-top:auto;font-size:16pt;line-height:1.65;border-top:1px solid #888;padding-top:10px;break-inside:avoid}
  .notes ol{padding-left:1.6em}
  .statement{width:180mm;margin:auto;font:16pt/1.5 'TH Sarabun New','Angsana New',Sarabun,serif}
  .statement h1{text-align:center;font-size:18pt}
  .statement header{line-height:2;margin:2mm 0 5mm;break-inside:avoid;break-after:avoid}
  .statement-info{display:grid;grid-template-columns:54% 46%;overflow-wrap:anywhere}
  /* Draw each grid line once without relying on collapsed borders in print. */
  .statement table{width:100%;border-collapse:separate;border-spacing:0;table-layout:fixed;text-align:center;font-variant-numeric:tabular-nums}
  .statement th,.statement td{border-right:1px solid #000;border-bottom:1px solid #000;padding:5px 8px;overflow-wrap:anywhere}
  .statement tr>:first-child{border-left:1px solid #000}
  .statement thead th{border-top:1px solid #000}
  .statement thead{display:table-header-group}
  .statement tr,.statement tbody:last-child{break-inside:avoid}
  .statement td:nth-child(2){text-align:left;word-spacing:1em}
  .statement td:last-child{text-align:right}
  .statement .net-total{font-weight:bold}
  /* Grid, not flex: Chrome splits a flex row across pages despite break-inside:avoid. */
  .statement .signatures{display:grid;grid-template-columns:auto auto;justify-content:center;gap:25mm;padding-top:13mm;line-height:2;text-align:center;break-before:avoid;break-inside:avoid}
  @page statement{size:A4 portrait;margin:0}
  @media print{
    /* Keep the margins inside each sheet so the browser has no space for its URL and title. */
    .statement{page:statement;padding:15mm 0;box-decoration-break:clone}
    .page{margin:0 auto;break-inside:avoid}
    .page + .page{break-before:page}
  }
`;

export function printPages(title: string, pages: string, preview = false): boolean {
  const win = window.open('', '_blank', 'width=860,height=1100');
  if (!win) return false;
  win.document.write(`<!DOCTYPE html>
<html lang="th"><head><meta charset="UTF-8"/><title>${escapeText(title)}</title><style>${printStyles}</style></head>
<body>${pages}</body></html>`);
  win.document.close();
  if (preview) {
    const button = win.document.createElement('button');
    button.textContent = 'พิมพ์ / บันทึก PDF';
    button.style.cssText = 'display:block;margin:16px auto;padding:8px 20px;font:inherit;cursor:pointer';
    button.onclick = () => win.print();
    win.document.body.prepend(button);
    return true;
  }
  const sheets = Array.from(win.document.querySelectorAll<HTMLElement>('.page'));
  // Measure after layout and font loading so long invoices fit the printable A4 height.
  const pageHeight = sheets.length ? parseFloat(win.getComputedStyle(sheets[0]).minHeight) : 0;
  win.document.fonts.ready.then(() => {
    if (win.closed) return;
    const heights = sheets.map(sheet => sheet.getBoundingClientRect().height);
    sheets.forEach((sheet, i) => {
      if (heights[i] > pageHeight + 1) sheet.style.zoom = String(pageHeight / heights[i]);
    });
    win.print();
  });
  return true;
}

export function printInvoice(inv: Invoice): void {
  printPages(`ใบแจ้งหนี้ ห้อง ${inv.roomNumber}`, buildInvoicePage(inv));
}

export function printAllInvoices(invoices: Invoice[]): void {
  if (invoices.length) printPages('ใบแจ้งหนี้ทั้งหมด', invoices.map(buildInvoicePage).join(''));
}

export interface ReceiptInvoice {
  id: number;
  invoiceDate: string;
  paymentStatus: string;
  grandTotal: number | string;
  monthlyContract?: { roomId: number; room?: { roomNumber: number; floor?: number | string }; customer?: { fullName: string } };
  payments?: { id: number; amountPaid: number; paymentMethod: string; paymentDate: string }[];
}

export function paymentMethodLabel(method: string): string {
  switch (method) {
    case 'CASH': return 'เงินสด';
    case 'TRANSFER': return 'โอนเงิน';
    case 'CREDIT_CARD': return 'บัตรเครดิต';
    default: return 'ไม่ระบุ';
  }
}

export type ReceiptPayment = NonNullable<ReceiptInvoice['payments']>[number];
export interface ReceiptEntry { invoice: ReceiptInvoice; payment: ReceiptPayment | null }

export function validReceiptPayment(invoice: ReceiptInvoice, payment: ReceiptPayment): boolean {
  if (invoice.paymentStatus !== 'PAID' || !Number.isSafeInteger(payment.id) || payment.id <= 0) return false;
  if (!/^\d+(\.\d{1,2})?$/.test(String(payment.amountPaid))) return false;
  if (Number(payment.amountPaid) === 0 && (!/^0+(\.0+)?$/.test(String(invoice.grandTotal)) ||
      invoice.payments?.length !== 1)) return false;
  return !!payment.paymentDate && Number.isFinite(Date.parse(payment.paymentDate));
}

export function receiptAmount({ invoice, payment }: ReceiptEntry) {
  return payment ? satang(payment.amountPaid) : invoicePaymentState(invoice).balance;
}

export function canPrintAdvance(invoice: ReceiptInvoice) {
  if (!['PENDING', 'OVERDUE'].includes(invoice.paymentStatus) ||
      !/^\d+(\.\d{1,2})?$/.test(String(invoice.grandTotal))) return false;
  const { mismatch, balance } = invoicePaymentState(invoice);
  return !mismatch && Number.isSafeInteger(balance) && (invoice.payments ?? []).every(p =>
    /^\d+(\.\d{1,2})?$/.test(String(p.amountPaid)) && Number(p.amountPaid) > 0);
}

function receiptPages({ invoice, payment }: ReceiptEntry) {
  const amount = receiptAmount({ invoice, payment }) / 100;
  // Rent is paid for the month after the bill, as on the invoice. Bangkok is UTC+7 all year.
  const billed = new Date(Date.parse(invoice.invoiceDate) + 7 * 3600_000);
  const rentMonth = (billed.getUTCMonth() + 1) % 12;
  const period = `${THAI_MONTHS[rentMonth]} ${billed.getUTCFullYear() + (rentMonth === 0 ? 1 : 0) + 543}`;
  const number = payment ? `RC-${payment.id}` : '....................';
  const contract = invoice.monthlyContract;
  const page = (copy: boolean) => `
<div class="page">
  <div class="receipt-label">${copy ? 'สำเนา' : 'ต้นฉบับ'}</div>
  ${copy ? '<div class="watermark">ใบเสร็จฉบับนี้เป็นสำเนา</div>' : ''}
  <div class="title-main">CITYHILL APARTMENT</div>
  <div class="title-sub">ใบเสร็จรับเงิน</div>
  <div class="receipt-info">
    <div>เลขที่ใบเสร็จ <strong>${escapeText(number)}</strong></div>
    <div>วันที่รับเงิน .......... / .......... / ..........</div>
    <div>${payment ? 'ได้รับเงินจาก' : 'ชื่อผู้ชำระเงิน'} <strong>${escapeText(contract?.customer?.fullName ?? '—')}</strong></div>
    <div>ห้อง ${escapeText(String(contract?.roomId ?? '—'))}</div>
  </div>
  <table class="charges">
    <colgroup><col/><col style="width:34%"/></colgroup>
    <thead><tr><th scope="col">รายการ</th><th scope="col">จำนวนเงิน (บาท)</th></tr></thead>
    <tbody><tr>
      <th scope="row">ชำระตามใบแจ้งหนี้ #${escapeText(String(invoice.id))}<br/>ประจำเดือน ${period}</th>
      <td>${fmtNum(amount)}</td>
    </tr></tbody>
    <tfoot><tr><th scope="row">${payment ? 'ยอดรับเงิน' : 'ยอดรวม'} (บาท)</th><td>${fmtNum(amount)}</td></tr></tfoot>
  </table>
  <div class="words-row">(<span class="words-inner">${amountWords(amount)}</span>)</div>
  <div class="sig-section receipt-signature">
    <div class="sig-block">ลงชื่อ <span class="sig-line"></span><br/>ผู้รับเงิน</div>
  </div>
</div>`;
  return page(false) + page(true);
}

export function printReceipts(entries: ReceiptEntry[]): boolean {
  if (!entries.length || entries.some(({ invoice, payment }) =>
    payment === null ? !canPrintAdvance(invoice) :
      !invoice.payments?.includes(payment) || !validReceiptPayment(invoice, payment))) return false;
  const title = entries.length === 1 && entries[0].payment ? `ใบเสร็จรับเงิน RC-${entries[0].payment.id}` : 'ใบเสร็จรับเงิน';
  return printPages(title, entries.map(receiptPages).join(''));
}

export function printReceipt(invoice: ReceiptInvoice, paymentId: number): boolean {
  const payment = invoice.payments?.find(p => p.id === paymentId);
  return !!payment && printReceipts([{ invoice, payment }]);
}

export function printStatement(number: string, date: string, period: string,
  { rows, total }: Pick<ReturnType<typeof teacherStatement>, 'rows' | 'total'>): boolean {
  const issued = new Date(date).toLocaleDateString('th-TH', {
    timeZone: 'Asia/Bangkok', day: 'numeric', month: 'long', year: 'numeric',
  });
  const items = rows.map((row, i) => `<tr><td>${i + 1}</td><td>${escapeText(row.name)}</td>
    <td>${row.room}</td><td>${fmtNum(row.amount / 100)}</td></tr>`);
  const last = items.pop();
  return printPages(`ใบวางบิล ${number}`, `
    <main class="statement">
      <h1>ใบวางบิล</h1>
      <header>
        <div class="statement-info">
          <div><strong>ซิตี้ฮิลล์อพาร์ทเมนท์</strong><br/>
            (นายชัยวัฒน์ เลาหวิริยานนท์)<br/>
            เลขที่ 300 ถ.ประชายินดี ต.หาดใหญ่ อ.หาดใหญ่<br/>
            จ.สงขลา 90110 โทร 063-0827638</div>
          <div><strong>เลขที่ ${escapeText(number)}<br/>วันที่: ${issued}</strong><br/>
            <strong>สำหรับ:</strong>ค่าเช่าห้องพักเดือน ${escapeText(period)}</div>
        </div>
        <div><strong>ชื่อลูกค้า : มหาวิทยาลัยสงขลานครินทร์</strong></div>
        <div><strong>ที่อยู่ :</strong> 15 ถนนกาญจนวนิชย์ ตำบลคอหงส์ อำเภอหาดใหญ่ จังหวัดสงขลา 90110</div>
      </header>
      <table>
        <colgroup><col style="width:16%"/><col/><col style="width:18%"/><col style="width:22%"/></colgroup>
        <thead><tr><th>ลำดับ</th><th>ชื่อ - สกุล</th><th>ห้อง</th><th>จำนวนเงิน</th></tr></thead>
        <tbody>${items.join('')}</tbody>
        <tbody>
          ${last ?? ''}
          <tr class="net-total">
            <td></td><td>${amountWords(total / 100)}</td>
            <th scope="row">รวมสุทธิ</th><td>${fmtNum(total / 100)}</td>
          </tr>
        </tbody>
      </table>
      <div class="signatures">
        <span>ผู้วางบิล........................<br/>.......... / .......... / ..........</span>
        <span>ผู้รับบิล........................<br/>.......... / .......... / ..........</span>
      </div>
    </main>`);
}
