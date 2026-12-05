"use client";
import { useEffect, useState } from 'react';
import { useCart } from '@/context/cart-context';
import { requestPublicApi } from '@/lib/api';
import { formatVnd } from '@/lib/format';
type Promotion = { code: string; name: string; category: string };
type Quote = { subtotal: string; total: string; discountAmount: string; voucherCode: string | null };
export function PromotionPicker() {
  const { items } = useCart();
  const [code, setCode] = useState(''); const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [quote, setQuote] = useState<Quote | null>(null); const [error, setError] = useState('');
  const [quoteKey, setQuoteKey] = useState('');
  const body = JSON.stringify({ items: items.map(item => ({ productId: item.productId, quantity: item.quantity })), voucherCode: code });
  useEffect(() => {
    requestPublicApi<Promotion[]>('/api/public/promotions').then(value => { setPromotions(value); setCode(localStorage.getItem('customer-promotion') || ''); }).catch(error => setError(error.message));
  }, []);
  useEffect(() => {
    if (!JSON.parse(body).items.length) return;
    const controller = new AbortController();
    void requestPublicApi<Quote>('/api/public/orders/quote', { method: 'POST', body: JSON.parse(body), signal: controller.signal }).then(value => {
      if (!controller.signal.aborted) { localStorage.setItem('customer-quote', JSON.stringify({ key: body, total: value.total })); setQuote(value); setQuoteKey(body); setError(''); }
    }).catch(error => { if (!controller.signal.aborted) { setQuote(null); setError(error.message); } });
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
