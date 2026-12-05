import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useCart } from '@/context/cart-context';
import { apiRequest } from '@/services/api-client';
import { formatVnd } from '@/utils/format';
import { useTheme } from '@/hooks/use-theme';
type Promotion = { code: string; name: string; category: string };
type Quote = { subtotal: string; total: string; discountAmount: string; voucherCode: string | null };
export function PromotionPicker() {
  const theme = useTheme(); const { items } = useCart();
  const [code, setCode] = useState(''); const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [quote, setQuote] = useState<Quote | null>(null); const [error, setError] = useState('');
  const [quoteKey, setQuoteKey] = useState('');
  const body = JSON.stringify({ items: items.map(item => ({ productId: item.productId, quantity: item.quantity })), voucherCode: code });
  useEffect(() => {
    void Promise.all([apiRequest<Promotion[]>('/api/public/promotions'), AsyncStorage.getItem('customer-promotion')]).then(([value, saved]) => { setPromotions(value); setCode(saved || ''); }).catch(error => setError(error.message));
  }, []);
  useEffect(() => {
    if (!JSON.parse(body).items.length) return;
    const controller = new AbortController();
    void apiRequest<Quote>('/api/public/orders/quote', { method: 'POST', body: JSON.parse(body), signal: controller.signal }).then(value => {
      if (!controller.signal.aborted) {
        void AsyncStorage.setItem('customer-quote', JSON.stringify({ key: body, total: value.total })).catch(() => setError('Chưa lưu được giá xác nhận. Vui lòng thử lại.'));
        setQuote(value); setQuoteKey(body); setError('');
      }
    }).catch(error => { if (!controller.signal.aborted) { setQuote(null); setError(error.message); } });
    return () => controller.abort();
  }, [body]);
  async function choose(value: string) { try { await AsyncStorage.setItem('customer-promotion', value); setCode(value); } catch { setError('Chưa lưu được ưu đãi. Vui lòng thử lại.'); } }
  return <View style={{ padding: 18, gap: 10, backgroundColor: theme.surface }}><Text style={{ fontWeight: '700', color: theme.text }}>Khuyến mãi / Voucher</Text>
    <Pressable onPress={() => choose('')}><Text style={{ color: theme.primary }}>Không áp dụng</Text></Pressable>
    {['ORDER', 'PRODUCT', 'VOUCHER'].map(category => <View key={category}><Text style={{ fontWeight: '700' }}>{({ ORDER: 'Theo hóa đơn', PRODUCT: 'Theo món', VOUCHER: 'Voucher thành viên' })[category]}</Text>{promotions.filter(p => p.category === category).map(p => <Pressable key={p.code} onPress={() => choose(p.code)}><Text style={{ paddingVertical: 8, color: theme.primary }}>{code === p.code ? '✓ ' : ''}{p.code} — {p.name}</Text></Pressable>)}</View>)}
    <Text>Chọn một ưu đãi mỗi đơn. Đăng nhập để dùng voucher thành viên.</Text>
    {!!error && <Text accessibilityLiveRegion="polite" style={{ color: theme.dangerText }}>{error}</Text>}
    {quote && quoteKey === body && <View><Text>Giá trước giảm: {formatVnd(quote.subtotal)}</Text><Text>Mã áp dụng: {quote.voucherCode || 'Không áp dụng'} · Giảm {formatVnd(quote.discountAmount)}</Text><Text style={{ fontWeight: '700' }}>Giá sau giảm: {formatVnd(quote.total)}</Text></View>}
  </View>;
}
