/**
 * FILE: menu-api.ts
 * VAI TRÒ: Tầng gọi API thực đơn và tra cứu bàn trên ứng dụng di động khách hàng (danh mục, danh sách món, chi tiết món, kiểm tra bàn).
 * LUỒNG NGHIỆP VỤ: Thuộc luồng xem thực đơn & chọn bàn; sử dụng apiRequest, resolveAssetUrl (services/api-client.ts) và được gọi từ (tabs)/index.tsx, product/[id].tsx, cart.tsx, checkout.tsx, table-selector-modal.tsx.
 */

import type { DiningTableInfo, MenuCategory, MenuProduct } from '@/types/menu';
import { cleanDisplayLabel } from '@/utils/format';

import { apiRequest, resolveAssetUrl } from './api-client';

export interface GetMenuProductsParams {
  categoryId?: string;
  q?: string;
}

// Chuẩn hóa đường dẫn ảnh và tên danh mục của món ăn trước khi đưa vào giao diện
function normalizeProduct(product: MenuProduct): MenuProduct {
  return {
    ...product,
    imageUrl: resolveAssetUrl(product.imageUrl),
    category: {
      ...product.category,
      name: cleanDisplayLabel(product.category.name),
    },
  };
}

// Chuẩn hóa tên hiển thị của danh mục (bỏ tiền tố mẫu nếu có)
function normalizeCategory(category: MenuCategory): MenuCategory {
  return {
    ...category,
    name: cleanDisplayLabel(category.name),
  };
}

// Chuẩn hóa tên và khu vực bàn ăn trả về từ API
function normalizeTable(table: DiningTableInfo): DiningTableInfo {
  return {
    ...table,
    name: cleanDisplayLabel(table.name) || table.code,
    area: cleanDisplayLabel(table.area),
  };
}

/**
 * Lấy danh sách danh mục món ăn đang mở bán (`GET /api/public/categories`).
 */
export async function getMenuCategories(signal?: AbortSignal): Promise<MenuCategory[]> {
  // Gọi apiRequest (services/api-client.ts) lấy danh mục và làm sạch tên bằng normalizeCategory
  const categories = await apiRequest<MenuCategory[]>('/api/public/categories', { signal });
  return categories.map(normalizeCategory);
}

/**
 * Lấy danh sách thực đơn có lọc theo danh mục & từ khóa tìm kiếm (`GET /api/public/products`).
 */
export async function getMenuProducts(
  params: GetMenuProductsParams = {},
  signal?: AbortSignal,
): Promise<MenuProduct[]> {
  // Bước 1: Ghép các tham số lọc categoryId và q (nếu có) thành query string URL
  const searchParams = new URLSearchParams();
  const categoryId = params.categoryId?.trim();
  const query = params.q?.trim();

  if (categoryId) {
    searchParams.set('categoryId', categoryId);
  }
  if (query) {
    searchParams.set('q', query);
  }

  // Bước 2: Gọi apiRequest (services/api-client.ts) lấy danh sách món rồi chuẩn hóa ảnh (resolveAssetUrl) và tên danh mục qua normalizeProduct
  const queryString = searchParams.toString();
  const path = queryString ? `/api/public/products?${queryString}` : '/api/public/products';
  const products = await apiRequest<MenuProduct[]>(path, { signal });
  return products.map(normalizeProduct);
}

/**
 * Lấy chi tiết 1 món ăn kèm lượng tồn khả dụng mới nhất (`GET /api/public/products/:id`).
 */
export async function getMenuProductById(
  productId: string,
  signal?: AbortSignal,
): Promise<MenuProduct> {
  // Mã hóa productId an toàn cho URL rồi gọi apiRequest (services/api-client.ts) và chuẩn hóa qua normalizeProduct
  const encodedId = encodeURIComponent(productId.trim());
  const product = await apiRequest<MenuProduct>(`/api/public/products/${encodedId}`, {
    signal,
  });
  return normalizeProduct(product);
}

/**
 * Kiểm tra thông tin bàn từ mã QR hoặc mã nhập tay (`GET /api/public/tables/:code`).
 */
export async function lookupDiningTable(
  codeOrId: string,
  signal?: AbortSignal,
): Promise<DiningTableInfo> {
  // Gọi apiRequest (services/api-client.ts) tra cứu bàn trên server và làm sạch tên/khu vực bằng normalizeTable
  const encodedCode = encodeURIComponent(codeOrId.trim());
  const table = await apiRequest<DiningTableInfo>(`/api/public/tables/${encodedCode}`, {
    signal,
  });
  return normalizeTable(table);
}
