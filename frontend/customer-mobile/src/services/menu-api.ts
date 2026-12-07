/**
 * FILE: menu-api.ts
 * VAI TRÒ: Tầng gọi API thực đơn và tra cứu bàn trên ứng dụng di động khách hàng (danh mục, danh sách món, chi tiết món, kiểm tra bàn).
 * LUỒNG NGHIỆP VỤ: Thuộc luồng xem thực đơn & chọn bàn; sử dụng apiRequest, resolveAssetUrl (services/api-client.ts) và được gọi từ (tabs)/index.tsx, product/[id].tsx, cart.tsx, checkout.tsx, table-selector-modal.tsx.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import type { DiningTableInfo, MenuCategory, MenuProduct } from '@/types/menu';
import { cleanDisplayLabel } from '@/utils/format';

import { apiRequest, resolveAssetUrl } from './api-client';

const MENU_CACHE_KEY = '@bbqhouse:menu_cache_v1';

interface MenuCacheSnapshot {
  categories: MenuCategory[];
  products: MenuProduct[];
  updatedAt: number;
}

let memoryCategories: MenuCategory[] | null = null;
let memoryProducts: MenuProduct[] | null = null;
const memoryProductMap = new Map<string, MenuProduct>();
let lastMenuFetchedAt = 0;

function saveMemoryProducts(products: MenuProduct[]) {
  memoryProducts = products;
  memoryProductMap.clear();
  for (const p of products) {
    memoryProductMap.set(p.id, p);
  }
  lastMenuFetchedAt = Date.now();
}

function persistMenuSnapshot() {
  if (!memoryCategories || !memoryProducts) return;
  const payload: MenuCacheSnapshot = {
    categories: memoryCategories,
    products: memoryProducts,
    updatedAt: Date.now(),
  };
  void AsyncStorage.setItem(MENU_CACHE_KEY, JSON.stringify(payload)).catch(() => {});
}

/** Đọc nhanh thực đơn đang có sẵn trên RAM (0ms) để hiển thị ngay lập tức theo cơ chế SWR. */
export function getCachedMenuSnapshot(): MenuCacheSnapshot | null {
  if (!memoryCategories || !memoryProducts) return null;
  return { categories: memoryCategories, products: memoryProducts, updatedAt: lastMenuFetchedAt };
}

/** Đọc thực đơn lưu tạm từ bộ nhớ máy khi mở lại app (hiển thị ngay, sau đó vẫn tự đồng bộ realtime). */
export async function loadPersistedMenuSnapshot(): Promise<MenuCacheSnapshot | null> {
  const mem = getCachedMenuSnapshot();
  if (mem) return mem;
  try {
    const raw = await AsyncStorage.getItem(MENU_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<MenuCacheSnapshot>;
    if (!Array.isArray(parsed.categories) || !Array.isArray(parsed.products)) return null;
    const categories = parsed.categories.map(normalizeCategory);
    const products = parsed.products.map(normalizeProduct);
    memoryCategories = categories;
    saveMemoryProducts(products);
    lastMenuFetchedAt = typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0;
    return { categories, products, updatedAt: lastMenuFetchedAt };
  } catch {
    return null;
  }
}

/** Lấy nhanh thông tin 1 món từ RAM để mở màn chi tiết tức thì (sau đó vẫn gọi API lấy tồn kho mới nhất). */
export function getCachedProductById(productId: string): MenuProduct | undefined {
  return memoryProductMap.get(productId);
}

/** Kiểm tra dữ liệu thực đơn vừa được đồng bộ trong khoảng ttlMs hay chưa để tránh gọi trùng khi đổi tab danh mục. */
export function isMenuCacheFresh(ttlMs = 30_000): boolean {
  return lastMenuFetchedAt > 0 && Date.now() - lastMenuFetchedAt < ttlMs;
}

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
  const normalized = categories.map(normalizeCategory);
  memoryCategories = normalized;
  persistMenuSnapshot();
  return normalized;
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
  const normalized = products.map(normalizeProduct);
  if (!categoryId && !query) {
    saveMemoryProducts(normalized);
    persistMenuSnapshot();
  } else {
    for (const p of normalized) {
      memoryProductMap.set(p.id, p);
    }
  }
  return normalized;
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
  const normalized = normalizeProduct(product);
  memoryProductMap.set(normalized.id, normalized);
  return normalized;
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
