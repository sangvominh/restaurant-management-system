"use client";
/**
 * FILE: order-receipt.tsx
 * VAI TRÒ: Component hiển thị tóm tắt tiền hóa đơn và hỗ trợ in / lưu PDF hóa đơn đơn hàng của khách.
 * LUỒNG NGHIỆP VỤ: Thuộc luồng theo dõi đơn hàng (/orders/[code]); gọi receiptHtml (lib/receipt.ts) để tạo HTML hóa đơn và in qua iframe ẩn.
 */
import { useState } from 'react';
import type { CustomerOrder } from '@/lib/types';
import { receiptHtml } from '@/lib/receipt';
import { formatVnd } from '@/lib/format';
/**
 * Component biên nhận đơn hàng: hiển thị tổng tiền trước/sau giảm giá và nút in hoặc xuất PDF hóa đơn.
 */
export function OrderReceipt({ order }: { order: CustomerOrder }) {
  // State lưu thông báo lỗi nếu trình duyệt không mở được hộp thoại in
  const [error, setError] = useState('');
  // Tạo iframe ẩn chứa HTML hóa đơn (từ receiptHtml trong lib/receipt.ts) và kích hoạt hộp thoại in của trình duyệt
  function print() {
    // Bước 1: Tạo thẻ iframe kích thước 0×0 ẩn hoàn toàn trên màn hình
    const frame = document.createElement('iframe');
    frame.style.position = 'fixed'; frame.style.width = '0'; frame.style.height = '0'; frame.style.border = '0';
    frame.title = 'Hóa đơn';
    // Bước 2: Khi iframe nạp xong HTML hóa đơn thì focus và mở hộp thoại in (tự gỡ iframe sau 60 giây)
    frame.onload = () => {
      if (!frame.contentWindow) { setError('Không mở được trình in'); frame.remove(); return; }
      frame.contentWindow.focus(); frame.contentWindow.print();
      setTimeout(() => frame.remove(), 60000);
    };
    // Bước 3: Gọi receiptHtml (lib/receipt.ts) dựng mã HTML hóa đơn gán vào iframe và gắn vào DOM
    frame.srcdoc = receiptHtml(order); document.body.appendChild(frame);
  }
  return <section className="surface-card p-4 grid gap-2"><p>Giá trước giảm: {formatVnd(order.subtotal ?? order.total)}</p><p>Mã áp dụng: {order.voucherCode || 'Không áp dụng'} · Giảm {formatVnd(order.discountAmount ?? '0')}</p><strong>Giá sau giảm: {formatVnd(order.total)}</strong><button type="button" onClick={print}>In / Lưu PDF hóa đơn</button><small>Chọn “Lưu dưới dạng PDF” trong hộp thoại in.</small>{error && <p role="alert">{error}</p>}</section>;
}
