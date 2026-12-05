'use client';
/**
 * FILE: report-print.tsx
 * VAI TRÒ: Tạo bản in báo cáo quản trị khổ A4 (tự chuyển A4 ngang nếu bảng rộng >= 9 cột) và mở hộp thoại In / Lưu PDF của trình duyệt.
 * LUỒNG NGHIỆP VỤ: Được gọi từ nút "In báo cáo / Lưu PDF" trong `sales-report.tsx`.
 */

/**
 * Tiện ích mở cửa sổ In Báo cáo khổ giấy chuẩn A4 / Lưu PDF (`window.open` + `window.print()`).
 * Thiết kế đồng bộ phong cách với `bill-receipt.tsx` và `document-print.tsx`:
 *   - Tiêu đề Nhà hàng, Tên báo cáo, Kỳ thống kê, Thời điểm xuất biểu
 *   - Khối tóm tắt chỉ số KPI trọng yếu
 *   - Bảng số liệu đầy đủ kèm dòng `Tổng cộng` in đậm ở cuối bảng
 *   - Khối chữ ký xác nhận chuẩn kế toán/quản trị (`Người lập biểu`, `Giám đốc duyệt`)
 */

export interface PrintableReportPayload {
  reportTitle: string;
  periodSubtitle: string;
  filterNote?: string;
  kpis: Array<{ label: string; value: string; sub?: string }>;
  headers: string[];
  numericColIndices: number[];
  rows: string[][];
  summaryRow: string[];
}

/** Escape ký tự HTML đặc biệt để chống lỗi hiển thị hoặc XSS khi render cửa sổ in. */
function escapeHtml(text: string): string {
  return String(text ?? '').replace(/[&<>"']/g, (ch) => {
    const map: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return map[ch] || ch;
  });
}

/**
 * Mở cửa sổ in A4 độc lập và gọi hộp thoại In / Save as PDF của trình duyệt.
 * Trả về chuỗi thông báo lỗi nếu trình duyệt chặn popup (ngược lại trả về chuỗi rỗng `""`).
 */
export function openDirectorReportPrintWindow(payload: PrintableReportPayload): string {
  // Bước 1: Mở cửa sổ popup mới để hiển thị trang xem trước bản in
  const popup = window.open('', '_blank', 'width=1080,height=860');
  if (!popup) {
    return 'Trình duyệt đang chặn cửa sổ bật lên (Popup). Vui lòng cho phép mở cửa sổ để In / Xuất PDF.';
  }
  popup.opener = null;

  // Bước 2: Chuẩn bị thông tin tiêu đề nhà hàng và xác định hướng giấy (A4 ngang nếu bảng >= 9 cột)
  const restaurantName =
    process.env.NEXT_PUBLIC_RESTAURANT_NAME || 'HỆ THỐNG NHÀ HÀNG — BÁO CÁO QUẢN TRỊ';
  const restaurantAddress =
    process.env.NEXT_PUBLIC_RESTAURANT_ADDRESS || 'Phân hệ Quản lý Bán hàng, Kho & Tài chính';
  const restaurantPhone = process.env.NEXT_PUBLIC_RESTAURANT_PHONE || '';

  const printedAt = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
  const numericSet = new Set(payload.numericColIndices);
  const isWideMatrix = payload.headers.length >= 9;

  const kpiCardsHtml = payload.kpis
    .map(
      (kpi) => `
      <div class="kpi-box">
        <div class="kpi-label">${escapeHtml(kpi.label)}</div>
        <div class="kpi-val">${escapeHtml(kpi.value)}</div>
        ${kpi.sub ? `<div class="kpi-sub">${escapeHtml(kpi.sub)}</div>` : ''}
      </div>`,
    )
    .join('');

  const theadHtml = payload.headers
    .map(
      (h, idx) =>
        `<th class="${numericSet.has(idx) ? 'num' : ''}">${escapeHtml(h)}</th>`,
    )
    .join('');

  const tbodyHtml = payload.rows
    .map(
      (row, rIdx) => `
      <tr>
        <td class="stt">${rIdx + 1}</td>
        ${row
          .map(
            (cell, cIdx) =>
              `<td class="${numericSet.has(cIdx) ? 'num' : ''}">${escapeHtml(cell)}</td>`,
          )
          .join('')}
      </tr>`,
    )
    .join('');

  const summaryHtml = `
    <tr class="summary-row">
      <td class="stt">—</td>
      ${payload.summaryRow
        .map(
          (cell, cIdx) =>
            `<td class="${numericSet.has(cIdx) ? 'num' : ''}">${escapeHtml(cell)}</td>`,
        )
        .join('')}
    </tr>`;

  const pageOrientation = isWideMatrix ? 'A4 landscape' : 'A4 portrait';

  const html = `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(payload.reportTitle)} — ${escapeHtml(payload.periodSubtitle)}</title>
  <style>
    @page { size: ${pageOrientation}; margin: 12mm 14mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0;
      font-family: "Times New Roman", Times, Arial, serif;
      font-size: ${isWideMatrix ? '11px' : '12.5px'};
      color: #111827;
      background: #ffffff;
      line-height: 1.45;
    }
    .print-toolbar {
      font-family: "Segoe UI", Arial, sans-serif;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      padding: 12px 18px;
      background: #f1f5f9;
      border-bottom: 1px solid #cbd5e1;
      margin-bottom: 18px;
    }
    .print-toolbar button {
      background: #1d4ed8;
      color: #fff;
      border: 0;
      border-radius: 6px;
      padding: 8px 18px;
      font-weight: 600;
      cursor: pointer;
      font-size: 13px;
    }
    .print-toolbar span {
      font-size: 12px;
      color: #475569;
    }
    .sheet {
      max-width: ${isWideMatrix ? '275mm' : '190mm'};
      margin: 0 auto;
      padding: 4px;
    }
    .doc-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px solid #1e293b;
      padding-bottom: 10px;
      margin-bottom: 16px;
    }
    .brand-name {
      font-size: 15px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.3px;
    }
    .brand-meta {
      font-size: 11.5px;
      color: #374151;
      margin-top: 2px;
    }
    .national-motto {
      text-align: right;
      font-size: 12px;
    }
    .national-motto strong {
      display: block;
      text-transform: uppercase;
    }
    .report-heading {
      text-align: center;
      margin: 14px 0 16px;
    }
    .report-heading h1 {
      margin: 0 0 6px;
      font-size: 20px;
      text-transform: uppercase;
      letter-spacing: 0.4px;
    }
    .report-heading p {
      margin: 3px 0;
      font-size: 13px;
      font-style: italic;
    }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(${Math.min(4, Math.max(1, payload.kpis.length))}, minmax(0, 1fr));
      gap: 10px;
      margin-bottom: 16px;
      font-family: "Segoe UI", Arial, sans-serif;
    }
    .kpi-box {
      border: 1px solid #94a3b8;
      border-radius: 6px;
      padding: 8px 10px;
      background: #f8fafc;
    }
    .kpi-label {
      font-size: 10.5px;
      color: #475569;
      text-transform: uppercase;
    }
    .kpi-val {
      font-size: 15px;
      font-weight: 700;
      margin-top: 3px;
      color: #0f172a;
    }
    .kpi-sub {
      font-size: 10.5px;
      color: #64748b;
      margin-top: 2px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin: 10px 0 18px;
      font-family: "Segoe UI", Arial, sans-serif;
      font-size: ${isWideMatrix ? '10.5px' : '11.5px'};
    }
    th, td {
      border: 1px solid #64748b;
      padding: ${isWideMatrix ? '5px 5px' : '7px 8px'};
      text-align: left;
      vertical-align: middle;
    }
    thead { display: table-header-group; }
    tr { break-inside: avoid; }
    th {
      background: #e2e8f0;
      font-weight: 700;
      color: #0f172a;
    }
    td.stt, th.stt {
      width: 34px;
      text-align: center;
    }
    th.num, td.num {
      text-align: right;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    tr.summary-row td {
      font-weight: 700;
      background: #f1f5f9;
      border-top: 2px solid #1e293b;
    }
    .print-date {
      text-align: right;
      font-style: italic;
      margin-top: 12px;
      margin-bottom: 8px;
      font-size: 12.5px;
    }
    .signatures {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 24px;
      text-align: center;
      margin-top: 10px;
      break-inside: avoid;
    }
    .sig-block {
      min-height: 110px;
    }
    .sig-block strong {
      display: block;
      font-size: 13.5px;
      text-transform: uppercase;
    }
    .sig-block small {
      display: block;
      font-style: italic;
      color: #4b5563;
      margin-top: 3px;
    }
    .doc-footer {
      margin-top: 22px;
      padding-top: 8px;
      border-top: 1px dashed #94a3b8;
      font-size: 10.5px;
      color: #64748b;
      display: flex;
      justify-content: space-between;
      font-family: "Segoe UI", Arial, sans-serif;
    }
    @media print {
      .print-toolbar { display: none !important; }
      .sheet { max-width: none; padding: 0; }
    }
  </style>
</head>
<body>
  <div class="print-toolbar">
    <span>Xem trước bản in khổ chuẩn ${isWideMatrix ? 'A4 Ngang (Landscape)' : 'A4 Dọc (Portrait)'} — Chọn máy in hoặc "Save as PDF / Lưu dưới dạng PDF".</span>
    <button type="button" onclick="window.print()">In báo cáo / Lưu PDF</button>
  </div>

  <main class="sheet">
    <header class="doc-header">
      <div>
        <div class="brand-name">${escapeHtml(restaurantName)}</div>
        <div class="brand-meta">${escapeHtml(restaurantAddress)}</div>
        ${restaurantPhone ? `<div class="brand-meta">Điện thoại: ${escapeHtml(restaurantPhone)}</div>` : ''}
      </div>
      <div class="national-motto">
        <strong>Cộng hòa Xã hội Chủ nghĩa Việt Nam</strong>
        <span>Độc lập – Tự do – Hạnh phúc</span>
      </div>
    </header>

    <section class="report-heading">
      <h1>${escapeHtml(payload.reportTitle)}</h1>
      <p>Kỳ báo cáo: <strong>${escapeHtml(payload.periodSubtitle)}</strong></p>
      ${payload.filterNote ? `<p>${escapeHtml(payload.filterNote)}</p>` : ''}
    </section>

    <section class="kpi-grid">
      ${kpiCardsHtml}
    </section>

    <table>
      <thead>
        <tr>
          <th class="stt">STT</th>
          ${theadHtml}
        </tr>
      </thead>
      <tbody>
        ${tbodyHtml || `<tr><td colspan="${payload.headers.length + 1}" style="text-align:center;padding:18px;">Không có dữ liệu phát sinh trong kỳ báo cáo</td></tr>`}
        ${summaryHtml}
      </tbody>
    </table>

    <p class="print-date">Ngày xuất báo cáo: ${escapeHtml(printedAt)}</p>

    <section class="signatures">
      <div class="sig-block">
        <strong>Người lập biểu</strong>
        <small>(Ký, ghi rõ họ tên)</small>
      </div>
      <div class="sig-block">
        <strong>Giám đốc duyệt</strong>
        <small>(Ký, đóng dấu và ghi rõ họ tên)</small>
      </div>
    </section>

    <footer class="doc-footer">
      <span>Hệ thống Quản trị Nhà hàng — Số liệu đối chiếu tự động từ CSDL</span>
      <span>Thời điểm kết xuất: ${escapeHtml(printedAt)}</span>
    </footer>
  </main>
</body>
</html>`;

  // Bước 3: Ghi tài liệu HTML hoàn chỉnh vào popup và tự động kích hoạt hộp thoại in
  popup.document.open();
  popup.document.write(html);
  popup.document.close();
  popup.focus();
  popup.print();
  return '';
}
