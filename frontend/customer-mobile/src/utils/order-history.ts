/**
 * FILE: order-history.ts
 * VAI TRÒ: Tiện ích giải mã, lọc trùng và trộn danh sách lịch sử đơn hàng đã đặt trên thiết bị di động theo thứ tự mới nhất trước.
 * LUỒNG NGHIỆP VỤ: Thuộc luồng lịch sử & theo dõi đơn hàng; được gọi bởi services/order-api.ts và app/orders.tsx.
 */

export interface OrderHistoryEntry {
  code: string;
  createdAt?: string;
  total?: string;
  trackingLabel?: string;
}

/**
 * Giải mã danh sách lịch sử đơn hàng từ JSON lưu trong AsyncStorage, lọc trùng mã và khôi phục mã đơn cũ (legacyCode) nếu có.
 */
export function decodeOrderHistory(raw: string | null, legacyCode: string | null): OrderHistoryEntry[] {
  let entries: OrderHistoryEntry[] = [];
  try {
    const value: unknown = JSON.parse(raw ?? '[]');
    if (Array.isArray(value)) entries = value.filter((entry): entry is OrderHistoryEntry =>
      !!entry && typeof entry === 'object' && typeof entry.code === 'string' && !!entry.code.trim()
      && ['createdAt', 'total', 'trackingLabel'].every(key => entry[key] === undefined || typeof entry[key] === 'string'));
  } catch { /* Recover the previous version's latest order if possible. */ }
  const unique = entries.filter((entry, index) => entries.findIndex(other => other.code === entry.code) === index);
  if (legacyCode?.trim() && !unique.some(entry => entry.code === legacyCode)) unique.push({ code: legacyCode });
  return unique;
}

/**
 * Thêm mới hoặc cập nhật thông tin một đơn hàng vào danh sách lịch sử rồi sắp xếp giảm dần theo thời gian tạo (createdAt).
 */
export function mergeOrderHistory(entries: OrderHistoryEntry[], order: OrderHistoryEntry): OrderHistoryEntry[] {
  return [order, ...entries.filter(entry => entry.code !== order.code)].sort((a, b) =>
    (Date.parse(b.createdAt ?? '') || 0) - (Date.parse(a.createdAt ?? '') || 0));
}
