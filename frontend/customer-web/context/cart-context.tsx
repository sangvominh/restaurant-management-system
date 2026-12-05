"use client";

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

function sanitizeNote(value: unknown, maxLength: number): string {
  if (typeof value !== "string") return "";
  return value.slice(0, maxLength);
}

function sanitizeUuid(value: unknown): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  return UUID_REGEX.test(trimmed) ? trimmed : "";
}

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

export function CartProvider({ children }: { children: ReactNode }) {
  const addItem = useCallback(
    (product: ProductItem, quantity?: number, note?: string): boolean => {
      const maxOrderable = getMaxOrderableQty(product);
      if (maxOrderable <= 0) return false;

      const defaultAdd = getDefaultAddQty(product);
      const addQty =
        quantity !== undefined ? roundQuantity(quantity) : defaultAdd;
      if (addQty <= 0) return false;

      const state = readStoredState();
      const current = state.items;
      const existingIndex = current.findIndex(
        (item) => item.productId === product.id,
      );
      const unitPrice = parseMoney(product.sellingPrice);
      const servingUnit = formatServingUnit(product.unit);
      const cleanedNote =
        note !== undefined ? sanitizeNote(note, MAX_ITEM_NOTE_LENGTH) : undefined;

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

  const setItemQuantity = useCallback((productId: string, nextQuantity: number) => {
    const state = readStoredState();
    const qty = roundQuantity(nextQuantity);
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

  const decrementItem = useCallback((productId: string) => {
    const state = readStoredState();
    const target = state.items.find((item) => item.productId === productId);
    if (!target) return;
    const step = getQuantityStep({
      name: target.unitName,
      symbol: target.unitSymbol,
    });
    const nextQty = roundQuantity(target.quantity - step);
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

  const removeItem = useCallback((productId: string) => {
    const state = readStoredState();
    writeStoredState({
      ...state,
      items: state.items.filter((item) => item.productId !== productId),
    });
  }, []);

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

  const syncWithProducts = useCallback((latestProducts: ProductItem[]) => {
    const state = readStoredState();
    if (state.items.length === 0) return;
    const map = new Map(latestProducts.map((p) => [p.id, p]));
    let changed = false;

    const nextItems = state.items.map((item) => {
      const fresh = map.get(item.productId);
      if (!fresh) {
        if (item.inStock || item.maxQuantity !== 0) {
          changed = true;
          return { ...item, inStock: false, maxQuantity: 0 };
        }
        return item;
      }
      const maxOrderable = getMaxOrderableQty(fresh);
      const nextInStock = fresh.inStock && maxOrderable > 0;
      const nextPrice = parseMoney(fresh.sellingPrice);
      const servingUnit = formatServingUnit(fresh.unit);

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

  const clampItemsToAvailable = useCallback(() => {
    const state = readStoredState();
    const adjusted: CartItem[] = [];
    for (const item of state.items) {
      if (!item.inStock || (item.maxQuantity !== null && item.maxQuantity <= 0)) {
        continue;
      }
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
