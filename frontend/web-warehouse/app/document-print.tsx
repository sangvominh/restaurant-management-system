'use client';
/**
 * FILE: document-print.tsx
 * VAI TRÒ: Cung cấp component hiển thị mã vạch CODE128 (`Barcode`) và công cụ dựng cửa sổ in chứng từ chuẩn A4 / PDF (`DocumentTools`).
 * LUỒNG NGHIỆP VỤ: Dùng chung cho in phiếu nhập (`receipt-detail.tsx`), phiếu xuất (`finished-app.tsx`), lệnh chế biến (`production-print.tsx`) và in tem (`label-print.tsx`).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import JsBarcode from 'jsbarcode';
export type PrintSection = { title: string; columns: string[]; rows: string[][]; note?: string };
export type PrintDocument = { tableTitle?: string; sections?: PrintSection[]; title: string; reference: string; status: string; draft?: boolean; compactLayout?: boolean; fields: [string, string][]; columns: string[]; rows: string[][]; totals?: [string, string][]; note?: string | null; signatures: string[] };
const options = { format: 'CODE128', width: 2, height: 55, displayValue: false, margin: 12, background: '#ffffff', lineColor: '#000000' };
/** Component vẽ mã vạch chuẩn CODE128 bằng thư viện JsBarcode dưới dạng SVG. */
export function Barcode({ value, compact = false }: { value: string; compact?: boolean }) {
  // ref trỏ tới thẻ <svg> thực tế trên DOM để thư viện JsBarcode vẽ các vạch mã vào bên trong
  const ref = useRef<SVGSVGElement>(null);
  // useMemo chạy thử JsBarcode lên object rỗng để kiểm tra trước chuỗi value có hợp lệ chuẩn CODE128 hay không
  const error = useMemo(() => { try { JsBarcode({}, value, options); return false; } catch { return true; } }, [value]);
  // useEffect vẽ mã vạch thật lên thẻ <svg> mỗi khi mã chứng từ value thay đổi và không bị lỗi
  useEffect(() => { if (!error && ref.current) JsBarcode(ref.current, value, options); }, [value, error]);
  return <div className={`document-barcode${compact ? ' compact' : ''}`} title={value}>{error ? <small>Không thể tạo mã vạch cho mã này.</small> : <svg ref={ref} role="img" aria-label={`Mã vạch ${value}`} />}{!compact && <code>{value}</code>}</div>;
}
/** Escape ký tự đặc biệt HTML để chống XSS khi ghi trực tiếp nội dung chứng từ vào cửa sổ in popup. */
const esc = (v: string) => v.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const compactPrintRules = '.compact-print header{gap:10px;padding-bottom:10px;margin-bottom:12px}.compact-print h1{font-size:20px}.compact-print h2{font-size:14px;margin:12px 0 6px}.compact-print .fields{gap:5px 16px;margin-bottom:10px}.compact-print .fields div{line-height:1.35}.compact-print table{font-size:10px;margin:8px 0}.compact-print th,.compact-print td{padding:4px;line-height:1.25}.compact-print .note{margin:8px 0;line-height:1.35}.compact-print .signatures{margin-top:14px;gap:12px}.compact-print .signatures div{min-height:58px}.compact-print .footer{margin-top:10px;padding-top:6px}';
/** Khối công cụ xem mã vạch chứng từ và mở cửa sổ in/lưu PDF khổ A4 (có bảng dòng hàng, nhiều mục phụ và khung chữ ký). */
export function DocumentTools({ document: doc, disabled = false }: { document: PrintDocument; disabled?: boolean }) {
  // error: lưu lỗi nếu trình duyệt chặn popup hoặc mã vạch sai; preview: giữ tham chiếu cửa sổ in đã mở để tái sử dụng
  const [error, setError] = useState('');
  const preview = useRef<Window | null>(null);
  /** Tạo SVG mã vạch, mở cửa sổ popup HTML định dạng A4 (hỗ trợ bản nháp và layout gọn) sẵn sàng in hoặc lưu PDF. */
  function print() {
    setError('');
    try {
      // Bước 1: Tạo thẻ SVG ngoài DOM và gọi thư viện JsBarcode vẽ mã vạch cho mã chứng từ doc.reference
      const svg = window.document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      JsBarcode(svg, doc.reference, options);
      // Bước 2: Tái sử dụng cửa sổ in cũ nếu chưa đóng, ngược lại mở cửa sổ mới; báo lỗi nếu bị trình duyệt chặn popup
      const popup = preview.current && !preview.current.closed ? preview.current : window.open('', '_blank', 'width=1000,height=850');
      if (!popup) { setError('Trình duyệt đang chặn cửa sổ in. Hãy cho phép mở cửa sổ bật lên rồi thử lại.'); return; }
      preview.current = popup;
      // Ngắt liên kết opener để tăng bảo mật cửa sổ popup
      popup.opener = null;
      popup.document.open();
      // Bước 3: Định nghĩa các hàm dựng HTML nội bộ (gọi esc cùng file để chống XSS cho từng ô dữ liệu và từng bảng phụ)
      const cells = (values: string[], tag: string) => values.map(v => `<${tag}>${esc(v)}</${tag}>`).join('');
      const table = (columns: string[], rows: string[][]) => '<table><thead><tr><th>STT</th>' + cells(columns, 'th') + '</tr></thead><tbody>' + (rows.length ? rows.map((row, i) => '<tr><td>' + (i + 1) + '</td>' + cells(row, 'td') + '</tr>').join('') : '<tr><td colspan="' + (columns.length + 1) + '">Chưa phát sinh</td></tr>') + '</tbody></table>';
      const sections = (doc.sections || []).map(section => '<section class="print-section"><h2>' + esc(section.title) + '</h2>' + (section.note ? '<p class="note">' + esc(section.note) + '</p>' : '') + table(section.columns, section.rows) + '</section>').join('');
      // Bước 4: Ghi toàn bộ tài liệu HTML + CSS @page A4 (áp dụng compactPrintRules nếu doc.compactLayout=true) vào cửa sổ in
      popup.document.write(`<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>${esc(doc.title)} — ${esc(doc.reference)}</title><style>
        @page{size:A4;margin:15mm}*{box-sizing:border-box}body{font:12px Arial,sans-serif;color:#111;margin:0}header{display:grid;grid-template-columns:minmax(0,1fr) 70mm;align-items:start;gap:15px;border-bottom:2px solid #222;padding-bottom:16px;margin-bottom:20px}h2{font-size:16px;margin:24px 0 10px;break-after:avoid}.print-section{margin-top:20px}.print-section table{font-size:10px;table-layout:fixed}.print-section th,.print-section td{padding:7px 5px}.print-section th:first-child,.print-section td:first-child{width:30px}h1{font-size:23px;margin:5px 0 10px;text-transform:uppercase}.reference{overflow-wrap:anywhere;font-size:11px}header>div{min-width:0;overflow-wrap:anywhere}.barcode{width:70mm;max-width:100%;text-align:right}.barcode svg{width:100%;height:20mm}.barcode code{display:block;font-size:10px;overflow-wrap:anywhere}.draft{border:1px dashed #555;padding:10px;text-align:center;font-weight:bold;margin:16px 0}.fields{display:grid;grid-template-columns:1fr 1fr;gap:10px 24px;margin-bottom:20px}.fields div{line-height:1.6;overflow-wrap:anywhere}table{border-collapse:collapse;width:100%;margin:15px 0}th,td{border:1px solid #aaa;padding:9px 8px;text-align:left;line-height:1.5;white-space:pre-line;overflow-wrap:anywhere}thead{display:table-header-group}tr{break-inside:avoid}th{background:#f1f1f1}.totals{margin-left:auto;width:60%;break-inside:avoid}.totals p{display:flex;justify-content:space-between;gap:20px;font-weight:bold}.note{white-space:pre-wrap;line-height:1.7}.signatures{display:flex;justify-content:space-around;gap:20px;text-align:center;margin-top:35px;break-inside:avoid}.signatures div{flex:1;min-height:105px}.signatures small{display:block;margin-top:8px;font-style:italic}.footer{margin-top:20px;border-top:1px solid #bbb;padding-top:10px;font-size:10px;color:#666}.print-control{margin-bottom:20px;padding:10px;background:#f1f4f1}.print-control button{padding:8px 20px;cursor:pointer}@media print{.print-control{display:none}}${doc.compactLayout ? compactPrintRules : ''}
      </style></head><body class="${doc.compactLayout ? 'compact-print' : ''}"><div class="print-control"><button onclick="window.print()">In / Lưu PDF</button></div><header><div><h1>${esc(doc.title)}</h1><div class="reference">${esc(doc.reference)}</div><p>Trạng thái: <strong>${esc(doc.status)}</strong></p></div><div class="barcode">${svg.outerHTML}<code>${esc(doc.reference)}</code></div></header>${doc.draft ? '<div class="draft">BẢN NHÁP — CHƯA XÁC NHẬN NGHIỆP VỤ</div>' : ''}<div class="fields">${doc.fields.map(([label, value]) => `<div><strong>${esc(label)}:</strong> ${esc(value)}</div>`).join('')}</div>${doc.tableTitle ? '<h2>' + esc(doc.tableTitle) + '</h2>' : ''}${table(doc.columns, doc.rows)}${sections}<div class="totals">${(doc.totals || []).map(([label, value]) => `<p><span>${esc(label)}</span><span>${esc(value)}</span></p>`).join('')}</div>${doc.note ? `<p class="note"><strong>Ghi chú:</strong> ${esc(doc.note)}</p>` : ''}<div class="signatures">${doc.signatures.map(s => `<div><strong>${esc(s)}</strong><small>(Ký, ghi rõ họ tên)</small></div>`).join('')}</div><p class="footer">In từ hệ thống · ${esc(new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }))}</p></body></html>`);
      popup.focus();
      popup.document.close();
    } catch { setError('Không thể tạo bản in. Vui lòng kiểm tra mã chứng từ.'); }
  }
  return <div className="document-tools"><Barcode value={doc.reference} /><button disabled={disabled} onClick={print}>Xem bản in / PDF</button>{error && <p className="error" role="alert">{error}</p>}</div>;
}
