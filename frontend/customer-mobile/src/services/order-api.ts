import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiRequest } from './api-client';
import type { OrderDraftPayload } from '@/types/menu';
import { decodeOrderHistory, mergeOrderHistory, type OrderHistoryEntry } from '@/utils/order-history';

export interface CustomerOrder {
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
export const submitOrder = (body: OrderDraftPayload & { customerName?: string; customerPhone?: string }) =>
  apiRequest<CustomerOrder>('/api/public/orders', { method: 'POST', body });
export const fetchOrder = (code: string, signal?: AbortSignal) =>
  apiRequest<CustomerOrder>(`/api/public/orders/${encodeURIComponent(code.trim())}`, { signal });
