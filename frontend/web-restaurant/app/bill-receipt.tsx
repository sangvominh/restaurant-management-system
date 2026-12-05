'use client';
/**
 * FILE: bill-receipt.tsx
 * VAI TRÒ: Hiển thị bản xem trước hóa đơn/phiếu tạm tính khổ giấy nhiệt 80mm và cung cấp hàm in trực tiếp (`printSaleReceipt`).
 * LUỒNG NGHIỆP VỤ: Dùng trong `sale-editor.tsx` (tab xem hóa đơn) và `sales-orders.tsx` / `sale-side-peek.tsx` (in nhanh hóa đơn).
 */

import { useRef, useState } from 'react';
import { fmt, money, type Sale } from './sales-api';
import { dateVN } from './sales-dates';

const htmlEntities: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

// Thoát ký tự HTML đặc biệt trước khi ghép vào template HTML của cửa sổ in
function escHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => htmlEntities[character]);
}

/** Mở cửa sổ in / lưu PDF hóa đơn khổ 80mm trực tiếp từ dữ liệu Sale */
export function printSaleReceipt(sale: Sale): string | null {
  // Bước 1: Xác định tiêu đề hóa đơn dựa trên trạng thái đơn (CANCELLED -> Đơn đã hủy; có payment -> Hóa đơn thanh toán; ngược lại -> Phiếu tạm tính)
  const cancelled = sale.status === 'CANCELLED';
  const title = cancelled ? 'ĐƠN ĐÃ HỦY' : sale.payment ? 'HÓA ĐƠN THANH TOÁN' : 'PHIẾU TẠM TÍNH';
  // Đọc tên, địa chỉ, số điện thoại nhà hàng từ biến môi trường Next.js
  const name = process.env.NEXT_PUBLIC_RESTAURANT_NAME || 'NHÀ HÀNG';
  const address = process.env.NEXT_PUBLIC_RESTAURANT_ADDRESS;
  const phone = process.env.NEXT_PUBLIC_RESTAURANT_PHONE;
  // Mở cửa sổ popup riêng kích thước tương ứng giấy nhiệt 80mm; nếu bị trình duyệt chặn thì trả về chuỗi thông báo lỗi
  const popup = window.open('', '_blank', 'width=440,height=760');
  if (!popup) {
    return 'Trình duyệt đang chặn cửa sổ in. Cho phép cửa sổ bật lên rồi bấm in lại.';
  }
  popup.opener = null;
  // Bước 2: Lọc bỏ các dòng món đã hủy hoàn toàn (quantity <= 0) rồi dựng HTML bảng món bằng money()/fmt() từ sales-api.ts và escHtml() chống XSS
  const activeLines = sale.lines.filter((line) => Number(line.quantity) > 0);
  const rowsHtml = activeLines
    .map(
      (line) => `<tr>
        <td>${escHtml(line.productName)}<small>${escHtml(money(line.unitPrice))} / ${escHtml(line.product?.unit?.symbol || '')}</small></td>
        <td>${escHtml(fmt(line.quantity))}</td>
        <td>${escHtml(money(Number(line.quantity) * Number(line.unitPrice)))}</td>
      </tr>`,
    )
    .join('');

  // Dựng toàn bộ phần thân hóa đơn (header, thông tin đơn dùng dateVN() từ sales-dates.ts, tổng tiền, danh sách món và khối thanh toán)
  const receiptHtml = `<article class="receipt-paper">
    <header class="receipt-brand">
      <strong>${escHtml(name)}</strong>
      ${address ? `<p>${escHtml(address)}</p>` : ''}
      ${phone ? `<p>ĐT: ${escHtml(phone)}</p>` : ''}
      <h3>${escHtml(title)}</h3>
    </header>
    <dl class="receipt-meta">
      <div><dt>Số đơn</dt><dd>${escHtml(sale.code)}</dd></div>
      <div><dt>Bàn</dt><dd>${escHtml(sale.table?.name || 'Mang đi')}</dd></div>
      <div><dt>Mở lúc</dt><dd>${escHtml(dateVN(sale.createdAt))}</dd></div>
      <div><dt>Nhân viên</dt><dd>${escHtml(sale.createdBy.name)}</dd></div>
      ${sale.customer ? `<div><dt>Khách thành viên</dt><dd>${escHtml(sale.customer.name)} · ${escHtml(sale.customer.phone)}</dd></div>` : ''}
      <div><dt>Tiền hàng</dt><dd>${escHtml(money(sale.subtotalAmount))}</dd></div>
      ${sale.voucherCode || Number(sale.discountAmount) > 0 ? `<div><dt>${escHtml(sale.voucherCode || 'Giảm giá')}</dt><dd>Giảm ${escHtml(money(sale.discountAmount))}</dd></div>` : ''}
    </dl>
    <div class="receipt-total"><span>TỔNG THANH TOÁN</span><strong>${escHtml(money(sale.total))}</strong></div>
    <table class="receipt-items">
      <thead><tr><th>Món</th><th>SL</th><th>Thành tiền</th></tr></thead>
      <tbody>${rowsHtml}</tbody>
    </table>
    ${
      sale.payment
        ? `<div class="receipt-payment">
            <p><span>Thanh toán</span><strong>${sale.payment.method === 'CASH' ? 'Tiền mặt' : 'Chuyển khoản'}</strong></p>
            <p><span>Đã thu</span><strong>${escHtml(money(sale.payment.amount))}</strong></p>
            <p class="receipt-paid-at">${escHtml(dateVN(sale.payment.paidAt))}</p>
          </div>`
        : `<p class="receipt-unpaid">${cancelled ? 'Đơn đã hủy, không thu tiền.' : 'Tạm tính · chưa thanh toán.'}</p>`
    }
    <footer class="receipt-footer">
      <p>${sale.payment ? 'Cảm ơn quý khách. Hẹn gặp lại!' : 'Vui lòng kiểm tra món và số tiền.'}</p>
      <small>Phiếu bán hàng nội bộ</small>
    </footer>
  </article>`;

  // Bước 3: Ghi tài liệu HTML + CSS khổ 80mm vào cửa sổ in và gọi lệnh in của trình duyệt
  popup.document.write(`<!doctype html>
    <html lang="vi">
      <head>
        <meta charset="utf-8">
        <title>${escHtml(title + ' ' + sale.code)}</title>
        <style>${receiptPrintCss}</style>
      </head>
      <body>
        <div class="print-controls">
          <button onclick="window.print()">In / Lưu PDF</button>
          <p>Chọn khổ giấy 80 mm, tỷ lệ 100%, tắt đầu/chân trang trình duyệt.</p>
        </div>
        ${receiptHtml}
      </body>
    </html>`);
  popup.document.close();
  popup.focus();
  popup.print();
  return null;
}

/**
 * Component xem trước hóa đơn nhiệt 80mm trên giao diện kèm nút mở cửa sổ In / Lưu PDF.
 */
export default function BillReceipt({ sale, disabled = false }: { sale: Sale; disabled?: boolean }) {
  // State báo lỗi nếu trình duyệt chặn popup; ref receipt trỏ tới thẻ <article> xem trước để lấy outerHTML khi in
  const [error, setError] = useState('');
  const receipt = useRef<HTMLElement>(null);
  const cancelled = sale.status === 'CANCELLED';
  const title = cancelled ? 'ĐƠN ĐÃ HỦY' : sale.payment ? 'HÓA ĐƠN THANH TOÁN' : 'PHIẾU TẠM TÍNH';
  const name = process.env.NEXT_PUBLIC_RESTAURANT_NAME || 'NHÀ HÀNG';
  const address = process.env.NEXT_PUBLIC_RESTAURANT_ADDRESS;
  const phone = process.env.NEXT_PUBLIC_RESTAURANT_PHONE;

  // Sao chép nội dung thẻ <article> xem trước sang cửa sổ popup kèm CSS 80mm để in
  function print() {
    // Bước 1: Xóa lỗi cũ và mở cửa sổ popup in hóa đơn
    setError('');
    const popup = window.open('', '_blank', 'width=440,height=760');
    if (!popup) {
      setError('Trình duyệt đang chặn cửa sổ in. Cho phép cửa sổ bật lên rồi bấm in lại.');
      return;
    }
    popup.opener = null;
    // Bước 2: Escape tiêu đề cửa sổ, chèn HTML của thẻ receipt kèm CSS in khổ 80mm rồi gọi popup.print()
    const windowTitle = (title + ' ' + sale.code).replace(/[&<>"']/g, character => htmlEntities[character]);
    popup.document.write(`<!doctype html>
      <html lang="vi">
        <head>
          <meta charset="utf-8">
          <title>${windowTitle}</title>
          <style>${receiptPrintCss}</style>
        </head>
        <body>
          <div class="print-controls">
            <button onclick="window.print()">In / Lưu PDF</button>
            <p>Chọn khổ giấy 80 mm, tỷ lệ 100%, tắt đầu/chân trang trình duyệt.</p>
          </div>
          ${receipt.current?.outerHTML || ''}
        </body>
      </html>`);
    popup.document.close();
    popup.focus();
    popup.print();
  }

  return (
    <div className="bill-preview">
      <div className="bill-print-toolbar">
        <span>{sale.payment ? 'Đã thanh toán' : cancelled ? 'Đã hủy' : 'Chưa thanh toán'}</span>
        <button disabled={disabled} onClick={print}>In / Lưu PDF</button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <article ref={receipt} className="receipt-paper">
        <header className="receipt-brand">
          <strong>{name}</strong>
          {address && <p>{address}</p>}
          {phone && <p>ĐT: {phone}</p>}
          <h3>{title}</h3>
        </header>
        <dl className="receipt-meta">
          <div><dt>Số đơn</dt><dd>{sale.code}</dd></div>
          <div><dt>Bàn</dt><dd>{sale.table?.name || 'Mang đi'}</dd></div>
          <div><dt>Mở lúc</dt><dd>{dateVN(sale.createdAt)}</dd></div>
          <div><dt>Nhân viên</dt><dd>{sale.createdBy.name}</dd></div>
          {sale.customer && <div><dt>Khách thành viên</dt><dd>{sale.customer.name} · {sale.customer.phone}</dd></div>}
          <div><dt>Tiền hàng</dt><dd>{money(sale.subtotalAmount)}</dd></div>
          {sale.voucherCode && <div><dt>{sale.voucherCode}</dt><dd>Giảm {money(sale.discountAmount)}</dd></div>}
        </dl>
        <div className="receipt-total"><span>TỔNG THANH TOÁN</span><strong>{money(sale.total)}</strong></div>
        <table className="receipt-items">
          <thead><tr><th>Món</th><th>SL</th><th>Thành tiền</th></tr></thead>
          <tbody>
            {sale.lines.filter(line => Number(line.quantity) > 0).map(line => (
              <tr key={line.id}>
                <td>{line.productName}<small>{money(line.unitPrice)} / {line.product.unit.symbol}</small></td>
                <td>{fmt(line.quantity)}</td>
                <td>{money(Number(line.quantity) * Number(line.unitPrice))}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {sale.payment ? (
          <div className="receipt-payment">
            <p><span>Thanh toán</span><strong>{sale.payment.method === 'CASH' ? 'Tiền mặt' : 'Chuyển khoản'}</strong></p>
            <p><span>Đã thu</span><strong>{money(sale.payment.amount)}</strong></p>
            <p className="receipt-paid-at">{dateVN(sale.payment.paidAt)}</p>
          </div>
        ) : (
          <p className="receipt-unpaid">{cancelled ? 'Đơn đã hủy, không thu tiền.' : 'Tạm tính · chưa thanh toán.'}</p>
        )}
        <footer className="receipt-footer">
          <p>{sale.payment ? 'Cảm ơn quý khách. Hẹn gặp lại!' : 'Vui lòng kiểm tra món và số tiền.'}</p>
          <small>Phiếu bán hàng nội bộ</small>
        </footer>
      </article>
    </div>
  );
}

const receiptPrintCss = `
@page{size:auto;margin:4mm}*{box-sizing:border-box}body{margin:0;color:#000;background:white;font:12px Arial,sans-serif}.receipt-paper{width:72mm;margin:0;padding:0;line-height:1.5;overflow-wrap:anywhere}.receipt-brand{text-align:center;display:block;border:0;margin:0 0 12px;padding:0}.receipt-brand>strong{font-size:16px}.receipt-brand p{margin:3px 0;font-size:11px}.receipt-brand h3{font-size:14px;margin:12px 0}.receipt-meta{font-size:11px;margin:0 0 10px}.receipt-meta>div{display:flex;gap:8px;justify-content:space-between;margin:4px 0}.receipt-meta dt{flex-shrink:0}.receipt-meta dd{margin:0;text-align:right}.receipt-items{border-collapse:collapse;width:100%;table-layout:fixed;font-size:12px}.receipt-items th,.receipt-items td{border:0;padding:7px 0;vertical-align:top;text-align:left}.receipt-items thead{display:table-header-group;border-block:1px dashed #333}.receipt-items tbody tr{break-inside:avoid}.receipt-items th:first-child{width:49%}.receipt-items th:nth-child(2){width:12%}.receipt-items th:last-child{width:39%}.receipt-items th:nth-child(2),.receipt-items td:nth-child(2){text-align:center}.receipt-items th:last-child,.receipt-items td:last-child{text-align:right}.receipt-items td small{display:block;font-size:10px;margin-top:2px}.receipt-total{border-block:1px dashed #333;padding:12px 0;display:flex;justify-content:space-between;gap:8px;font-size:13px}.receipt-total strong{font-size:15px;white-space:nowrap}.receipt-payment{font-size:11px}.receipt-payment p{display:flex;justify-content:space-between;gap:8px;margin:7px 0}.receipt-payment .receipt-paid-at{display:block;text-align:center}.receipt-unpaid,.receipt-footer{text-align:center;font-size:11px;margin-top:12px}.receipt-footer p{margin:4px 0}.receipt-footer small{font-size:10px}.print-controls{width:72mm;background:#f2f4f6;padding:12px;margin-bottom:20px}.print-controls button{padding:8px 12px}.print-controls p{font-size:11px}@media print{.print-controls{display:none}}
`;
