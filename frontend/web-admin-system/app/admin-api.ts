/**
 * FILE: admin-api.ts
 * VAI TRÒ: Định nghĩa kiểu dữ liệu (DTO) dùng chung cho ứng dụng Quản trị hệ thống và hàm gọi API chuẩn tới backend.
 * LUỒNG NGHIỆP VỤ: Giao tiếp REST API `/api/admin/*` giữa toàn bộ component trong `web-admin-system` với backend NestJS.
 */

// Kiểu định danh các phân hệ cốt lõi và toàn bộ tab điều hướng của trang quản trị
export type CoreSection = 'accounts' | 'roles' | 'employees';
export type Section = CoreSection | 'payrolls' | 'customers' | 'reports';

// Bản ghi dùng chung cho tài khoản, vai trò và nhân viên
export interface Entry {
  id: string;
  username?: string;
  name?: string;
  code?: string;
  roleId?: string;
  status?: string;
  description?: string | null;
  email?: string | null;
  phone?: string | null;
  accountId?: string | null;
  role?: { id: string; name: string };
  employee?: { id: string; code: string; name: string } | null;
  permissions?: { permission: { code: string; name: string } }[];
  _count?: { accounts: number };
}

export interface PayrollLineDto {
  id: string;
  sheetId: string;
  employeeId: string;
  workDays: number;
  baseSalary: number;
  allowance: number;
  salesBonus: number;
  deduction: number;
  netSalary: number;
  note: string;
  employee: {
    id: string;
    code: string;
    name: string;
    phone: string | null;
    email: string | null;
  };
}

export interface PayrollSheetDto {
  id: string;
  code: string;
  month: number;
  year: number;
  status: 'DRAFT' | 'FINALIZED' | string;
  note: string;
  createdAt: string;
  finalizedAt: string | null;
  createdById: string;
  createdBy: {
    id: string;
    code: string;
    name: string;
  };
  lines: PayrollLineDto[];
  totalNetSalary: number;
}

export interface CustomerAdminDto {
  id: string;
  phone: string;
  name: string;
  city: string;
  address: string;
  status: 'ACTIVE' | 'LOCKED' | string;
  createdAt: string;
  _count: {
    sales: number;
    orders: number;
  };
  totalSpent: number;
}

export interface CustomerImportRow {
  phone: string;
  name: string;
  city: string;
  address: string;
  status?: string;
  password?: string;
}

export interface Permission {
  code: string;
  name: string;
  group: string;
}

export interface AdminUser {
  id: string;
  username: string;
  name: string;
  roleName?: string;
  permissions: string[];
}

// Khóa lưu JWT phiên đăng nhập quản trị trong sessionStorage và URL backend
export const TOKEN_KEY = 'restaurant_admin_session';
export const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

/**
 * Hàm gửi yêu cầu HTTP tới backend `/api/admin/{path}`.
 * Nhận đường dẫn, phương thức HTTP và payload (nếu có); tự gắn Bearer token,
 * xử lý hết phiên 401 và trả về dữ liệu JSON đã parse theo kiểu T.
 */
export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  // Bước 1: Lấy token phiên hiện tại trong sessionStorage và gọi fetch tới backend
  const token = sessionStorage.getItem(TOKEN_KEY);
  const response = await fetch(`${API_URL}/api/admin/${path}`, {
    method,
    cache: 'no-store',
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  // Bước 2: Parse JSON phản hồi (fallback thông báo lỗi nếu server không trả JSON hợp lệ)
  const result = await response
    .json()
    .catch(() => ({ message: 'Máy chủ trả về phản hồi không hợp lệ' }));
  // Bước 3: Nếu gặp lỗi 401 (hết phiên/bị thu hồi token), xóa token và phát sự kiện buộc đăng xuất
  if (
    response.status === 401 &&
    path !== 'auth/login' &&
    token &&
    sessionStorage.getItem(TOKEN_KEY) === token
  ) {
    sessionStorage.removeItem(TOKEN_KEY);
    window.dispatchEvent(new Event('admin-session-ended'));
  }
  // Bước 4: Ném lỗi với thông điệp tiếng Việt nếu HTTP status không thành công
  if (!response.ok) {
    throw new Error(
      Array.isArray(result.message)
        ? result.message.join('; ')
        : result.message || 'Thao tác thất bại',
    );
  }
  return result as T;
}
