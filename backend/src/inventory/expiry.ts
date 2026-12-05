/**
 * FILE: expiry.ts
 * VAI TRÒ: Cung cấp hàm tiện ích tính ngày hiện tại theo múi giờ Việt Nam (Asia/Ho_Chi_Minh) và số ngày còn hạn sử dụng của lô hàng.
 * LUỒNG NGHIỆP VỤ: Được dùng rộng rãi trong các service kho, chế biến và bán hàng để cảnh báo sắp hết hạn / chặn xuất lô hết hạn.
 */
// Trả về chuỗi ngày YYYY-MM-DD hiện tại theo múi giờ Việt Nam (+07:00)
export function vietnamDay(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const part = (type: string) => parts.find(p => p.type === type)!.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}
// Tính số ngày còn lại đến hạn sử dụng (âm = đã hết hạn, 0 = hết hạn hôm nay, null = không có HSD)
export function daysRemaining(expiry: string | null, today = vietnamDay()) {
  return expiry ? Math.round((Date.parse(expiry.slice(0, 10) + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 86400000) : null;
}
