/**
 * FILE: order-api.ts
 * VAI TRÒ: Tầng dịch vụ gửi đơn hàng, theo dõi trạng thái đơn theo mã và quản lý lịch sử đơn hàng lưu cục bộ trên AsyncStorage.
 * LUỒNG NGHIỆP VỤ: Thuộc luồng đặt món & theo dõi đơn; dùng apiRequest (services/api-client.ts) và utils/order-history.ts; được gọi từ app/checkout.tsx và app/orders.tsx.
 */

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
/**
 * Đọc toàn bộ lịch sử đơn hàng đã lưu trên máy (có hỗ trợ nâng cấp từ khóa lưu mã đơn cũ LAST_ORDER_KEY).
 */
export async function readOrderHistory() {
  // Đọc song song mảng lịch sử mới (HISTORY_KEY) và mã đơn phiên bản cũ (LAST_ORDER_KEY) rồi giải mã bằng decodeOrderHistory (utils/order-history.ts)
  const [raw, legacyCode] = await Promise.all([AsyncStorage.getItem(HISTORY_KEY), AsyncStorage.getItem(LAST_ORDER_KEY)]);
  return decodeOrderHistory(raw, legacyCode);
}
// Chuỗi Promise giữ thứ tự ghi tuần tự xuống AsyncStorage
let historyWrite = Promise.resolve();
/**
 * Lưu hoặc cập nhật một đơn hàng vào lịch sử cục bộ theo hàng đợi tuần tự (tránh ghi đè mất đơn khi nhiều request chạy song song).
 */
export function rememberOrder(order: CustomerOrder): Promise<OrderHistoryEntry[]> {
  // Nối thao tác đọc -> trộn (mergeOrderHistory từ utils/order-history.ts) -> ghi vào cuối hàng đợi historyWrite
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
/**
 * POST /api/public/orders — Đối chiếu báo giá đã xác nhận trong AsyncStorage rồi gửi đơn đặt món lên backend, xong xóa mã khuyến mãi tạm.
 */
export const submitOrder = async (body: OrderDraftPayload & { customerName?: string; customerPhone?: string }) => {
  // Bước 1: Đọc mã ưu đãi và báo giá (customer-quote) đã được PromotionPicker lưu trong AsyncStorage để đối chiếu chống lệch giá
  const voucherCode = await AsyncStorage.getItem('customer-promotion');
  const key = JSON.stringify({ items: body.items.map(item => ({ productId: item.productId, quantity: item.quantity })), voucherCode: voucherCode || '' });
  let quote;
  try { quote = JSON.parse(await AsyncStorage.getItem('customer-quote') || 'null'); } catch { /* Invalid saved quote requires refresh. */ }
  // Nếu báo giá chưa khớp với giỏ hàng hiện tại -> ném ApiError 409 (services/api-client.ts) yêu cầu chờ cập nhật giá
  if (!quote || quote.key !== key) throw new ApiError('Vui lòng chờ cập nhật giá hoặc chọn lại ưu đãi trước khi gửi đơn.', 409);
  // Bước 2: Gọi apiRequest (services/api-client.ts) gửi POST /api/public/orders kèm voucherCode và expectedTotal
  const order = await apiRequest<CustomerOrder>('/api/public/orders', { method: 'POST', body: { ...body, voucherCode: voucherCode || undefined, expectedTotal: quote.total } });
  // Bước 3: Xóa mã khuyến mãi tạm sau khi đơn đã được nhà hàng tiếp nhận thành công
  await AsyncStorage.removeItem('customer-promotion').catch(() => {});
  return order;
};
/**
 * GET /api/public/orders/:code — Tải thông tin chi tiết và trạng thái phục vụ mới nhất của đơn hàng theo mã.
 */
export const fetchOrder = (code: string, signal?: AbortSignal) =>
  apiRequest<CustomerOrder>(`/api/public/orders/${encodeURIComponent(code.trim())}`, { signal });
