/**
 * FILE: sales-api.ts
 * VAI TRÒ: Định nghĩa toàn bộ kiểu dữ liệu TypeScript và hàm gọi API tập trung cho phân hệ Bán hàng Nhà hàng.
 * LUỒNG NGHIỆP VỤ: Giao tiếp trực tiếp với Backend `/api/restaurant/*`; được import và dùng chung bởi hầu hết các component trong `app/`.
 */

// Các kiểu dữ liệu chuẩn phản ánh JSON trả về từ Backend Nhà hàng
export type User = { id: string; username: string; name: string; roleName?: string; permissions: string[] };
export type Product = { available: string; allocations: { lots?: { lotId: string; code: string; expiryDate: string; quantity: string }[]; lineId: string; ready: string; missing: string; pending: string }[]; id: string; code: string; name: string; description?: string | null; imageUrl?: string | null; sellingPrice: string; stock: string; unit: { symbol: string }; category: { name: string } };
export type DiningTable = { x: number; y: number; id: string; name: string; area: string; status: string };
export type SaleLine = { lotMovements?: { id: string; quantity: string; lot: { code: string; expiryDate: string } }[]; changes: { id: string; changedAt: string; previousQuantity: string; quantity: string; reason: string; replacementLineId: string | null; changedBy: { name: string } }[]; replenishments: { id: string; quantity: string; status: string; note: string; productionOrder: { id: string; status: string; dueAt: string | null; assignedTo: { name: string }; assignedBy: { name: string }; runs: { status: string; actualQuantity: string; acceptedQuantity: string | null }[] } | null }[]; note: string; sentAt: string | null; batch: number | null; id: string; productId: string; productName: string; quantity: string; unitPrice: string; product: { unit: { symbol: string } } };
export type ExportDoc = { id: string; status: string; requestedAt: string; reason: string; requestedBy: { name: string }; reviewedBy: { name: string } | null; lines: { id: string; saleLineId: string; requestedQuantity: string; exportedQuantity: string | null }[] };
export type Member = { id: string; phone: string; name: string; city: string; address: string };
export type PromotionCategory = 'ORDER' | 'PRODUCT' | 'VOUCHER';
export type Promotion = {
  id: string;
  code: string;
  name: string;
  category: PromotionCategory;
  discountType: 'PERCENT' | 'FIXED';
  discountValue: string;
  minOrderAmount: string;
  maxDiscountAmount: string | null;
  productId: string | null;
  usageLimit: number | null;
  usedCount: number;
  startAt: string;
  endAt: string;
  status: 'ACTIVE' | 'INACTIVE';
};
export type Sale = {
  closedAt: string | null;
  version: number;
  tableId: string | null;
  table: DiningTable | null;
  id: string;
  code: string;
  status: string;
  createdAt: string;
  total: string;
  subtotalAmount: string;
  discountAmount: string;
  customer: Member | null;
  promotion: Promotion | null;
  voucherCode: string | null;
  createdBy: { id: string; name: string; code?: string };
  lines: SaleLine[];
  exports: ExportDoc[];
  payment: { amount: string; method: string; status: string; paidAt: string } | null;
};
export type CustomerOrderLine = {
  id: string;
  productId: string;
  productName: string;
  unitSymbol: string;
  quantity: string;
  unitPrice: string;
  lineTotal: string;
  note: string;
};
export type CustomerOrder = {
  id: string;
  code: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  tableId: string | null;
  table: { id: string; name: string; area: string; status: string } | null;
  customerName: string;
  customerPhone: string;
  note: string;
  total: string;
  subtotal: string;
  discountAmount: string;
  voucherCode: string | null;
  createdAt: string;
  lines: CustomerOrderLine[];
};
// Khóa lưu trữ JWT token phiên đăng nhập trong sessionStorage của trình duyệt
export const TOKEN = 'restaurant_session';
// Kiểm tra nhanh quyền hạn của nhân viên hiện tại (hỗ trợ wildcard '*' cho tài khoản quản trị)
export const can = (u: User, ...rights: string[]) => u.permissions.includes('*') || rights.some(p => u.permissions.includes(p));
// Định dạng số thập phân/số lượng theo chuẩn Việt Nam (tối đa 3 chữ số thập phân)
export const fmt = (v: string | number) => Number(v).toLocaleString('vi-VN', { maximumFractionDigits: 3 });
// Định dạng số tiền sang chuẩn VND của Việt Nam
export const money = (v: string | number) => Number(v).toLocaleString('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 2 });
// Bảng ánh xạ mã trạng thái đơn hàng và phiếu xuất kho sang nhãn tiếng Việt hiển thị trên UI
export const statuses: Record<string, string> = { DRAFT: 'Nháp', CONFIRMED: 'Đang phục vụ', COMPLETED: 'Đã thanh toán', CANCELLED: 'Đã hủy', PENDING: 'Chờ kho duyệt', APPROVED: 'Đã xuất', REJECTED: 'Từ chối' };
/**
 * Tính tổng số lượng đã xuất kho (hoặc đang chờ duyệt xuất nếu reserve = true) của một dòng món trong đơn hàng.
 */
export function dispatched(sale: Sale, lineId: string, reserve = false) { return sale.exports.reduce((n, e) => n + e.lines.filter(l => l.saleLineId === lineId).reduce((s, l) => s + (e.status === 'APPROVED' ? Number(l.exportedQuantity || 0) : reserve && e.status === 'PENDING' ? Number(l.requestedQuantity) : 0), 0), 0); }
// Bộ đệm gom (dedupe) các request GET giống hệt nhau đang chạy song song để tránh gọi trùng API
const inflightGet = new Map<string, Promise<unknown>>();
/**
 * Hàm gọi HTTP API dùng chung tới Backend `/api/restaurant/{path}`.
 * Tự động gắn Bearer token, khử trùng lặp request GET song song và phát sự kiện khi phiên hết hạn (401).
 */
export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  // Bước 1: Lấy token hiện tại và kiểm tra xem có request GET trùng đang chạy không
  const token = sessionStorage.getItem(TOKEN);
  const isGet = method.toUpperCase() === 'GET' && body === undefined;
  const dedupeKey = isGet ? `${token || ''}:${path}` : '';
  if (isGet && inflightGet.has(dedupeKey)) {
    return inflightGet.get(dedupeKey) as Promise<T>;
  }
  // Bước 2: Gửi request fetch kèm header Authorization và JSON body (nếu có)
  const request = (async () => {
    const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000'}/api/restaurant/${path}`, { method, cache: 'no-store', headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const result = await response.json().catch(() => ({ message: 'Phản hồi không hợp lệ' }));
    // Bước 3: Nếu gặp lỗi 401 (hết phiên), xóa token và phát sự kiện buộc đăng nhập lại
    if (response.status === 401 && path !== 'auth/login' && token && sessionStorage.getItem(TOKEN) === token) { sessionStorage.removeItem(TOKEN); window.dispatchEvent(new Event('restaurant-session-ended')); }
    if (!response.ok) throw new Error(Array.isArray(result.message) ? result.message.join('; ') : result.message || 'Thao tác thất bại');
    return result as T;
  })();
  // Bước 4: Lưu promise vào inflightGet đối với GET và tự dọn dẹp khi hoàn tất
  if (isGet) {
    inflightGet.set(dedupeKey, request);
    request.finally(() => { if (inflightGet.get(dedupeKey) === request) inflightGet.delete(dedupeKey); }).catch(() => {});
  }
  return request;
}

export const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000').replace(/\/+$/, '');

export function resolveAssetUrl(url: string | null | undefined): string | null {
  const trimmed = url?.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/')) return `${API_BASE_URL}${trimmed}`;
  return trimmed;
}

/**
 * Tải tệp ảnh món ăn lên Backend (`POST /api/restaurant/products/:id/image`) bằng multipart/form-data.
 */
export async function uploadProductImage(
  productId: string,
  file: File,
): Promise<{ id: string; code: string; name: string; description: string | null; imageUrl: string | null }> {
  const token = sessionStorage.getItem(TOKEN);
  const formData = new FormData();
  formData.append('file', file);
  const response = await fetch(`${API_BASE_URL}/api/restaurant/products/${encodeURIComponent(productId)}/image`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    body: formData,
  });
  const result = await response.json().catch(() => ({ message: 'Phản hồi không hợp lệ' }));
  if (response.status === 401 && token && sessionStorage.getItem(TOKEN) === token) {
    sessionStorage.removeItem(TOKEN);
    window.dispatchEvent(new Event('restaurant-session-ended'));
  }
  if (!response.ok) {
    throw new Error(Array.isArray(result.message) ? result.message.join('; ') : result.message || 'Không tải lên được ảnh');
  }
  return result as { id: string; code: string; name: string; description: string | null; imageUrl: string | null };
}
