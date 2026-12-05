/**
 * FILE: promotion-picker.tsx
 * VAI TRÒ: Component chọn mã khuyến mãi / voucher thành viên và tính báo giá tạm tính sau giảm trên mobile.
 * LUỒNG NGHIỆP VỤ: Thuộc luồng giỏ hàng & checkout (nhúng trong app/cart.tsx, app/checkout.tsx); đọc CartContext, gọi /api/public/promotions và /api/public/orders/quote qua apiRequest, lưu vào AsyncStorage.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useCart } from '@/context/cart-context';
import { apiRequest } from '@/services/api-client';
import { formatVnd } from '@/utils/format';
import { useTheme } from '@/hooks/use-theme';
type Promotion = { code: string; name: string; category: string };
type Quote = { subtotal: string; total: string; discountAmount: string; voucherCode: string | null };
/**
 * Component chọn ưu đãi trên mobile: tải danh sách khuyến mãi, lưu mã đã chọn vào AsyncStorage và tự gọi API báo giá lại khi giỏ thay đổi.
 */
export function PromotionPicker() {
  // Lấy bảng màu (useTheme) và danh sách món trong giỏ từ useCart (context/cart-context.tsx)
  const theme = useTheme(); const { items } = useCart();
  // State lưu mã ưu đãi đang chọn, danh sách ưu đãi công khai, kết quả báo giá (quote), lỗi và khóa so khớp báo giá
  const [code, setCode] = useState(''); const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [quote, setQuote] = useState<Quote | null>(null); const [error, setError] = useState('');
  const [quoteKey, setQuoteKey] = useState('');
  // Chuỗi JSON đại diện tổ hợp (danh sách món + mã ưu đãi) để đối chiếu báo giá khi bấm gửi đơn ở submitOrder (services/order-api.ts)
  const body = JSON.stringify({ items: items.map(item => ({ productId: item.productId, quantity: item.quantity })), voucherCode: code });
  // Bước 1: Gọi song song apiRequest (services/api-client.ts) lấy danh sách ưu đãi và AsyncStorage khôi phục mã đã chọn trước đó
  useEffect(() => {
    void Promise.all([apiRequest<Promotion[]>('/api/public/promotions'), AsyncStorage.getItem('customer-promotion')]).then(([value, saved]) => { setPromotions(value); setCode(saved || ''); }).catch(error => setError(error.message));
  }, []);
  // Bước 2: Gọi POST /api/public/orders/quote qua apiRequest (services/api-client.ts) mỗi khi giỏ hoặc mã ưu đãi thay đổi
  useEffect(() => {
    // Giỏ trống thì không gọi báo giá
    if (!JSON.parse(body).items.length) return;
    const controller = new AbortController();
    void apiRequest<Quote>('/api/public/orders/quote', { method: 'POST', body: JSON.parse(body), signal: controller.signal }).then(value => {
      if (!controller.signal.aborted) {
        // Lưu cặp { key, total } vào AsyncStorage để submitOrder (services/order-api.ts) xác thực không bị lệch giá lúc gửi đơn
        void AsyncStorage.setItem('customer-quote', JSON.stringify({ key: body, total: value.total })).catch(() => setError('Chưa lưu được giá xác nhận. Vui lòng thử lại.'));
        setQuote(value); setQuoteKey(body); setError('');
      }
    }).catch(error => { if (!controller.signal.aborted) { setQuote(null); setError(error.message); } });
    return () => controller.abort();
  }, [body]);
  // Lưu mã ưu đãi người dùng vừa chọn vào AsyncStorage (khóa 'customer-promotion') và cập nhật state code
  async function choose(value: string) { try { await AsyncStorage.setItem('customer-promotion', value); setCode(value); } catch { setError('Chưa lưu được ưu đãi. Vui lòng thử lại.'); } }
  return <View style={{ padding: 18, gap: 10, backgroundColor: theme.surface }}><Text style={{ fontWeight: '700', color: theme.text }}>Khuyến mãi / Voucher</Text>
    <Pressable onPress={() => choose('')}><Text style={{ color: theme.primary }}>Không áp dụng</Text></Pressable>
    {['ORDER', 'PRODUCT', 'VOUCHER'].map(category => <View key={category}><Text style={{ fontWeight: '700' }}>{({ ORDER: 'Theo hóa đơn', PRODUCT: 'Theo món', VOUCHER: 'Voucher thành viên' })[category]}</Text>{promotions.filter(p => p.category === category).map(p => <Pressable key={p.code} onPress={() => choose(p.code)}><Text style={{ paddingVertical: 8, color: theme.primary }}>{code === p.code ? '✓ ' : ''}{p.code} — {p.name}</Text></Pressable>)}</View>)}
    <Text>Chọn một ưu đãi mỗi đơn. Đăng nhập để dùng voucher thành viên.</Text>
    {!!error && <Text accessibilityLiveRegion="polite" style={{ color: theme.dangerText }}>{error}</Text>}
    {quote && quoteKey === body && <View><Text>Giá trước giảm: {formatVnd(quote.subtotal)}</Text><Text>Mã áp dụng: {quote.voucherCode || 'Không áp dụng'} · Giảm {formatVnd(quote.discountAmount)}</Text><Text style={{ fontWeight: '700' }}>Giá sau giảm: {formatVnd(quote.total)}</Text></View>}
  </View>;
}
