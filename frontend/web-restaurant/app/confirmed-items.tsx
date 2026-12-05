'use client';
/**
 * FILE: confirmed-items.tsx
 * VAI TRÒ: Hiển thị danh sách các món đã xác nhận giữ tồn của đơn hàng, chi tiết lô xuất ưu tiên FEFO và nút giảm/bỏ món.
 * LUỒNG NGHIỆP VỤ: Nằm trong cột phiếu đơn của `sale-editor.tsx`; nhúng `LineChange` để gọi API giảm/bỏ món đã xác nhận.
 */
import LineChange from './line-change';
import { can, dispatched, fmt, money, type Sale, type Product, type User } from './sales-api';
/**
 * Component liệt kê các dòng món đã xác nhận (sentAt != null) cùng thông tin phân bổ lô FEFO và cảnh báo thiếu tồn.
 */
export default function ConfirmedItems({ sale, products, user, busy, change }: {
  sale: Sale; products: Product[]; user: User; busy: boolean;
  change: (body: { lineId: string; quantity: string; reason: string }) => Promise<boolean>;
}) {
  // Chỉ hiển thị các dòng đã gửi xác nhận và còn số lượng > 0
  const confirmed = sale.lines.filter(l => l.sentAt && Number(l.quantity) > 0);
  if (!confirmed.length) return null;
  return <section className="confirmed-order"><div className="order-section-label"><h3>Đã xác nhận</h3><span>{confirmed.length} dòng món</span></div><p className="order-section-help">Đã giữ lượng cho bàn này. Muốn gọi thêm, chọn món từ thực đơn.</p>
    {confirmed.map(l => {
      const allocation = products.find(p => p.id === l.productId)?.allocations.find(a => a.lineId === l.id);
      const legacy = dispatched(sale, l.id) > 0 || sale.exports.some(e => e.status === 'PENDING');
      return <article className="confirmed-item" key={l.id}><div className="confirmed-item-heading"><div><strong>{l.productName}</strong><small>{fmt(l.quantity)} {l.product.unit.symbol} × {money(l.unitPrice)}</small></div><strong>{money(Number(l.quantity) * Number(l.unitPrice))}</strong></div>{l.note && <p className="confirmed-note">{l.note}</p>}{allocation?.lots && allocation.lots.length > 0 && <details className="subtle-help"><summary>Lô ưu tiên lấy hàng (FEFO)</summary>{allocation.lots.map(a => <small key={a.lotId}>{a.code} · HSD {a.expiryDate.slice(0, 10)} · {fmt(a.quantity)} {l.product.unit.symbol}</small>)}</details>}{legacy && <p className="error">Đơn thuộc luồng xuất bán cũ.</p>}{Number(allocation?.missing || 0) > 0 && <p className="error">Tồn cửa hàng đã thay đổi. Đối chiếu món trước khi thu tiền.</p>}{sale.status === 'CONFIRMED' && !legacy && can(user, 'sale:create') && <LineChange line={l} maximum={Number(l.quantity)} busy={busy} apply={change} />}</article>;
    })}
  </section>;
}
