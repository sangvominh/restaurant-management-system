/**
 * FILE: api.ts
 * VAI TRÒ: Tầng giao tiếp HTTP (API client) của ứng dụng Khách hàng trên web, gọi toàn bộ API public (danh mục, món ăn, bàn, báo giá, gửi đơn, theo dõi đơn) và API thành viên.
 * LUỒNG NGHIỆP VỤ: Được gọi bởi các trang và component (reference-menu, cart, checkout, orders, table-selector-modal, member-account, promotion-picker).
 */

import { cleanCategoryName } from "./format";
import type {
  CategoryItem,
  CustomerOrder,
  DiningTableInfo,
  OrderDraftPayload,
  ProductItem,
} from "./types";

export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:3000"
).replace(/\/+$/, "");

/**
 * Lớp lỗi chuẩn hóa cho các phản hồi lỗi từ Backend API kèm mã trạng thái HTTP (statusCode).
 */
export class ApiError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode = 0) {
    super(message);
    this.name = "ApiError";
    this.statusCode = statusCode;
  }
}

/**
 * Hàm gọi HTTP chung tới backend: tự động đính kèm Bearer token thành viên (nếu có), xử lý lỗi 401 và chuẩn hóa thông báo lỗi tiếng Việt.
 */
export async function requestPublicApi<T>(
  path: string,
  options?: {
    method?: "GET" | "POST" | "PUT" | "DELETE";
    body?: unknown;
    signal?: AbortSignal;
    headers?: Record<string, string>;
  },
): Promise<T> {
  const method = options?.method ?? "GET";
  const hasBody = options?.body !== undefined;
  let response: Response;
  // Bước 1: Thực hiện gọi fetch tới backend kèm header xác thực (Bearer token trong localStorage nếu có) và Content-Type JSON
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers: {
        Accept: "application/json",
        ...(typeof window !== 'undefined' && localStorage.getItem('customer-token') ? { Authorization: `Bearer ${localStorage.getItem('customer-token')}` } : {}),
        ...(hasBody ? { "Content-Type": "application/json" } : {}),
        ...(options?.headers ?? {}),
      },
      ...(hasBody ? { body: JSON.stringify(options?.body) } : {}),
      cache: "no-store",
      signal: options?.signal,
    });
  } catch (err) {
    // Nếu lỗi do chủ động hủy request (AbortController) thì ném nguyên lỗi để caller tự bỏ qua
    if (err instanceof DOMException && err.name === "AbortError") {
      throw err;
    }
    // Các lỗi mạng khác (mất Wi-Fi, server chưa chạy) -> ném ApiError mã 0 kèm thông báo dễ hiểu
    throw new ApiError(
      "Không thể kết nối đến máy chủ nhà hàng. Vui lòng kiểm tra mạng và thử lại.",
      0,
    );
  }

  // Bước 2: Xử lý phản hồi lỗi HTTP (tự xóa token hết hạn nếu 401 và trích xuất message lỗi từ JSON của NestJS)
  if (!response.ok) {
    if (response.status === 401 && typeof window !== 'undefined') localStorage.removeItem('customer-token');
    let errorMessage = `Không thể xử lý yêu cầu (mã lỗi ${response.status}).`;
    try {
      const payload = (await response.json()) as {
        message?: string | string[];
      };
      // NestJS có thể trả message dạng mảng chuỗi (lỗi validate DTO) hoặc 1 chuỗi đơn
      if (Array.isArray(payload?.message) && payload.message.length > 0) {
        errorMessage = payload.message.join(", ");
      } else if (
        typeof payload?.message === "string" &&
        payload.message.trim()
      ) {
        errorMessage = payload.message.trim();
      }
    } catch {
      // Giữ thông báo mặc định nếu response lỗi không phải JSON
    }
    throw new ApiError(errorMessage, response.status);
  }

  // Bước 3: Phản hồi thành công (2xx) -> giải mã JSON và trả về kiểu dữ liệu T
  return (await response.json()) as T;
}

/**
 * GET /api/public/categories — Lấy danh sách danh mục món ăn đang mở bán.
 */
export async function fetchCategories(
  signal?: AbortSignal,
): Promise<CategoryItem[]> {
  return requestPublicApi<CategoryItem[]>("/api/public/categories", { signal });
}

/**
 * GET /api/public/products?categoryId=&q= — Lấy danh sách món ăn theo danh mục & từ khóa.
 */
export async function fetchProducts(
  params?: { categoryId?: string; q?: string },
  signal?: AbortSignal,
): Promise<ProductItem[]> {
  const searchParams = new URLSearchParams();
  if (params?.categoryId?.trim()) {
    searchParams.set("categoryId", params.categoryId.trim());
  }
  if (params?.q?.trim()) {
    searchParams.set("q", params.q.trim());
  }
  const queryString = searchParams.toString();
  const path = queryString
    ? `/api/public/products?${queryString}`
    : "/api/public/products";
  return requestPublicApi<ProductItem[]>(path, { signal });
}

/**
 * GET /api/public/products/:id — Lấy thông tin chi tiết 1 món ăn.
 */
export async function fetchProductById(
  id: string,
  signal?: AbortSignal,
): Promise<ProductItem> {
  return requestPublicApi<ProductItem>(
    `/api/public/products/${encodeURIComponent(id.trim())}`,
    { signal },
  );
}

/**
 * GET /api/public/tables/:code — Tra cứu bàn nghiêm ngặt (ném ApiError 404/409 nếu mã bàn sai hoặc ngừng phục vụ).
 */
export async function lookupDiningTableStrict(
  code: string,
  signal?: AbortSignal,
): Promise<DiningTableInfo> {
  const trimmed = code.trim().slice(0, 60);
  if (!trimmed) {
    throw new ApiError("Vui lòng nhập mã bàn hợp lệ.", 400);
  }

  const data = await requestPublicApi<{
    id?: string;
    code?: string;
    name?: string;
    area?: string | null;
    status?: string;
  }>(`/api/public/tables/${encodeURIComponent(trimmed)}`, { signal });

  const cleanedName = cleanCategoryName(data.name || data.code || trimmed);
  const cleanedArea = data.area ? cleanCategoryName(data.area) : null;

  return {
    id: typeof data.id === "string" ? data.id : undefined,
    code: (data.code || trimmed).trim(),
    name: cleanedName || trimmed,
    area: cleanedArea || null,
    status: data.status,
  };
}

/**
 * GET /api/public/tables/:code — Tra cứu bàn an toàn, fallback nếu mất mạng nhưng trả về cờ verified.
 */
export async function fetchDiningTable(
  code: string,
  signal?: AbortSignal,
): Promise<{ table: DiningTableInfo; verified: boolean; error: string | null }> {
  const trimmed = code.trim().slice(0, 60);
  if (!trimmed) {
    return { table: { code: "", name: "" }, verified: false, error: null };
  }

  try {
    const resolved = await lookupDiningTableStrict(trimmed, signal);
    return { table: resolved, verified: true, error: null };
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw err;
    }
    const apiErr = err instanceof ApiError ? err : null;
    return {
      table: { code: trimmed, name: trimmed },
      verified: false,
      error:
        apiErr?.message ??
        "Chưa xác thực được mã bàn với máy chủ. Vui lòng kiểm tra lại.",
    };
  }
}

/**
 * POST /api/public/orders — Gửi đơn đặt món lên hệ thống nhà hàng.
 */
export async function submitCustomerOrder(
  payload: OrderDraftPayload,
  signal?: AbortSignal,
): Promise<CustomerOrder> {
  // Bước 1: Lấy mã ưu đãi và đối chiếu báo giá (quote) do PromotionPicker lưu trong localStorage để chống lệch giá khi gửi đơn
  const voucherCode = localStorage.getItem('customer-promotion') || '';
  const key = JSON.stringify({ items: payload.items.map(item => ({ productId: item.productId, quantity: item.quantity })), voucherCode });
  let quote;
  try { quote = JSON.parse(localStorage.getItem('customer-quote') || 'null'); } catch { /* Invalid saved quote requires a refresh. */ }
  // Nếu chưa có báo giá khớp với giỏ hàng hiện tại thì chặn gửi (409) để khách chờ giá cập nhật xong
  if (!quote || quote.key !== key) throw new ApiError('Vui lòng chờ cập nhật giá trong giỏ hoặc chọn lại ưu đãi trước khi gửi đơn.', 409);
  // Bước 2: Gửi POST /api/public/orders kèm voucherCode và tổng tiền kỳ vọng (expectedTotal) qua requestPublicApi
  return requestPublicApi<CustomerOrder>("/api/public/orders", {
    method: "POST",
      body: { ...payload, voucherCode: voucherCode || undefined, expectedTotal: quote.total },
    signal,
  });
}

/**
 * GET /api/public/orders/:code — Theo dõi trạng thái đơn theo mã đơn.
 */
export async function fetchOrderByCode(
  code: string,
  signal?: AbortSignal,
): Promise<CustomerOrder> {
  const normalized = code.trim().toUpperCase();
  if (!normalized) {
    throw new ApiError("Vui lòng nhập mã đơn hợp lệ.", 400);
  }
  return requestPublicApi<CustomerOrder>(
    `/api/public/orders/${encodeURIComponent(normalized)}`,
    { signal },
  );
}
