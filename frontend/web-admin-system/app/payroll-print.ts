/**
 * FILE: payroll-print.ts
 * VAI TRÒ: Tạo trang HTML định dạng A4 ngang chuẩn kế toán và mở cửa sổ in trình duyệt (In giấy hoặc Lưu PDF) cho toàn bộ bảng lương tháng hoặc phiếu lương cá nhân.
 * LUỒNG NGHIỆP VỤ: Phân hệ Bảng lương -> được gọi từ nút "In Bảng Lương / Xuất PDF" và nút in từng nhân viên trong `payroll-manager.tsx`.
 */
import type { PayrollLineDto, PayrollSheetDto } from './admin-api';

// Thoát các ký tự HTML đặc biệt để chống chèn mã XSS khi dựng chuỗi HTML in ấn
function escapeHtml(value: string): string {
  // Thay thế lần lượt &, <, >, " bằng HTML entity an toàn trước khi nội suy vào mẫu HTML
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/** Mở cửa sổ in A4 ngang chuẩn kế toán (In ra giấy hoặc Save as PDF) */
export function openPayrollPrintWindow(sheet: PayrollSheetDto, lines: Omit<PayrollLineDto, "sheetId">[], note: string, individual = false) {
  // Bước 1: Mở cửa sổ pop-up mới và tách liên kết `opener` để đảm bảo an toàn trình duyệt
  const win = window.open('', '_blank', 'width=1180,height=820');
  if (!win) {
    window.alert('Trình duyệt đã chặn cửa sổ bật lên. Vui lòng cho phép Pop-up để in bảng lương.');
    return;
  }
  // Ngắt quyền truy cập cửa sổ cha (`opener = null`) để bảo mật
  win.opener = null;

  // Bước 2: Chuẩn bị tiêu đề chứng từ (phân biệt in phiếu cá nhân `individual=true` hay toàn bảng) và cộng tổng 5 cột tiền
  const periodStr = `${String(sheet.month).padStart(2, '0')}/${sheet.year}`;
  const statusStr = sheet.status === 'FINALIZED' ? 'Đã chốt chính thức' : 'Bản nháp (Chưa chốt)';
  const printedDate = new Date().toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
  const title = individual ? 'Phiếu lương cá nhân' : 'Bảng thanh toán tiền lương nhân viên';
  const restaurantName = process.env.NEXT_PUBLIC_RESTAURANT_NAME || 'Nhà hàng BBQ House';

  const totalBase = lines.reduce((s, l) => s + l.baseSalary, 0);
  const totalAllowance = lines.reduce((s, l) => s + l.allowance, 0);
  const totalBonus = lines.reduce((s, l) => s + l.salesBonus, 0);
  const totalDeduction = lines.reduce((s, l) => s + l.deduction, 0);
  const totalNet = lines.reduce((s, l) => s + l.netSalary, 0);

  // Bước 3: Dựng HTML danh sách từng dòng lương và ghi toàn bộ tài liệu vào cửa sổ in
  const rowsHtml = lines
    .map(
      (line, idx) => `
      <tr>
        <td style="text-align:center">${idx + 1}</td>
        <td>${escapeHtml(line.employee.code)}</td>
        <td><strong>${escapeHtml(line.employee.name)}</strong></td>
        <td style="text-align:center">${line.workDays}</td>
        <td style="text-align:right">${line.baseSalary.toLocaleString('vi-VN')}</td>
        <td style="text-align:right">${line.allowance.toLocaleString('vi-VN')}</td>
        <td style="text-align:right">${line.salesBonus.toLocaleString('vi-VN')}</td>
        <td style="text-align:right">${line.deduction.toLocaleString('vi-VN')}</td>
        <td style="text-align:right;font-weight:700">${line.netSalary.toLocaleString('vi-VN')}</td>
        <td style="height:32px"></td>
      </tr>`,
    )
    .join('');

  const html = `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>${title} · ${escapeHtml(sheet.code)}</title>
  <style>
    @page { size: A4 landscape; margin: 12mm 14mm; }
    * { box-sizing: border-box; }
    body {
      font-family: "Times New Roman", Times, serif;
      color: #111;
      margin: 0;
      padding: 16px;
      font-size: 13px;
    }
    .company-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px solid #1f533e;
      padding-bottom: 10px;
      margin-bottom: 16px;
    }
    .company-name { font-size: 15px; font-weight: 700; text-transform: uppercase; }
    .doc-title { text-align: center; margin: 10px 0 16px; }
    .doc-title h1 { margin: 0; font-size: 20px; text-transform: uppercase; letter-spacing: 0.5px; }
    .doc-title p { margin: 5px 0 0; font-size: 13px; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; }
    th, td { border: 1px solid #333; padding: 6px 8px; font-size: 12.5px; }
    th { background: #eef4f0; font-weight: 700; text-align: center; }
    .total-row td { font-weight: 700; background: #f5f8f6; }
    thead { display: table-header-group; }
    tr { break-inside: avoid; }
    .signatures {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      text-align: center;
      margin-top: 26px;
      page-break-inside: avoid;
    }
    .signatures strong { display: block; font-size: 13.5px; }
    .signatures em { font-size: 12px; color: #444; }
    .sig-space { height: 70px; }
    .no-print {
      margin-bottom: 14px;
      display: flex;
      gap: 10px;
      justify-content: flex-end;
      font-family: Arial, sans-serif;
    }
    .no-print button {
      padding: 8px 16px;
      border-radius: 6px;
      border: 1px solid #1f533e;
      background: #1f533e;
      color: #fff;
      font-weight: 600;
      cursor: pointer;
    }
    @media print { .no-print { display: none; } body { padding: 0; } }
  </style>
</head>
<body>
  <div class="no-print">
    <button onclick="window.print()">In / Lưu PDF (A4 ngang)</button>
  </div>
  <div class="company-header">
    <div>
      <div class="company-name">${escapeHtml(restaurantName)}</div>
    </div>
    <div style="text-align:right">
      <div><strong>Mã chứng từ:</strong> ${escapeHtml(sheet.code)}</div>
      <div><strong>Trạng thái:</strong> ${escapeHtml(statusStr)}</div>
      <div><strong>Ngày in:</strong> ${escapeHtml(printedDate)}</div>
    </div>
  </div>

  <div class="doc-title">
    <h1>${title}</h1>
    <p>Kỳ lương: <strong>Tháng ${escapeHtml(periodStr)}</strong> — Đơn vị tính: VNĐ</p>
    ${note ? `<p><em>Ghi chú: ${escapeHtml(note)}</em></p>` : ''}
  </div>

  <table>
    <thead>
      <tr>
        <th style="width:40px">STT</th>
        <th style="width:85px">Mã NV</th>
        <th>Họ và tên nhân viên</th>
        <th style="width:72px">Ngày công</th>
        <th style="width:110px">Lương cơ bản</th>
        <th style="width:95px">Phụ cấp</th>
        <th style="width:115px">Thưởng DS (2%)</th>
        <th style="width:95px">Khấu trừ</th>
        <th style="width:120px">Thực lĩnh</th>
        <th style="width:110px">Ký nhận</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
      <tr class="total-row">
        <td colspan="4" style="text-align:center">TỔNG CỘNG</td>
        <td style="text-align:right">${totalBase.toLocaleString('vi-VN')}</td>
        <td style="text-align:right">${totalAllowance.toLocaleString('vi-VN')}</td>
        <td style="text-align:right">${totalBonus.toLocaleString('vi-VN')}</td>
        <td style="text-align:right">${totalDeduction.toLocaleString('vi-VN')}</td>
        <td style="text-align:right">${totalNet.toLocaleString('vi-VN')}</td>
        <td></td>
      </tr>
    </tbody>
  </table>

  <div class="signatures">
    <div>
      <strong>Người lập bảng</strong>
      <em>(Ký, ghi rõ họ tên)</em>
      <div class="sig-space"></div>
      <div>${escapeHtml(sheet.createdBy.name)}</div>
    </div>
    <div>
      <strong>Kế toán trưởng</strong>
      <em>(Ký, ghi rõ họ tên)</em>
      <div class="sig-space"></div>
    </div>
    <div>
      <strong>Giám đốc duyệt</strong>
      <em>(Ký, đóng dấu)</em>
      <div class="sig-space"></div>
    </div>
  </div>
  <script>
    window.addEventListener('load', function () {
      setTimeout(function () { window.print(); }, 250);
    });
  </script>
</body>
</html>`;

  // Bước 4: Ghi toàn bộ chuỗi HTML (có script tự gọi `window.print()` sau 250ms) vào tài liệu của cửa sổ pop-up
  win.document.open();
  win.document.write(html);
  win.document.close();
}
