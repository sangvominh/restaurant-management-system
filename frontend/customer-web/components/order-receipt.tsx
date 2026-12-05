"use client";
import { useState } from 'react';
import type { CustomerOrder } from '@/lib/types';
import { receiptHtml } from '@/lib/receipt';
import { formatVnd } from '@/lib/format';
export function OrderReceipt({ order }: { order: CustomerOrder }) {
  const [error, setError] = useState('');
  function print() {
    const frame = document.createElement('iframe');
    frame.style.position = 'fixed'; frame.style.width = '0'; frame.style.height = '0'; frame.style.border = '0';
    frame.title = 'Hóa đơn';
    frame.onload = () => {
      if (!frame.contentWindow) { setError('Không mở được trình in'); frame.remove(); return; }
      frame.contentWindow.focus(); frame.contentWindow.print();
      setTimeout(() => frame.remove(), 60000);
    };
    frame.srcdoc = receiptHtml(order); document.body.appendChild(frame);
  }
  return <section className="surface-card p-4 grid gap-2"><p>Giá trước giảm: {formatVnd(order.subtotal ?? order.total)}</p><p>Mã áp dụng: {order.voucherCode || 'Không áp dụng'} · Giảm {formatVnd(order.discountAmount ?? '0')}</p><strong>Giá sau giảm: {formatVnd(order.total)}</strong><button type="button" onClick={print}>In / Lưu PDF hóa đơn</button><small>Chọn “Lưu dưới dạng PDF” trong hộp thoại in.</small>{error && <p role="alert">{error}</p>}</section>;
}
