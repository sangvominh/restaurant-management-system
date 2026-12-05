"use client";
/**
 * FILE: promotion-picker.tsx
 * VAI TRÒ: Component chọn mã khuyến mãi / voucher thành viên và gọi API báo giá tạm tính sau giảm cho giỏ hàng.
 * LUỒNG NGHIỆP VỤ: Thuộc luồng giỏ hàng & checkout; đọc danh sách món từ CartContext, gọi /api/public/promotions và /api/public/orders/quote qua requestPublicApi (lib/api.ts).
 */
import { useEffect, useState } from 'react';
import { useCart } from '@/context/cart-context';
import { requestPublicApi } from '@/lib/api';
import { formatVnd } from '@/lib/format';
type Promotion = { code: string; name: string; category: string };
type Quote = { subtotal: string; total: string; discountAmount: string; voucherCode: string | null };
/**
 * Component chọn ưu đãi: tải danh sách khuyến mãi khả dụng, lưu mã khách chọn vào localStorage và tự động tính lại giá sau giảm khi giỏ thay đổi.
 */
export function PromotionPicker() {
  // Gọi useCart (context/cart-context.tsx) lấy danh sách món trong giỏ để gửi lên API tính báo giá
  const { items } = useCart();
  // State lưu mã ưu đãi đang chọn, danh sách ưu đãi từ server, kết quả báo giá (quote), lỗi và khóa đối chiếu (quoteKey)
  const [code, setCode] = useState(''); const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [quote, setQuote] = useState<Quote | null>(null); const [error, setError] = useState('');
  const [quoteKey, setQuoteKey] = useState('');
  // Chuỗi JSON đại diện cho tổ hợp (món + số lượng + mã ưu đãi) dùng làm khóa so khớp báo giá lúc gửi đơn
  const body = JSON.stringify({ items: items.map(item => ({ productId: item.productId, quantity: item.quantity })), voucherCode: code });
  // Bước 1: Gọi requestPublicApi (lib/api.ts) lấy danh sách khuyến mãi công khai và khôi phục mã đã chọn từ localStorage
  useEffect(() => {
    requestPublicApi<Promotion[]>('/api/public/promotions').then(value => { setPromotions(value); setCode(localStorage.getItem('customer-promotion') || ''); }).catch(error => setError(error.message));
  }, []);
  // Bước 2: Mỗi khi giỏ hàng hoặc mã khuyến mãi thay đổi (body đổi), gọi POST /api/public/orders/quote qua requestPublicApi (lib/api.ts)
  useEffect(() => {
    // Nếu giỏ trống thì không cần gọi API báo giá
    if (!JSON.parse(body).items.length) return;
    const controller = new AbortController();
    void requestPublicApi<Quote>('/api/public/orders/quote', { method: 'POST', body: JSON.parse(body), signal: controller.signal }).then(value => {
      // Nếu chưa bị hủy request: lưu cặp { key, total } vào localStorage để submitCustomerOrder (lib/api.ts) đối chiếu chống lệch giá
      if (!controller.signal.aborted) { localStorage.setItem('customer-quote', JSON.stringify({ key: body, total: value.total })); setQuote(value); setQuoteKey(body); setError(''); }
    }).catch(error => { if (!controller.signal.aborted) { setQuote(null); setError(error.message); } });
    // Cleanup: hủy request báo giá cũ nếu khách thay đổi giỏ liên tục
    return () => controller.abort();
  }, [body]);
  return <section className="cart-section grid gap-2"><h3>Khuyến mãi / Voucher</h3>
    <select aria-label="Chọn ưu đãi" value={code} onChange={event => { setCode(event.target.value); localStorage.setItem('customer-promotion', event.target.value); }}>
      <option value="">Không áp dụng</option>
      {code && !promotions.some(p => p.code === code) && <option value={code}>{code} — kiểm tra lại điều kiện</option>}
      {['ORDER', 'PRODUCT', 'VOUCHER'].map(category => <optgroup key={category} label={{ ORDER: 'Theo hóa đơn', PRODUCT: 'Theo món', VOUCHER: 'Voucher thành viên' }[category]}>{promotions.filter(p => p.category === category).map(p => <option key={p.code} value={p.code}>{p.code} — {p.name}</option>)}</optgroup>)}
    </select>
    <small>Chọn một ưu đãi mỗi đơn. Đăng nhập để sử dụng voucher thành viên.</small>
    {error && <p role="alert">{error}</p>}
    {quote && quoteKey === body && <div><p>Giá trước giảm: {formatVnd(quote.subtotal)}</p><p>Mã áp dụng: {quote.voucherCode || 'Không áp dụng'} · Giảm {formatVnd(quote.discountAmount)}</p><strong>Giá sau giảm: {formatVnd(quote.total)}</strong></div>}
  </section>;
}
