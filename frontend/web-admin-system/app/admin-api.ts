export type CoreSection = 'accounts' | 'roles' | 'employees';
export type Section = CoreSection | 'payrolls' | 'customers' | 'reports';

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

export const TOKEN_KEY = 'restaurant_admin_session';
export const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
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
  const result = await response
    .json()
    .catch(() => ({ message: 'Máy chủ trả về phản hồi không hợp lệ' }));
  if (
    response.status === 401 &&
    path !== 'auth/login' &&
    token &&
    sessionStorage.getItem(TOKEN_KEY) === token
  ) {
    sessionStorage.removeItem(TOKEN_KEY);
    window.dispatchEvent(new Event('admin-session-ended'));
  }
  if (!response.ok) {
    throw new Error(
      Array.isArray(result.message)
        ? result.message.join('; ')
        : result.message || 'Thao tác thất bại',
    );
  }
  return result as T;
}
