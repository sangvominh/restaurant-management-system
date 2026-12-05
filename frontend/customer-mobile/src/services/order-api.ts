import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiRequest, ApiError } from './api-client';
import type { OrderDraftPayload } from '@/types/menu';
import { decodeOrderHistory, mergeOrderHistory, type OrderHistoryEntry } from '@/utils/order-history';

export interface CustomerOrder {
  subtotal: string; discountAmount: string; voucherCode: string | null;
  id: string; code: string; trackingStatus: string; trackingLabel: string;
  createdAt: string; total: string; note: string; rejectReason: string | null;
  table: { name: string; area: string } | null;
  lines: { id: string; productName: string; quantity: string; unitSymbol: string; lineTotal: string; note: string }[];
}
export const LAST_ORDER_KEY = 'rms_customer_mobile_last_order_v1';
const HISTORY_KEY = 'rms_customer_mobile_order_history_v1';
export async function readOrderHistory() {
  const [raw, legacyCode] = await Promise.all([AsyncStorage.getItem(HISTORY_KEY), AsyncStorage.getItem(LAST_ORDER_KEY)]);
  return decodeOrderHistory(raw, legacyCode);
}
let historyWrite = Promise.resolve();
export function rememberOrder(order: CustomerOrder): Promise<OrderHistoryEntry[]> {
  // Serialize the entire read/modify/write operation so concurrent updates cannot lose orders.
  const next = historyWrite.then(async () => {
    const entries = mergeOrderHistory(await readOrderHistory(), {
      code: order.code, createdAt: order.createdAt, total: order.total, trackingLabel: order.trackingLabel,
    });
    await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(entries));
    return entries;
  });
  historyWrite = next.then(() => {}, () => {});
  return next;
}
export const submitOrder = async (body: OrderDraftPayload & { customerName?: string; customerPhone?: string }) => {
  const voucherCode = await AsyncStorage.getItem('customer-promotion');
  const key = JSON.stringify({ items: body.items.map(item => ({ productId: item.productId, quantity: item.quantity })), voucherCode: voucherCode || '' });
  let quote;
  try { quote = JSON.parse(await AsyncStorage.getItem('customer-quote') || 'null'); } catch { /* Invalid saved quote requires refresh. */ }
  if (!quote || quote.key !== key) throw new ApiError('Vui lòng chờ cập nhật giá hoặc chọn lại ưu đãi trước khi gửi đơn.', 409);
  const order = await apiRequest<CustomerOrder>('/api/public/orders', { method: 'POST', body: { ...body, voucherCode: voucherCode || undefined, expectedTotal: quote.total } });
  await AsyncStorage.removeItem('customer-promotion').catch(() => {});
  return order;
};
export const fetchOrder = (code: string, signal?: AbortSignal) =>
  apiRequest<CustomerOrder>(`/api/public/orders/${encodeURIComponent(code.trim())}`, { signal });
