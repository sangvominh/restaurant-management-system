import { apiRequest } from './api-client';
import type { DiningTableInfo, OrderDraftPayload } from '@/types/menu';

export interface Customer { id: string; name: string; phone: string }
export interface Session { token: string; customer: Customer }
export interface CustomerOrder {
  id: string; code: string; trackingStatus: string; trackingLabel: string;
  createdAt: string; total: string; note: string; rejectReason: string | null;
  table: DiningTableInfo | null;
  lines: { id: string; productName: string; quantity: string; unitSymbol: string; lineTotal: string; note: string }[];
}
export const authenticateCustomer = (mode: 'login' | 'register', body: { phone: string; password: string; name?: string }) =>
  apiRequest<Session>(`/api/customer/auth/${mode}`, { method: 'POST', body });
export const getCustomer = (token: string) => apiRequest<Customer>('/api/customer/auth/me', { token });
export const logoutCustomer = (token: string) => apiRequest('/api/customer/auth/logout', { method: 'POST', token });
export const getCustomerOrders = (token: string, signal?: AbortSignal) => apiRequest<CustomerOrder[]>('/api/customer/orders', { token, signal });
export const getOrder = (code: string, signal?: AbortSignal) => apiRequest<CustomerOrder>(`/api/public/orders/${encodeURIComponent(code.trim())}`, { signal });
export const createOrder = (body: OrderDraftPayload & { customerName?: string; customerPhone?: string }, token?: string) =>
  apiRequest<CustomerOrder>('/api/public/orders', { method: 'POST', body, token });
