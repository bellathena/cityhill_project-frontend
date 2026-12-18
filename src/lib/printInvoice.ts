export const THAI_MONTHS = [
  'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
];

export interface Invoice {
  id: string;
  contractId: number;
  roomNumber: string;
  customerName: string;
  month: number;
  year: number;
  rent: number;
  electricityUnits: number;
  electricityAmount: number;
  waterUnits: number;
  waterAmount: number;
  otherAmount: number;
  otherItems?: { name: string; units: number; amount: number }[];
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

function escapeText(value: string): string {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function buildInvoicePage(inv: Invoice): string {
  const fmtNum = (n: number) => n.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtUnits = (n: number) => Number(n).toLocaleString('th-TH');

  const intPart = Math.floor(inv.total);
  const decPart = Math.round((inv.total - intPart) * 100);
  const totalWords =
    (intPart === 0 ? 'ศูนย์' : toThaiWords(intPart)) + 'บาท' +
    (decPart > 0 ? toThaiWords(decPart) + 'สตางค์' : 'ถ้วน');

  const dateStr = new Date(inv.createdAt).toLocaleDateString('th-TH', {
    day: 'numeric', month: 'long', year: 'numeric',
  });

  const items = [
    { name: 'ค่าเช่าห้องรวมเฟอร์นิเจอร์', units: null, amount: inv.rent },
    { name: 'ค่าไฟฟ้า', units: inv.electricityUnits, amount: inv.electricityAmount },
    { name: 'ค่าน้ำ', units: inv.waterUnits, amount: inv.waterAmount },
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
    <caption>รายการประจำเดือน ${THAI_MONTHS[inv.month]} ${inv.year}</caption>
    <colgroup><col/><col style="width:23%"/><col style="width:30%"/></colgroup>
    <thead>
      <tr><th scope="col">รายการ</th><th scope="col">จำนวนหน่วย</th><th scope="col">จำนวนเงิน (บาท)</th></tr>
    </thead>
    <tbody>
      ${items.map(item => `
      <tr>
        <th scope="row">${escapeText(item.name)}</th>
        <td>${item.units == null ? '—' : fmtUnits(item.units)}</td>
        <td>${fmtNum(item.amount)}</td>
      </tr>`).join('')}
    </tbody>
    <tfoot>
      <tr><th scope="row" colspan="2">ยอดรวมทั้งสิ้น (บาท)</th><td>${fmtNum(inv.total)}</td></tr>
    </tfoot>
  </table>

  <div class="words-row">
    (&nbsp;<span class="words-inner">${totalWords}</span>&nbsp;)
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
  body{font:18px/1.5 Sarabun,'TH Sarabun New',Arial,sans-serif;background:#fff;color:#000}
  .page{width:180mm;min-height:266mm;margin:20px auto;border:1.5px solid #000;padding:8mm;display:flex;flex-direction:column}
  .title-main{text-align:center;font-weight:bold;font-size:22px;letter-spacing:2px}
  .title-sub{text-align:center;font-size:26px;font-weight:bold;margin-bottom:14px}
  .top-right{display:flex;justify-content:flex-end;margin-bottom:8px}
  .top-right-block{line-height:1.9}
  .uline{display:inline-block;border-bottom:1px solid #555;min-width:180px;text-align:center}
  .customer-row{margin-bottom:20px}
  .customer-row .uline{min-width:320px;max-width:90%;overflow-wrap:anywhere}
  .charges{width:100%;border-collapse:collapse;table-layout:fixed;font-variant-numeric:tabular-nums}
  .charges caption{font-weight:bold;margin-bottom:12px}
  .charges tr{break-inside:avoid}
  .charges th,.charges td{border:1px solid #888;padding:10px 12px;text-align:right;overflow-wrap:anywhere}
  .charges thead th{font-size:17px;background:#f2f2f2;border-bottom:1.5px solid #333}
  .charges thead th:first-child,.charges tbody th{text-align:left}
  .charges tbody th{font-weight:normal}
  .charges tfoot th,.charges tfoot td{border-top:2px solid #333;font-weight:bold;font-size:22px;padding-block:10px}
  .words-row{text-align:center;font-size:17px;margin:12px 0 24px;line-height:1.7}
  .words-inner{display:inline-block;border-bottom:1px solid #000;min-width:340px;text-align:center;padding:0 8px}
  .sig-section{display:flex;justify-content:flex-end;font-size:16px;line-height:2;margin:12px 0 24px}
  .sig-block{text-align:center}
  .sig-line{display:inline-block;border-bottom:1px solid #000;min-width:180px}
  .notes{margin-top:auto;font-size:15px;line-height:1.65;border-top:1px solid #888;padding-top:10px;break-inside:avoid}
  .notes ol{padding-left:1.6em}
  @media print{
    .page{margin:0 auto;break-inside:avoid}
    .page + .page{break-before:page}
  }
`;

function printPages(title: string, pages: string): void {
  const win = window.open('', '_blank', 'width=860,height=1100');
  if (!win) return;
  win.document.write(`<!DOCTYPE html>
<html lang="th"><head><meta charset="UTF-8"/><title>${escapeText(title)}</title><style>${printStyles}</style></head>
<body>${pages}</body></html>`);
  win.document.close();
  const sheets = Array.from(win.document.querySelectorAll<HTMLElement>('.page'));
  // Measure after layout and font loading so long invoices fit the printable A4 height.
  const pageHeight = parseFloat(win.getComputedStyle(sheets[0]).minHeight);
  win.document.fonts.ready.then(() => {
    if (win.closed) return;
    const heights = sheets.map(sheet => sheet.getBoundingClientRect().height);
    sheets.forEach((sheet, i) => {
      if (heights[i] > pageHeight + 1) sheet.style.zoom = String(pageHeight / heights[i]);
    });
    win.print();
  });
}

export function printInvoice(inv: Invoice): void {
  printPages(`ใบแจ้งหนี้ ห้อง ${inv.roomNumber}`, buildInvoicePage(inv));
}

export function printAllInvoices(invoices: Invoice[]): void {
  if (invoices.length) printPages('ใบแจ้งหนี้ทั้งหมด', invoices.map(buildInvoicePage).join(''));
}
