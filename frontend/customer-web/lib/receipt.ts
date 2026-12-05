import type { CustomerOrder } from './types';
const escape = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
const money = (value: string) => Number(value || 0).toLocaleString('vi-VN') + ' ₫';
export function receiptHtml(order: CustomerOrder) {
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><style>body{font-family:Arial,sans-serif;padding:28px;color:#222}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #ddd;padding:10px;text-align:left}</style></head><body><h1>bbqHouse — Phiếu đơn hàng</h1><p>${escape(order.code)} · ${escape(order.trackingLabel)}</p><p>${escape(new Date(order.createdAt).toLocaleString('vi-VN'))}</p><table><thead><tr><th>Món</th><th>Số lượng</th><th>Thành tiền</th></tr></thead><tbody>${order.lines.map(line => `<tr><td>${escape(line.productName)}</td><td>${escape(line.quantity)} ${escape(line.unitSymbol)}</td><td>${money(line.lineTotal)}</td></tr>`).join('')}</tbody></table><p>Giá trước giảm: ${money(order.subtotal ?? order.total)}</p><p>Mã ưu đãi: ${escape(order.voucherCode || 'Không áp dụng')} · Giảm ${money(order.discountAmount ?? '0')}</p><h2>Giá sau giảm: ${money(order.total)}</h2><p>Phiếu thông tin đơn hàng, không phải hóa đơn thuế.</p></body></html>`;
}

