export interface CategoryItem {
  id: string;
  name: string;
  productCount: number;
}

export interface ProductUnit {
  id: string;
  name: string;
  symbol: string;
}

export interface ProductCategoryRef {
  id: string;
  name: string;
}

export interface ProductItem {
  id: string;
  code: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  sellingPrice: string;
  unit: ProductUnit;
  category: ProductCategoryRef;
  available: string;
  inStock: boolean;
}

export interface DiningTableInfo {
  id?: string;
  code: string;
  name: string;
  area?: string | null;
  status?: string;
}

export interface CartItem {
  categoryId?: string;
  productId: string;
  code: string;
  name: string;
  imageUrl: string | null;
  unitPrice: number;
  unitName: string;
  unitSymbol: string;
  categoryName: string;
  quantity: number;
  maxQuantity: number | null;
  inStock: boolean;
  note: string;
}

export interface CartStockIssue {
  productId: string;
  productName: string;
  unitSymbol: string;
  requestedQuantity: number;
  availableQuantity: number;
  reason: "OUT_OF_STOCK" | "EXCEEDS_AVAILABLE";
}

export interface OrderItemPayload {
  productId: string;
  quantity: number;
  note?: string;
}

export interface OrderDraftPayload {
  tableId?: string;
  tableCode?: string;
  customerName?: string;
  customerPhone?: string;
  note?: string;
  items: OrderItemPayload[];
}

export type OrderTrackingStatus =
  | "PENDING"
  | "CONFIRMED"
  | "COMPLETED"
  | "REJECTED"
  | "CANCELLED"
  | string;

export interface CustomerOrderLine {
  id: string;
  productId: string;
  productCode: string;
  productName: string;
  imageUrl: string | null;
  unitSymbol: string;
  quantity: string;
  unitPrice: string;
  lineTotal: string;
  note: string;
}

export interface CustomerOrder {
  subtotal: string;
  discountAmount: string;
  voucherCode: string | null;
  id: string;
  code: string;
  orderType: "DINE_IN" | "TAKEAWAY";
  status: "PENDING" | "APPROVED" | "REJECTED" | string;
  trackingStatus: OrderTrackingStatus;
  trackingLabel: string;
  customerName: string | null;
  customerPhone: string | null;
  note: string;
  rejectReason: string | null;
  createdAt: string;
  reviewedAt: string | null;
  table: {
    id: string;
    code: string;
    name: string;
    area: string | null;
  } | null;
  customer: {
    id: string;
    name: string;
    phone: string;
  } | null;
  saleCode: string | null;
  saleStatus: string | null;
  reviewedBy: string | null;
  total: string;
  lines: CustomerOrderLine[];
}

export type DevicePlatform =
  | "iOS"
  | "iPadOS"
  | "Android"
  | "macOS"
  | "Windows"
  | "Linux"
  | "Unknown";

export interface DeviceEnvironmentInfo {
  os: DevicePlatform;
  osVersion: string;
  browser: string;
  isMobile: boolean;
  isStandalonePwa: boolean;
  isInAppCameraBrowser: boolean;
  screenLabel: string;
}

export type TableEntrySource = "qr" | "manual" | "takeaway";

export interface VisitSessionInfo {
  enteredAt: string;
  tableScannedAt: string | null;
  entrySource: TableEntrySource;
  tableVerified: boolean;
  tableVerificationError: string | null;
  device: DeviceEnvironmentInfo;
}

export interface TrackedOrderSummary {
  code: string;
  createdAt: string;
  tableName: string | null;
  orderType: "DINE_IN" | "TAKEAWAY";
  total: string;
  itemCount: number;
  trackingStatus: OrderTrackingStatus;
  trackingLabel: string;
}
