"use client";

/**
 * FILE: cart-context.tsx
 * VAI TRÒ: Quản lý toàn bộ trạng thái giỏ hàng của khách hàng trên web (danh sách món, bàn ăn, ghi chú, kiểm tra tồn kho) và đồng bộ bền vững với localStorage.
 * LUỒNG NGHIỆP VỤ: Lõi dùng chung cho Thực đơn, Giỏ hàng, Checkout và Chọn bàn; cung cấp CartProvider và hook useCart().
 */

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  MAX_CART_LINES,
  MAX_ITEM_NOTE_LENGTH,
  MAX_ORDER_NOTE_LENGTH,
  UUID_REGEX,
  calculateLineTotal,
  cleanCategoryName,
  formatServingUnit,
  getDefaultAddQty,
  getMaxOrderableQty,
  getQuantityStep,
  parseMoney,
  roundQuantity,
} from "@/lib/format";
import type {
  CartItem,
  CartStockIssue,
  DiningTableInfo,
  OrderDraftPayload,
  ProductItem,
} from "@/lib/types";

const STORAGE_KEY = "rms_customer_cart_v2";

interface StoredCartState {
  items: CartItem[];
  tableId: string;
  tableCode: string;
  tableName: string;
  tableArea: string;
  orderNote: string;
}

const SERVER_SNAPSHOT: StoredCartState = {
  items: [],
  tableId: "",
  tableCode: "",
  tableName: "",
  tableArea: "",
  orderNote: "",
};

let cachedRaw: string | null = null;
let cachedState: StoredCartState = SERVER_SNAPSHOT;
const listeners = new Set<() => void>();

/**
 * Làm sạch và cắt ngắn ghi chú món/đơn hàng theo giới hạn ký tự cho phép.
 */
function sanitizeNote(value: unknown, maxLength: number): string {
  if (typeof value !== "string") return "";
  return value.slice(0, maxLength);
}

/**
 * Kiểm tra và chuẩn hóa chuỗi UUID hợp lệ (dùng cho tableId).
 */
function sanitizeUuid(value: unknown): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  return UUID_REGEX.test(trimmed) ? trimmed : "";
}

/**
 * Lọc và chuẩn hóa danh sách món trong giỏ đọc từ localStorage, loại bỏ bản ghi lỗi và giới hạn tối đa MAX_CART_LINES dòng.
 */
function sanitizeCartItems(input: unknown): CartItem[] {
  if (!Array.isArray(input)) return [];
  const valid: CartItem[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== "object") continue;
    const rec = raw as Record<string, unknown>;
    const productId = typeof rec.productId === "string" ? rec.productId.trim() : "";
    const name = typeof rec.name === "string" ? rec.name.trim() : "";
    const unitPrice = parseMoney(rec.unitPrice as string | number);
    const qtyRaw = roundQuantity(Number(rec.quantity));
    if (!productId || !name || qtyRaw <= 0) continue;

    const maxRaw = rec.maxQuantity;
    const maxQuantity =
      typeof maxRaw === "number" && Number.isFinite(maxRaw) && maxRaw >= 0
        ? roundQuantity(maxRaw)
        : null;

    const normalizedUnit = formatServingUnit({
      name: typeof rec.unitName === "string" ? rec.unitName : null,
      symbol: typeof rec.unitSymbol === "string" ? rec.unitSymbol : null,
    });

    const inStock = typeof rec.inStock === "boolean" ? rec.inStock : true;

    valid.push({
      productId,
      code: typeof rec.code === "string" ? rec.code : "",
      name,
      imageUrl: typeof rec.imageUrl === "string" ? rec.imageUrl : null,
      unitPrice,
      unitName: normalizedUnit.capitalized,
      unitSymbol: normalizedUnit.label,
      categoryId: typeof rec.categoryId === "string" ? rec.categoryId : undefined,
      categoryName: typeof rec.categoryName === "string" ? rec.categoryName : "",
      quantity: qtyRaw,
      maxQuantity,
      inStock,
      note: sanitizeNote(rec.note, MAX_ITEM_NOTE_LENGTH),
    });
    if (valid.length >= MAX_CART_LINES) break;
  }
  return valid;
}

/**
 * Chuyển dữ liệu JSON thô từ localStorage thành đối tượng StoredCartState an toàn.
 */
function parseStoredState(parsed: unknown): StoredCartState {
  if (Array.isArray(parsed)) {
    return {
      ...SERVER_SNAPSHOT,
      items: sanitizeCartItems(parsed),
    };
  }
  if (!parsed || typeof parsed !== "object") {
    return SERVER_SNAPSHOT;
  }
  const obj = parsed as Record<string, unknown>;
  const tableCode =
    typeof obj.tableCode === "string" ? obj.tableCode.trim().slice(0, 60) : "";
  const tableName =
    typeof obj.tableName === "string" && obj.tableName.trim()
      ? cleanCategoryName(obj.tableName).slice(0, 60) || tableCode
      : tableCode;
  return {
    items: sanitizeCartItems(obj.items),
    tableId: tableCode ? sanitizeUuid(obj.tableId) : "",
    tableCode,
    tableName: tableCode ? tableName : "",
    tableArea:
      tableCode && typeof obj.tableArea === "string"
        ? cleanCategoryName(obj.tableArea).slice(0, 60)
        : "",
    orderNote: sanitizeNote(obj.orderNote, MAX_ORDER_NOTE_LENGTH),
  };
}

/**
 * Đọc trạng thái giỏ hàng từ localStorage có bộ nhớ đệm (cache) để tương thích với useSyncExternalStore.
 */
function readStoredState(): StoredCartState {
  if (typeof window === "undefined") return SERVER_SNAPSHOT;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === cachedRaw) {
      return cachedState;
    }
    cachedRaw = raw;
    if (!raw) {
      cachedState = SERVER_SNAPSHOT;
      return cachedState;
    }
    cachedState = parseStoredState(JSON.parse(raw));
    return cachedState;
  } catch {
    cachedState = SERVER_SNAPSHOT;
    return cachedState;
  }
}

/**
 * Ghi trạng thái giỏ hàng mới xuống localStorage và thông báo cập nhật cho tất cả component đang lắng nghe.
 */
function writeStoredState(nextState: StoredCartState) {
  if (typeof window === "undefined") return;
  try {
    const serialized = JSON.stringify(nextState);
    cachedRaw = serialized;
    cachedState = nextState;
    window.localStorage.setItem(STORAGE_KEY, serialized);
  } catch {
    cachedState = nextState;
  }
  for (const listener of listeners) {
    listener();
  }
}

/**
 * Đăng ký lắng nghe thay đổi giỏ hàng (cả trong cùng tab lẫn đồng bộ giữa nhiều tab qua sự kiện storage).
 */
function subscribeCart(listener: () => void) {
  listeners.add(listener);
  const handleStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) {
      cachedRaw = null;
      listener();
    }
  };
  if (typeof window !== "undefined") {
    window.addEventListener("storage", handleStorage);
  }
  return () => {
    listeners.delete(listener);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", handleStorage);
    }
  };
}

function getServerSnapshot(): StoredCartState {
  return SERVER_SNAPSHOT;
}

function subscribeNoop() {
  return () => {};
}

function getClientHydratedTrue() {
  return true;
}

function getServerHydratedFalse() {
  return false;
}

/**
 * Quét toàn bộ món trong giỏ để phát hiện các món đã hết hàng (OUT_OF_STOCK) hoặc vượt quá số lượng còn lại (EXCEEDS_AVAILABLE).
 */
function evaluateStockIssues(items: CartItem[]): CartStockIssue[] {
  const issues: CartStockIssue[] = [];
  for (const item of items) {
    const avail = item.maxQuantity;
    if (!item.inStock || (avail !== null && avail <= 0)) {
      issues.push({
        productId: item.productId,
        productName: item.name,
        unitSymbol: item.unitSymbol,
        requestedQuantity: item.quantity,
        availableQuantity: 0,
        reason: "OUT_OF_STOCK",
      });
    } else if (avail !== null && item.quantity > avail) {
      issues.push({
        productId: item.productId,
        productName: item.name,
        unitSymbol: item.unitSymbol,
        requestedQuantity: item.quantity,
        availableQuantity: avail,
        reason: "EXCEEDS_AVAILABLE",
      });
    }
  }
  return issues;
}

export interface CartActionsContextValue {
  addItem: (product: ProductItem, quantity?: number, note?: string) => boolean;
  setItemQuantity: (productId: string, nextQuantity: number) => void;
  incrementItem: (productId: string) => void;
  decrementItem: (productId: string) => void;
  setItemNote: (productId: string, note: string) => void;
  removeItem: (productId: string) => void;
  clearCart: () => void;
  setTableCode: (code: string) => void;
  setDiningTable: (table: DiningTableInfo | null) => void;
  setOrderNote: (note: string) => void;
  syncWithProducts: (latestProducts: ProductItem[]) => void;
  clampItemsToAvailable: () => void;
}

export interface CartContextValue extends CartActionsContextValue {
  items: CartItem[];
  lineCount: number;
  totalQuantity: number;
  subtotal: number;
  tableId: string;
  tableCode: string;
  tableName: string;
  tableArea: string;
  orderNote: string;
  stockIssues: CartStockIssue[];
  hasStockIssues: boolean;
  getItemQuantity: (productId: string) => number;
  getItem: (productId: string) => CartItem | undefined;
  toOrderDraftPayload: () => OrderDraftPayload;
}

const CartContext = createContext<CartActionsContextValue | null>(null);

/**
 * Provider bọc ứng dụng để cung cấp các hành động thao tác giỏ hàng (thêm, sửa số lượng, xóa, gắn bàn, đồng bộ tồn kho).
 */
export function CartProvider({ children }: { children: ReactNode }) {
  // Thêm món vào giỏ (hoặc cộng dồn nếu món đã tồn tại), tự động giới hạn theo tồn kho khả dụng
  const addItem = useCallback(
    (product: ProductItem, quantity?: number, note?: string): boolean => {
      // Bước 1: Gọi getMaxOrderableQty (lib/format.ts) tính số lượng tối đa có thể đặt; nếu hết hàng (<= 0) thì trả về false
      const maxOrderable = getMaxOrderableQty(product);
      if (maxOrderable <= 0) return false;

      // Bước 2: Gọi getDefaultAddQty và roundQuantity (lib/format.ts) xác định số lượng thêm mặc định (VD: 1 phần hoặc 0.5 kg)
      const defaultAdd = getDefaultAddQty(product);
      const addQty =
        quantity !== undefined ? roundQuantity(quantity) : defaultAdd;
      if (addQty <= 0) return false;

      // Bước 3: Đọc trạng thái giỏ mới nhất từ localStorage (readStoredState) và tìm xem món đã có trong giỏ chưa
      const state = readStoredState();
      const current = state.items;
      const existingIndex = current.findIndex(
        (item) => item.productId === product.id,
      );
      // Gọi parseMoney và formatServingUnit (lib/format.ts) chuyển đổi đơn giá và đơn vị tính
      const unitPrice = parseMoney(product.sellingPrice);
      const servingUnit = formatServingUnit(product.unit);
      const cleanedNote =
        note !== undefined ? sanitizeNote(note, MAX_ITEM_NOTE_LENGTH) : undefined;

      // Nhánh 1: Món đã có trong giỏ -> cộng dồn số lượng (không vượt maxOrderable), cập nhật giá/tồn kho mới rồi lưu xuống localStorage
      if (existingIndex >= 0) {
        const existing = current[existingIndex];
        const nextQty = roundQuantity(
          Math.min(maxOrderable, existing.quantity + addQty),
        );
        const updated: CartItem = {
          ...existing,
          code: product.code,
          name: product.name,
          imageUrl: product.imageUrl,
          unitPrice,
          unitName: servingUnit.capitalized,
          unitSymbol: servingUnit.label,
          categoryName: product.category.name, categoryId: product.category.id,
          quantity: nextQty,
          maxQuantity: maxOrderable,
          inStock: true,
          note: cleanedNote !== undefined ? cleanedNote : existing.note,
        };
        const nextList = [...current];
        nextList[existingIndex] = updated;
        writeStoredState({ ...state, items: nextList });
        return true;
      }

      // Nhánh 2: Món mới hoàn toàn -> kiểm tra chưa vượt giới hạn MAX_CART_LINES (lib/format.ts) rồi nối vào cuối giỏ
      if (current.length >= MAX_CART_LINES) return false;

      const nextItem: CartItem = {
        productId: product.id,
        code: product.code,
        name: product.name,
        imageUrl: product.imageUrl,
        unitPrice,
        unitName: servingUnit.capitalized,
        unitSymbol: servingUnit.label,
        categoryName: product.category.name, categoryId: product.category.id,
        quantity: roundQuantity(Math.min(maxOrderable, addQty)),
        maxQuantity: maxOrderable,
        inStock: true,
        note: cleanedNote ?? "",
      };
      writeStoredState({ ...state, items: [...current, nextItem] });
      return true;
    },
    [],
  );

  // Đặt lại số lượng trực tiếp cho 1 món (nếu <= 0 thì xóa món khỏi giỏ, ngược lại giới hạn theo tồn kho maxQuantity)
  const setItemQuantity = useCallback((productId: string, nextQuantity: number) => {
    const state = readStoredState();
    const qty = roundQuantity(nextQuantity);
    // Nếu số lượng mới <= 0 thì loại bỏ dòng món này khỏi mảng items
    if (qty <= 0) {
      writeStoredState({
        ...state,
        items: state.items.filter((item) => item.productId !== productId),
      });
      return;
    }
    writeStoredState({
      ...state,
      items: state.items.map((item) => {
        if (item.productId !== productId) return item;
        const cap = item.maxQuantity !== null ? item.maxQuantity : 99;
        if (cap <= 0) return item;
        return { ...item, quantity: roundQuantity(Math.min(qty, cap)) };
      }),
    });
  }, []);

  // Tăng số lượng 1 món thêm 1 bước (tính bằng getQuantityStep từ lib/format.ts, không vượt quá tồn kho tối đa)
  const incrementItem = useCallback((productId: string) => {
    const state = readStoredState();
    writeStoredState({
      ...state,
      items: state.items.map((item) => {
        if (item.productId !== productId) return item;
        const step = getQuantityStep({
          name: item.unitName,
          symbol: item.unitSymbol,
        });
        const cap = item.maxQuantity !== null ? item.maxQuantity : 99;
        if (cap <= 0) return item;
        return {
          ...item,
          quantity: roundQuantity(Math.min(cap, item.quantity + step)),
        };
      }),
    });
  }, []);

  // Giảm số lượng 1 món đi 1 bước (tính bằng getQuantityStep từ lib/format.ts; nếu về <= 0 thì tự động xóa khỏi giỏ)
  const decrementItem = useCallback((productId: string) => {
    const state = readStoredState();
    const target = state.items.find((item) => item.productId === productId);
    if (!target) return;
    const step = getQuantityStep({
      name: target.unitName,
      symbol: target.unitSymbol,
    });
    const nextQty = roundQuantity(target.quantity - step);
    // Nếu giảm xuống <= 0 thì xóa luôn món khỏi giỏ hàng
    if (nextQty <= 0) {
      writeStoredState({
        ...state,
        items: state.items.filter((item) => item.productId !== productId),
      });
      return;
    }
    writeStoredState({
      ...state,
      items: state.items.map((item) =>
        item.productId === productId ? { ...item, quantity: nextQty } : item,
      ),
    });
  }, []);

  // Cập nhật ghi chú riêng cho từng món ăn trong giỏ (cắt gọn theo MAX_ITEM_NOTE_LENGTH)
  const setItemNote = useCallback((productId: string, note: string) => {
    const state = readStoredState();
    const cleaned = sanitizeNote(note, MAX_ITEM_NOTE_LENGTH);
    writeStoredState({
      ...state,
      items: state.items.map((item) =>
        item.productId === productId ? { ...item, note: cleaned } : item,
      ),
    });
  }, []);

  // Xóa hẳn 1 món ăn khỏi giỏ hàng theo productId
  const removeItem = useCallback((productId: string) => {
    const state = readStoredState();
    writeStoredState({
      ...state,
      items: state.items.filter((item) => item.productId !== productId),
    });
  }, []);

  // Làm trống toàn bộ danh sách món và ghi chú đơn (nhưng vẫn giữ lại thông tin bàn đang ngồi)
  const clearCart = useCallback(() => {
    const state = readStoredState();
    writeStoredState({ ...state, items: [], orderNote: "" });
  }, []);

  const setTableCode = useCallback((code: string) => {
    const state = readStoredState();
    const trimmed = code.trim().slice(0, 60);
    if (!trimmed) {
      if (
        !state.tableId &&
        !state.tableCode &&
        !state.tableName &&
        !state.tableArea
      ) {
        return;
      }
      writeStoredState({
        ...state,
        tableId: "",
        tableCode: "",
        tableName: "",
        tableArea: "",
      });
      return;
    }
    if (state.tableCode === trimmed) return;
    writeStoredState({
      ...state,
      tableId: "",
      tableCode: trimmed,
      tableName: trimmed,
      tableArea: "",
    });
  }, []);

  const setDiningTable = useCallback((table: DiningTableInfo | null) => {
    const state = readStoredState();
    if (!table || !table.code.trim()) {
      if (
        !state.tableId &&
        !state.tableCode &&
        !state.tableName &&
        !state.tableArea
      ) {
        return;
      }
      writeStoredState({
        ...state,
        tableId: "",
        tableCode: "",
        tableName: "",
        tableArea: "",
      });
      return;
    }

    const nextId = sanitizeUuid(table.id);
    const nextCode = table.code.trim().slice(0, 60);
    const nextName = (cleanCategoryName(table.name) || nextCode).slice(0, 60);
    const nextArea = cleanCategoryName(table.area).slice(0, 60);

    if (
      state.tableId === nextId &&
      state.tableCode === nextCode &&
      state.tableName === nextName &&
      state.tableArea === nextArea
    ) {
      return;
    }

    writeStoredState({
      ...state,
      tableId: nextId,
      tableCode: nextCode,
      tableName: nextName,
      tableArea: nextArea,
    });
  }, []);

  const setOrderNote = useCallback((note: string) => {
    const state = readStoredState();
    const cleaned = sanitizeNote(note, MAX_ORDER_NOTE_LENGTH);
    if (state.orderNote === cleaned) return;
    writeStoredState({ ...state, orderNote: cleaned });
  }, []);

  // Đồng bộ giá bán, tên, đơn vị và tồn kho mới nhất từ API sản phẩm vào các món đang nằm trong giỏ
  const syncWithProducts = useCallback((latestProducts: ProductItem[]) => {
    const state = readStoredState();
    if (state.items.length === 0) return;
    // Tạo Map tra cứu nhanh theo ID sản phẩm (O(1))
    const map = new Map(latestProducts.map((p) => [p.id, p]));
    let changed = false;

    const nextItems = state.items.map((item) => {
      const fresh = map.get(item.productId);
      // Nhánh 1: Món không còn trên thực đơn trả về -> đánh dấu hết hàng (inStock = false, maxQuantity = 0)
      if (!fresh) {
        if (item.inStock || item.maxQuantity !== 0) {
          changed = true;
          return { ...item, inStock: false, maxQuantity: 0 };
        }
        return item;
      }
      // Nhánh 2: Món còn trên thực đơn -> tính lại giá, tồn kho (getMaxOrderableQty, parseMoney, formatServingUnit từ lib/format.ts)
      const maxOrderable = getMaxOrderableQty(fresh);
      const nextInStock = fresh.inStock && maxOrderable > 0;
      const nextPrice = parseMoney(fresh.sellingPrice);
      const servingUnit = formatServingUnit(fresh.unit);

      // Chỉ ghi đè state nếu có ít nhất 1 thông tin (giá, tồn kho, trạng thái, tên, đơn vị) thực sự thay đổi
      if (
        item.unitPrice !== nextPrice ||
        item.maxQuantity !== maxOrderable ||
        item.inStock !== nextInStock ||
        item.name !== fresh.name ||
        item.unitSymbol !== servingUnit.label
      ) {
        changed = true;
        return {
          ...item,
          name: fresh.name,
          imageUrl: fresh.imageUrl,
          unitPrice: nextPrice,
          unitName: servingUnit.capitalized,
          unitSymbol: servingUnit.label,
          maxQuantity: maxOrderable,
          inStock: nextInStock,
        };
      }
      return item;
    });

    if (changed) {
      writeStoredState({ ...state, items: nextItems });
    }
  }, []);

  // Tự động điều chỉnh giỏ hàng về mức tồn kho còn phục vụ (bỏ món đã hết, giảm số lượng món vượt tồn)
  const clampItemsToAvailable = useCallback(() => {
    const state = readStoredState();
    const adjusted: CartItem[] = [];
    for (const item of state.items) {
      // Nếu món đã tạm hết hoặc tồn <= 0 thì bỏ hẳn khỏi giỏ
      if (!item.inStock || (item.maxQuantity !== null && item.maxQuantity <= 0)) {
        continue;
      }
      // Nếu số lượng khách chọn lớn hơn tồn kho thực tế thì cắt giảm xuống bằng maxQuantity
      const nextQty =
        item.maxQuantity !== null
          ? roundQuantity(Math.min(item.quantity, item.maxQuantity))
          : item.quantity;
      if (nextQty > 0) {
        adjusted.push({ ...item, quantity: nextQty });
      }
    }
    writeStoredState({ ...state, items: adjusted });
  }, []);

  const actions = useMemo<CartActionsContextValue>(
    () => ({
      addItem,
      setItemQuantity,
      incrementItem,
      decrementItem,
      setItemNote,
      removeItem,
      clearCart,
      setTableCode,
      setDiningTable,
      setOrderNote,
      syncWithProducts,
      clampItemsToAvailable,
    }),
    [
      addItem,
      setItemQuantity,
      incrementItem,
      decrementItem,
      setItemNote,
      removeItem,
      clearCart,
      setTableCode,
      setDiningTable,
      setOrderNote,
      syncWithProducts,
      clampItemsToAvailable,
    ],
  );

  return <CartContext.Provider value={actions}>{children}</CartContext.Provider>;
}

/**
 * Hook useCart: trả về trạng thái giỏ hàng, tổng tiền tạm tính, cảnh báo tồn kho, hàm đóng gói payload gửi đơn và các hàm thao tác giỏ.
 */
export function useCart(): CartContextValue {
  const actions = useContext(CartContext);
  if (!actions) {
    throw new Error("useCart cần được đặt bên trong CartProvider");
  }

  const isHydrated = useSyncExternalStore(
    subscribeNoop,
    getClientHydratedTrue,
    getServerHydratedFalse,
  );

  const storedState = useSyncExternalStore(
    subscribeCart,
    readStoredState,
    getServerSnapshot,
  );

  const activeState = isHydrated ? storedState : SERVER_SNAPSHOT;
  const items = activeState.items;

  const getItem = useCallback(
    (productId: string) => items.find((item) => item.productId === productId),
    [items],
  );

  const getItemQuantity = useCallback(
    (productId: string) => {
      const found = items.find((item) => item.productId === productId);
      return found ? found.quantity : 0;
    },
    [items],
  );

  const lineCount = items.length;

  const totalQuantity = useMemo(
    () => roundQuantity(items.reduce((sum, item) => sum + item.quantity, 0)),
    [items],
  );

  const subtotal = useMemo(
    () =>
      Math.round(
        items.reduce(
          (sum, item) => sum + calculateLineTotal(item.unitPrice, item.quantity),
          0,
        ),
      ),
    [items],
  );

  const stockIssues = useMemo(() => evaluateStockIssues(items), [items]);
  const hasStockIssues = stockIssues.length > 0;

  // Đóng gói giỏ hàng hiện tại thành payload gửi lên API tạo đơn hàng (/api/public/orders)
  const toOrderDraftPayload = useCallback((): OrderDraftPayload => {
    const trimmedTableId = sanitizeUuid(activeState.tableId);
    const trimmedTable = activeState.tableCode.trim();
    const trimmedNote = activeState.orderNote.trim();
    return {
      ...(trimmedTableId ? { tableId: trimmedTableId } : {}),
      ...(trimmedTable ? { tableCode: trimmedTable } : {}),
      ...(trimmedNote ? { note: trimmedNote } : {}),
      items: items.map((item) => {
        const lineNote = item.note.trim();
        return {
          productId: item.productId,
          quantity: item.quantity,
          ...(lineNote ? { note: lineNote } : {}),
        };
      }),
    };
  }, [
    activeState.orderNote,
    activeState.tableCode,
    activeState.tableId,
    items,
  ]);

  return {
    ...actions,
    items,
    lineCount,
    totalQuantity,
    subtotal,
    tableId: activeState.tableId,
    tableCode: activeState.tableCode,
    tableName: activeState.tableName,
    tableArea: activeState.tableArea,
    orderNote: activeState.orderNote,
    stockIssues,
    hasStockIssues,
    getItemQuantity,
    getItem,
    toOrderDraftPayload,
  };
}
