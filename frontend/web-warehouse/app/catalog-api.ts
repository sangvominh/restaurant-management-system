/**
 * FILE: catalog-api.ts
 * VAI TRÒ: Định nghĩa kiểu dữ liệu dùng chung, hàm gọi API backend phân hệ Kho và hàm kiểm tra quyền người dùng.
 * LUỒNG NGHIỆP VỤ: Là tầng giao tiếp HTTP cốt lõi được gọi từ toàn bộ các màn hình kho, sản xuất, tồn kho và báo cáo.
 */
export type Kind = 'units' | 'categories' | 'materials' | 'suppliers' | 'products';
export interface CatalogItem {
  canDelete?: boolean; canEdit?: boolean;
  supplyType?: string;
  id: string; name: string; code?: string; symbol?: string; objectType?: string;
  unitId?: string; categoryId?: string; unit?: { name: string; symbol: string }; category?: { name: string };
  minStock?: string; sellingPrice?: string; status?: string; phone?: string | null; address?: string | null;
  currentBom?: { id: string; version: number; outputQuantity: string; effectiveAt: string; lines: { id: string; quantity: string; material: { name: string; status: string; unit: { symbol: string } } }[] } | null;
}
export interface User { id: string; username: string; name: string; roleName?: string; permissions: string[] }
export const TOKEN_KEY = 'warehouse_session';
const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';
/** Gửi request HTTP tới API phân hệ Kho (/api/warehouse/*), tự đính kèm Bearer token và xử lý hết phiên 401. */
export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  // Bước 1: Đọc token phiên hiện tại từ sessionStorage và gửi request không cache
  const token = sessionStorage.getItem(TOKEN_KEY);
  const response = await fetch(`${API_URL}/api/warehouse/${path}`, {
    method, cache: 'no-store',
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  // Bước 2: Parse JSON trả về; nếu gặp lỗi 401 thì xóa token và phát sự kiện kết thúc phiên
  const result = await response.json().catch(() => ({ message: 'Phản hồi từ backend không hợp lệ' }));
  // Phản hồi trễ của phiên cũ không được xóa phiên vừa đăng nhập lại.
  if (response.status === 401 && path !== 'auth/login' && token && sessionStorage.getItem(TOKEN_KEY) === token) {
    sessionStorage.removeItem(TOKEN_KEY); window.dispatchEvent(new Event('warehouse-session-ended'));
  }
  // Bước 3: Ném lỗi thân thiện nếu HTTP status không thành công, ngược lại trả dữ liệu đã ép kiểu
  if (!response.ok) throw new Error(Array.isArray(result.message) ? result.message.join('; ') : result.message || 'Thao tác thất bại');
  return result as T;
}
/** Kiểm tra người dùng có toàn quyền (*) hoặc sở hữu ít nhất một mã quyền trong danh sách yêu cầu hay không. */
export function can(user: User, ...rights: string[]) { return user.permissions.includes('*') || rights.some(code => user.permissions.includes(code)); }
/** Bản đồ ánh xạ từng loại danh mục (units/categories/materials/suppliers/products) sang các quyền được phép xem. */
export const readRights: Record<Kind, string[]> = {
  units: ['catalog:manage', 'inventory:view', 'product:manage', 'production:perform'],
  categories: ['catalog:manage', 'inventory:view', 'product:manage', 'production:perform'],
  materials: ['catalog:manage', 'inventory:view', 'production:perform'],
  suppliers: ['catalog:manage', 'receipt:create'],
  products: ['catalog:manage', 'inventory:view', 'product:manage', 'production:perform', 'sale:view'],
};
