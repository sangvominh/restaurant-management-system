import type { ProductItem } from "./types";

export const MAX_CART_LINES = 50;
export const MAX_ITEM_NOTE_LENGTH = 300;
export const MAX_ORDER_NOTE_LENGTH = 500;

export const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const WEIGHT_OR_VOLUME_TOKENS = new Set([
  "kg",
  "kilogam",
  "kilôgam",
  "l",
  "lit",
  "lít",
]);

const vndFormatter = new Intl.NumberFormat("vi-VN", {
  maximumFractionDigits: 0,
});

/**
 * Loại bỏ tiền tố `[BBQ mẫu]` (nếu có) khỏi tên danh mục để hiển thị gọn gàng cho thực khách.
 */
export function cleanCategoryName(name: string | null | undefined): string {
  if (!name) return "";
  return name.replace(/^\[BBQ mẫu\]\s*/i, "").trim();
}

/**
 * Chuẩn hóa chuỗi tiếng Việt (bỏ dấu, chuyển đ -> d, chữ thường) phục vụ tìm kiếm tức thì.
 */
export function normalizeVietnamese(text: string): string {
  return text
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Kiểm tra chuỗi đích có khớp từ khóa tìm kiếm tiếng Việt không dấu hay không.
 */
export function matchesVietnameseSearch(
  target: string | null | undefined,
  query: string,
): boolean {
  const normalizedQuery = normalizeVietnamese(query);
  if (!normalizedQuery) return true;
  if (!target) return false;
  return normalizeVietnamese(target).includes(normalizedQuery);
}

/**
 * Chuyển chuỗi Decimal từ API (ví dụ "690000" hoặc "0.25") sang số thực an toàn.
 */
export function parseDecimal(value: string | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  const parsed = typeof value === "number" ? value : Number(String(value).trim());
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Chuyển chuỗi tiền tệ từ API sang đơn vị đồng an toàn.
 */
export function parseMoney(value: string | number | null | undefined): number {
  const parsed = parseDecimal(value);
  if (parsed < 0) return 0;
  return Math.round(parsed);
}

/**
 * Làm tròn tối đa 3 chữ số thập phân để khớp quy tắc Prisma Decimal(18, 3) của Backend.
 */
export function roundQuantity(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

/**
 * Định dạng số lượng hiển thị gọn theo chuẩn Việt Nam (ví dụ: 0,25 / 0,5 / 2).
 */
export function formatQuantity(value: string | number | null | undefined): string {
  const num = roundQuantity(parseDecimal(value));
  return num.toLocaleString("vi-VN", { maximumFractionDigits: 3 });
}

/**
 * Tính thành tiền dòng món làm tròn chuẩn.
 */
export function calculateLineTotal(
  unitPrice: string | number,
  quantity: number,
): number {
  const price = parseDecimal(unitPrice);
  const qty = roundQuantity(quantity);
  if (price <= 0 || qty <= 0) return 0;
  return Math.round((price * qty + Number.EPSILON) * 100) / 100;
}

/**
 * Định dạng tiền tệ VNĐ dễ đọc theo chuẩn giao diện (ví dụ: 185.000 ₫).
 */
export function formatVnd(value: string | number | null | undefined): string {
  return `${vndFormatter.format(Math.round(parseDecimal(value)))} ₫`;
}

/**
 * Nhận diện đơn vị cân/đong (bán lẻ thập phân 0.25 kg / 0.25 lít) so với đơn vị đếm rời.
 */
export function isWeightOrVolumeUnit(unit?: {
  name?: string | null;
  symbol?: string | null;
} | null): boolean {
  const sym = (unit?.symbol || "").trim().toLocaleLowerCase("vi");
  const name = (unit?.name || "").trim().toLocaleLowerCase("vi");
  return WEIGHT_OR_VOLUME_TOKENS.has(sym) || WEIGHT_OR_VOLUME_TOKENS.has(name);
}

/**
 * Bước nhảy tăng/giảm mặc định cho món ăn (0.25 cho kg/lít, 1 cho đơn vị đếm rời).
 */
export function getQuantityStep(unit?: {
  name?: string | null;
  symbol?: string | null;
} | null): number {
  return isWeightOrVolumeUnit(unit) ? 0.25 : 1;
}

export interface ServingUnitDisplay {
  label: string;
  capitalized: string;
  isCountableNative: boolean;
}

const FRIENDLY_UNIT_LABELS: Record<string, { label: string; capitalized: string }> = {
  kg: { label: "kg", capitalized: "Kg" },
  kilogam: { label: "kg", capitalized: "Kg" },
  "kilôgam": { label: "kg", capitalized: "Kg" },
  l: { label: "lít", capitalized: "Lít" },
  lit: { label: "lít", capitalized: "Lít" },
  "lít": { label: "lít", capitalized: "Lít" },
  phan: { label: "phần", capitalized: "Phần" },
  "phần": { label: "phần", capitalized: "Phần" },
  lon: { label: "lon", capitalized: "Lon" },
  chai: { label: "chai", capitalized: "Chai" },
  ly: { label: "ly", capitalized: "Ly" },
  coc: { label: "ly", capitalized: "Ly" },
  "cốc": { label: "ly", capitalized: "Ly" },
  cay: { label: "cây", capitalized: "Cây" },
  "cây": { label: "cây", capitalized: "Cây" },
  qua: { label: "quả", capitalized: "Quả" },
  "quả": { label: "quả", capitalized: "Quả" },
};

/**
 * Giữ đúng đơn vị thực tế từ API Backend (kg, lít, phần, lon, chai, ly, cây...)
 */
export function formatServingUnit(unit?: {
  name?: string | null;
  symbol?: string | null;
} | null): ServingUnitDisplay {
  const rawSymbol = (unit?.symbol || "").trim();
  const rawName = (unit?.name || "").trim();
  const key = (rawSymbol || rawName).toLocaleLowerCase("vi");
  const mapped = FRIENDLY_UNIT_LABELS[key];

  const label = mapped?.label || rawSymbol || rawName || "phần";
  const capitalized =
    mapped?.capitalized ||
    (label.charAt(0).toLocaleUpperCase("vi") + label.slice(1));

  return {
    label,
    capitalized,
    isCountableNative: !isWeightOrVolumeUnit(unit),
  };
}

/**
 * Số lượng khả dụng thực tế (giữ 3 chữ số thập phân cho món cân ký).
 */
export function formatAvailableCount(available: string): number {
  const num = roundQuantity(parseDecimal(available));
  return num > 0 ? num : 0;
}

/**
 * Tính số lượng tối đa có thể đặt của 1 món theo đúng tồn khả dụng từ API.
 */
export function getMaxOrderableQty(
  product: Pick<ProductItem, "inStock" | "available">,
): number {
  if (!product.inStock) return 0;
  const avail = roundQuantity(parseDecimal(product.available));
  if (avail <= 0) return 0;
  return Math.min(99, avail);
}

/**
 * Kiểm tra món có sắp hết hàng không (chỉ hiển thị nhãn khi thật sự ít).
 */
export function isLowStockProduct(
  product: Pick<ProductItem, "inStock" | "available" | "unit">,
): boolean {
  const maxOrderable = getMaxOrderableQty(product);
  if (maxOrderable <= 0) return false;
  return isWeightOrVolumeUnit(product.unit)
    ? maxOrderable <= 0.75
    : maxOrderable <= 3;
}

/**
 * Số lượng mặc định khi bấm "+ Thêm" lần đầu.
 */
export function getDefaultAddQty(
  product: Pick<ProductItem, "inStock" | "available" | "unit">,
): number {
  const maxOrderable = getMaxOrderableQty(product);
  if (maxOrderable <= 0) return 0;
  const step = getQuantityStep(product.unit);
  return maxOrderable >= step ? step : maxOrderable;
}

/**
 * Các mức chọn nhanh trên trang Chi tiết món (lọc <= tồn khả dụng).
 */
export function getQuickQuantityPresets(
  product: Pick<ProductItem, "inStock" | "available" | "unit">,
): number[] {
  const maxOrderable = getMaxOrderableQty(product);
  if (maxOrderable <= 0) return [];
  const base = isWeightOrVolumeUnit(product.unit) ? [0.25, 0.5, 1] : [1, 2, 3];
  const valid = base.filter((q) => q <= maxOrderable);
  return valid.length > 0 ? valid : [maxOrderable];
}

/**
 * Giải quyết đường dẫn ảnh món ăn nếu API trả đường dẫn tương đối "/..." hoặc URL đầy đủ.
 */
export function resolveProductImageUrl(
  imageUrl: string | null | undefined,
  apiBaseUrl: string,
): string | null {
  if (!imageUrl || !imageUrl.trim()) return null;
  const trimmed = imageUrl.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  if (trimmed.startsWith("/")) {
    return `${apiBaseUrl.replace(/\/+$/, "")}${trimmed}`;
  }
  return null;
}

/**
 * Định dạng nhãn bàn gọn đẹp cho header & order tray (tránh lặp chữ "Bàn").
 */
export function formatTableDisplayLabel(
  tableName: string,
  tableCode: string,
  tableArea?: string | null,
): string {
  const cleanedName = cleanCategoryName(tableName);
  const cleanedCode = cleanCategoryName(tableCode);
  const rawName = (cleanedName || cleanedCode).trim();
  if (!rawName) return "Mang đi";
  const displayName = /^bàn\b/i.test(rawName) ? rawName : `Bàn ${rawName}`;
  const cleanArea = cleanCategoryName(tableArea);
  return cleanArea ? `${displayName} · ${cleanArea}` : displayName;
}
