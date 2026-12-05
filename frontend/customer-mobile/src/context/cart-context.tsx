/**
 * FILE: cart-context.tsx
 * VAI TRÒ: Quản lý toàn bộ trạng thái giỏ hàng trên mobile (món đã chọn, bàn ăn, ghi chú, kiểm tra tồn kho) và lưu bền vững xuống AsyncStorage theo hàng đợi tuần tự.
 * LUỒNG NGHIỆP VỤ: Lõi dùng chung cho Thực đơn, Chi tiết món, Giỏ hàng, Checkout và Tài khoản; sử dụng utils/cart-storage.ts và cung cấp CartProvider, useCart().
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
/**
 * FILE: cart-context.tsx
 * VAI TRÒ: Quản lý toàn bộ trạng thái giỏ hàng trên mobile (món đã chọn, bàn ăn, ghi chú, kiểm tra tồn kho) và lưu bền vững xuống AsyncStorage theo hàng đợi tuần tự.
 * LUỒNG NGHIỆP VỤ: Lõi dùng chung cho Thực đơn, Chi tiết món, Giỏ hàng, Checkout và Tài khoản; sử dụng utils/cart-storage.ts và cung cấp CartProvider, useCart().
 */

import { ActivityIndicator, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
/**
 * FILE: cart-context.tsx
 * VAI TRÒ: Quản lý toàn bộ trạng thái giỏ hàng trên mobile (món đã chọn, bàn ăn, ghi chú, kiểm tra tồn kho) và lưu bền vững xuống AsyncStorage theo hàng đợi tuần tự.
 * LUỒNG NGHIỆP VỤ: Lõi dùng chung cho Thực đơn, Chi tiết món, Giỏ hàng, Checkout và Tài khoản; sử dụng utils/cart-storage.ts và cung cấp CartProvider, useCart().
 */

import { createWriteQueue, decodeCart } from '@/utils/cart-storage';

import type {
  AddToCartResult,
  CartItem,
  CartStockIssue,
  DiningTableInfo,
  MenuProduct,
  OrderDraftPayload,
} from '@/types/menu';
/**
 * FILE: cart-context.tsx
 * VAI TRÒ: Quản lý toàn bộ trạng thái giỏ hàng trên mobile (món đã chọn, bàn ăn, ghi chú, kiểm tra tồn kho) và lưu bền vững xuống AsyncStorage theo hàng đợi tuần tự.
 * LUỒNG NGHIỆP VỤ: Lõi dùng chung cho Thực đơn, Chi tiết món, Giỏ hàng, Checkout và Tài khoản; sử dụng utils/cart-storage.ts và cung cấp CartProvider, useCart().
 */

import {
  MAX_CART_LINES,
  MAX_ITEM_NOTE_LENGTH,
  MAX_ORDER_NOTE_LENGTH,
  calculateLineTotal,
  clampQuantityToAvailable,
  cleanDisplayLabel,
  formatQuantity,
  getDefaultAddQuantity,
  getQuantityStep,
  parseDecimal,
  roundQuantity,
} from '@/utils/format';

const STORAGE_KEY = 'rms_customer_mobile_cart_v1';

interface PersistedCartState {
  items: CartItem[];
  selectedTable: DiningTableInfo | null;
  orderNote: string;
}

/**
 * Chuẩn hóa tên và khu vực bàn ăn trước khi lưu vào trạng thái giỏ hàng.
 */
function normalizeDiningTable(table: DiningTableInfo | null | undefined): DiningTableInfo | null {
  if (!table) {
    return null;
  }
  return {
    ...table,
    name: cleanDisplayLabel(table.name) || table.code,
    area: cleanDisplayLabel(table.area),
  };
}

/**
 * Đọc và giải mã giỏ hàng đã lưu từ AsyncStorage khi khởi động ứng dụng.
 */
async function readPersistedCart(): Promise<PersistedCartState | null> {
  try {
    const parsed = decodeCart(await AsyncStorage.getItem(STORAGE_KEY));
    if (!parsed) return null;
    return {
      items: Array.isArray(parsed.items) ? parsed.items : [],
      selectedTable: normalizeDiningTable(parsed.selectedTable),
      orderNote: typeof parsed.orderNote === 'string' ? parsed.orderNote : '',
    };
  } catch {
    return null;
  }
}

const enqueueCartWrite = createWriteQueue(value => AsyncStorage.setItem(STORAGE_KEY, value));

function sanitizeNote(note: string | undefined, maxLength: number): string {
  if (!note) {
    return '';
  }
  return note.slice(0, maxLength);
}

/**
 * Đánh giá toàn bộ món trong giỏ để tìm các món hết hàng (OUT_OF_STOCK) hoặc vượt tồn kho (EXCEEDS_AVAILABLE).
 */
function evaluateStockIssues(items: CartItem[]): CartStockIssue[] {
  const issues: CartStockIssue[] = [];
  for (const item of items) {
    const availableQty = roundQuantity(parseDecimal(item.available));
    if (!item.inStock || availableQty <= 0) {
      issues.push({
        productId: item.productId,
        productName: item.name,
        unitSymbol: item.unitSymbol,
        requestedQuantity: item.quantity,
        availableQuantity: 0,
        reason: 'OUT_OF_STOCK',
      });
    } else if (item.quantity > availableQty) {
      issues.push({
        productId: item.productId,
        productName: item.name,
        unitSymbol: item.unitSymbol,
        requestedQuantity: item.quantity,
        availableQuantity: availableQty,
        reason: 'EXCEEDS_AVAILABLE',
      });
    }
  }
  return issues;
}

export interface CartContextValue {
  items: CartItem[];
  selectedTable: DiningTableInfo | null;
  orderNote: string;
  isHydrated: boolean;
  lineCount: number;
  totalQuantity: number;
  subtotal: number;
  stockIssues: CartStockIssue[];
  hasStockIssues: boolean;
  getItem: (productId: string) => CartItem | undefined;
  getItemQuantity: (productId: string) => number;
  addItem: (product: MenuProduct, quantity?: number, note?: string) => AddToCartResult;
  setItemQuantity: (productId: string, quantity: number) => void;
  incrementItem: (productId: string) => AddToCartResult;
  decrementItem: (productId: string) => void;
  setItemNote: (productId: string, note: string) => void;
  removeItem: (productId: string) => void;
  clearCart: (options?: { clearTable?: boolean }) => void;
  setSelectedTable: (table: DiningTableInfo | null) => void;
  setOrderNote: (note: string) => void;
  syncWithMenuProducts: (latestProducts: MenuProduct[]) => CartStockIssue[];
  clampItemsToAvailable: () => void;
  toOrderDraftPayload: () => OrderDraftPayload;
}

const CartContext = createContext<CartContextValue | null>(null);

/**
 * Provider bọc ứng dụng mobile: khôi phục giỏ hàng từ AsyncStorage, tự động lưu mỗi khi thay đổi và cung cấp các thao tác giỏ hàng.
 */
export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [selectedTable, setSelectedTableState] = useState<DiningTableInfo | null>(null);
  const [orderNote, setOrderNoteState] = useState<string>('');
  const [isHydrated, setIsHydrated] = useState(false);

  // Bước 1: Khôi phục dữ liệu giỏ hàng từ bộ nhớ thiết bị ngay khi app khởi chạy
  useEffect(() => {
    let cancelled = false;
    void readPersistedCart().then(restored => {
      if (cancelled) {
        return;
      }
      if (restored) {
        setItems(restored.items);
        setSelectedTableState(restored.selectedTable);
        setOrderNoteState(restored.orderNote);
      }
      setIsHydrated(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Bước 2: Mỗi khi giỏ hàng thay đổi sau khi đã hydrate, đẩy vào hàng đợi ghi tuần tự xuống AsyncStorage
  useEffect(() => {
    if (!isHydrated) {
      return;
    }
    void enqueueCartWrite(JSON.stringify({ items, selectedTable, orderNote })).catch(() => {
      console.warn('Không lưu được giỏ hàng trên thiết bị.');
    });
  }, [items, selectedTable, orderNote, isHydrated]);

  const getItem = useCallback(
    (productId: string) => items.find(item => item.productId === productId),
    [items],
  );

  const getItemQuantity = useCallback(
    (productId: string) => items.find(item => item.productId === productId)?.quantity ?? 0,
    [items],
  );

  // Thêm món vào giỏ (hoặc cộng dồn nếu đã có), tự kiểm tra tồn kho và giới hạn tối đa MAX_CART_LINES món
  const addItem = useCallback(
    (product: MenuProduct, requestedQuantity?: number, note?: string): AddToCartResult => {
      // Bước 1: Gọi parseDecimal và roundQuantity (utils/format.ts) kiểm tra tồn kho khả dụng; nếu hết hàng thì trả về thất bại
      const maxAvailable = roundQuantity(parseDecimal(product.available));
      if (!product.inStock || maxAvailable <= 0) {
        return {
          ok: false,
          addedQuantity: 0,
          newQuantity: 0,
          cappedByStock: true,
          message: `Món ${product.name} hiện tạm hết tại quầy`,
        };
      }

      // Bước 2: Xác định số lượng cần thêm (dùng requestedQuantity hoặc mặc định từ getDefaultAddQuantity trong utils/format.ts)
      const desiredDelta =
        requestedQuantity !== undefined
          ? roundQuantity(requestedQuantity)
          : getDefaultAddQuantity(product.unit.symbol, product.available);

      if (desiredDelta <= 0) {
        return {
          ok: false,
          addedQuantity: 0,
          newQuantity: 0,
          cappedByStock: false,
          message: 'Số lượng thêm vào giỏ phải lớn hơn 0',
        };
      }

      // Bước 3: Kiểm tra xem món đã có trong giỏ chưa; nếu là món mới và giỏ đã đầy MAX_CART_LINES thì từ chối
      const existing = items.find(i => i.productId === product.id);
      if (!existing && items.length >= MAX_CART_LINES) {
        return {
          ok: false,
          addedQuantity: 0,
          newQuantity: 0,
          cappedByStock: false,
          message: `Giỏ hàng tối đa ${MAX_CART_LINES} món khác nhau trong một lần đặt`,
        };
      }

      // Bước 4: Cộng dồn số lượng mới và giới hạn bằng clampQuantityToAvailable (utils/format.ts) để không vượt tồn kho
      const currentQty = existing?.quantity ?? 0;
      const targetQty = roundQuantity(currentQty + desiredDelta);
      const nextQty = clampQuantityToAvailable(targetQty, maxAvailable);
      const addedQty = roundQuantity(nextQty - currentQty);
      const capped = nextQty < targetQty;

      // Nếu không thể thêm thêm chút nào nữa (đã chạm trần tồn kho) thì trả về thông báo giới hạn
      if (addedQty <= 0) {
        return {
          ok: false,
          addedQuantity: 0,
          newQuantity: currentQty,
          cappedByStock: true,
          message: `Chỉ còn tối đa ${formatQuantity(maxAvailable)} ${product.unit.symbol} tại quầy`,
        };
      }

      const cleanedNote =
        note !== undefined ? sanitizeNote(note.trim(), MAX_ITEM_NOTE_LENGTH) : undefined;

      // Bước 5: Cập nhật mảng items (sửa tại chỗ nếu đã có, hoặc thêm phần tử mới vào cuối mảng)
      setItems(prev => {
        const index = prev.findIndex(i => i.productId === product.id);
        if (index >= 0) {
          const updated = [...prev];
          const target = updated[index];
          updated[index] = {
            ...target,
            name: product.name,
            description: product.description,
            imageUrl: product.imageUrl,
            unitPrice: product.sellingPrice,
            unitSymbol: product.unit.symbol,
            unitName: product.unit.name,
            categoryId: product.category.id,
            categoryName: product.category.name,
            available: product.available,
            inStock: product.inStock,
            quantity: nextQty,
            note: cleanedNote !== undefined ? cleanedNote : target.note,
          };
          return updated;
        }

        return [
          ...prev,
          {
            productId: product.id,
            code: product.code,
            name: product.name,
            description: product.description,
            imageUrl: product.imageUrl,
            unitPrice: product.sellingPrice,
            unitSymbol: product.unit.symbol,
            unitName: product.unit.name,
            categoryId: product.category.id,
            categoryName: product.category.name,
            available: product.available,
            inStock: product.inStock,
            quantity: nextQty,
            note: cleanedNote ?? '',
          },
        ];
      });

      return {
        ok: true,
        addedQuantity: addedQty,
        newQuantity: nextQty,
        cappedByStock: capped,
        message: capped
          ? `Đã điều chỉnh về mức tối đa còn tại quầy (${formatQuantity(maxAvailable)} ${product.unit.symbol})`
          : undefined,
      };
    },
    [items],
  );

  const setItemQuantity = useCallback((productId: string, quantity: number) => {
    const rounded = roundQuantity(quantity);
    if (rounded <= 0) {
      setItems(prev => prev.filter(item => item.productId !== productId));
      return;
    }

    setItems(prev =>
      prev.flatMap(item => {
        if (item.productId !== productId) {
          return [item];
        }
        const maxAvailable = roundQuantity(parseDecimal(item.available));
        if (maxAvailable <= 0) {
          return [];
        }
        const clamped = clampQuantityToAvailable(rounded, maxAvailable);
        return clamped > 0 ? [{ ...item, quantity: clamped }] : [];
      }),
    );
  }, []);

  const incrementItem = useCallback(
    (productId: string): AddToCartResult => {
      const existing = items.find(i => i.productId === productId);
      if (!existing) {
        return { ok: false, addedQuantity: 0, newQuantity: 0, cappedByStock: false };
      }

      const maxAvailable = roundQuantity(parseDecimal(existing.available));
      const step = getQuantityStep(existing.unitSymbol);
      const targetQty = roundQuantity(existing.quantity + step);
      const nextQty = clampQuantityToAvailable(targetQty, maxAvailable);
      const addedQty = roundQuantity(nextQty - existing.quantity);

      if (addedQty <= 0) {
        return {
          ok: false,
          addedQuantity: 0,
          newQuantity: existing.quantity,
          cappedByStock: true,
          message: `Chỉ còn tối đa ${formatQuantity(maxAvailable)} ${existing.unitSymbol} tại quầy`,
        };
      }

      setItems(prev =>
        prev.map(item =>
          item.productId === productId ? { ...item, quantity: nextQty } : item,
        ),
      );

      return {
        ok: true,
        addedQuantity: addedQty,
        newQuantity: nextQty,
        cappedByStock: nextQty < targetQty,
      };
    },
    [items],
  );

  const decrementItem = useCallback((productId: string) => {
    setItems(prev =>
      prev.flatMap(item => {
        if (item.productId !== productId) {
          return [item];
        }
        const step = getQuantityStep(item.unitSymbol);
        const nextQty = roundQuantity(item.quantity - step);
        return nextQty > 0 ? [{ ...item, quantity: nextQty }] : [];
      }),
    );
  }, []);

  const setItemNote = useCallback((productId: string, note: string) => {
    const cleaned = sanitizeNote(note, MAX_ITEM_NOTE_LENGTH);
    setItems(prev =>
      prev.map(item =>
        item.productId === productId ? { ...item, note: cleaned } : item,
      ),
    );
  }, []);

  const removeItem = useCallback((productId: string) => {
    setItems(prev => prev.filter(item => item.productId !== productId));
  }, []);

  const clearCart = useCallback((options?: { clearTable?: boolean }) => {
    setItems([]);
    setOrderNoteState('');
    if (options?.clearTable) {
      setSelectedTableState(null);
    }
  }, []);

  const setSelectedTable = useCallback((table: DiningTableInfo | null) => {
    setSelectedTableState(normalizeDiningTable(table));
  }, []);

  const setOrderNote = useCallback((note: string) => {
    setOrderNoteState(sanitizeNote(note, MAX_ORDER_NOTE_LENGTH));
  }, []);

  // Đồng bộ giá, tên, đơn vị và tồn kho mới nhất từ API thực đơn vào giỏ hàng; trả về danh sách cảnh báo tồn kho (nếu có)
  const syncWithMenuProducts = useCallback(
    (latestProducts: MenuProduct[]): CartStockIssue[] => {
      // Tạo Map tra cứu nhanh theo ID món ăn (O(1))
      const productMap = new Map(latestProducts.map(p => [p.id, p]));
      const detectedIssues: CartStockIssue[] = [];

      // Bước 1: Duyệt từng món đang có trong giỏ để phát hiện món ngừng bán (UNAVAILABLE), hết hàng (OUT_OF_STOCK) hoặc vượt tồn (EXCEEDS_AVAILABLE)
      for (const currentItem of items) {
        const latest = productMap.get(currentItem.productId);
        // Nhánh 1: Món không còn trong thực đơn trả về từ server
        if (!latest) {
          detectedIssues.push({
            productId: currentItem.productId,
            productName: currentItem.name,
            unitSymbol: currentItem.unitSymbol,
            requestedQuantity: currentItem.quantity,
            availableQuantity: 0,
            reason: 'UNAVAILABLE',
          });
          continue;
        }

        // Nhánh 2: Món đã hết hàng hoặc số lượng đặt lớn hơn lượng còn tại quầy
        const availableQty = roundQuantity(parseDecimal(latest.available));
        if (!latest.inStock || availableQty <= 0) {
          detectedIssues.push({
            productId: currentItem.productId,
            productName: latest.name,
            unitSymbol: latest.unit.symbol,
            requestedQuantity: currentItem.quantity,
            availableQuantity: 0,
            reason: 'OUT_OF_STOCK',
          });
        } else if (currentItem.quantity > availableQty) {
          detectedIssues.push({
            productId: currentItem.productId,
            productName: latest.name,
            unitSymbol: latest.unit.symbol,
            requestedQuantity: currentItem.quantity,
            availableQuantity: availableQty,
            reason: 'EXCEEDS_AVAILABLE',
          });
        }
      }

      // Bước 2: Cập nhật giá bán, tồn kho, tên, ảnh mới nhất từ server vào từng món trong state items
      setItems(prev =>
        prev.map(item => {
          const latest = productMap.get(item.productId);
          if (!latest) {
            return { ...item, available: '0', inStock: false };
          }
          return {
            ...item,
            name: latest.name,
            description: latest.description,
            imageUrl: latest.imageUrl,
            unitPrice: latest.sellingPrice,
            unitSymbol: latest.unit.symbol,
            unitName: latest.unit.name,
            categoryId: latest.category.id,
            categoryName: latest.category.name,
            available: latest.available,
            inStock: latest.inStock,
          };
        }),
      );

      return detectedIssues;
    },
    [items],
  );

  // Tự động cắt giảm số lượng hoặc loại bỏ món hết hàng để giỏ hàng khớp với tồn kho thực tế
  const clampItemsToAvailable = useCallback(() => {
    setItems(prev =>
      prev.flatMap(item => {
        const availableQty = roundQuantity(parseDecimal(item.available));
        if (!item.inStock || availableQty <= 0) {
          return [];
        }
        const nextQty = clampQuantityToAvailable(item.quantity, availableQty);
        return nextQty > 0 ? [{ ...item, quantity: nextQty }] : [];
      }),
    );
  }, []);

  // Đóng gói giỏ hàng thành payload OrderDraftPayload để gửi lên API POST /api/public/orders
  const toOrderDraftPayload = useCallback((): OrderDraftPayload => {
    const trimmedOrderNote = orderNote.trim();
    const validTableUuid =
      selectedTable &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        selectedTable.id,
      )
        ? selectedTable.id
        : undefined;
    return {
      ...(selectedTable
        ? {
            ...(validTableUuid ? { tableId: validTableUuid } : {}),
            tableCode: selectedTable.code,
          }
        : {}),
      ...(trimmedOrderNote ? { note: trimmedOrderNote } : {}),
      items: items.map(item => {
        const trimmedLineNote = item.note.trim();
        return {
          productId: item.productId,
          quantity: roundQuantity(item.quantity),
          ...(trimmedLineNote ? { note: trimmedLineNote } : {}),
        };
      }),
    };
  }, [items, orderNote, selectedTable]);

  const lineCount = items.length;
  const totalQuantity = useMemo(
    () => roundQuantity(items.reduce((sum, item) => sum + item.quantity, 0)),
    [items],
  );
  const subtotal = useMemo(
    () =>
      Math.round(
        (items.reduce(
          (sum, item) => sum + calculateLineTotal(item.unitPrice, item.quantity),
          0,
        ) +
          Number.EPSILON) *
          100,
      ) / 100,
    [items],
  );
  const stockIssues = useMemo(() => evaluateStockIssues(items), [items]);
  const hasStockIssues = stockIssues.length > 0;

  const value = useMemo<CartContextValue>(
    () => ({
      items,
      selectedTable,
      orderNote,
      isHydrated,
      lineCount,
      totalQuantity,
      subtotal,
      stockIssues,
      hasStockIssues,
      getItem,
      getItemQuantity,
      addItem,
      setItemQuantity,
      incrementItem,
      decrementItem,
      setItemNote,
      removeItem,
      clearCart,
      setSelectedTable,
      setOrderNote,
      syncWithMenuProducts,
      clampItemsToAvailable,
      toOrderDraftPayload,
    }),
    [
      items,
      selectedTable,
      orderNote,
      isHydrated,
      lineCount,
      totalQuantity,
      subtotal,
      stockIssues,
      hasStockIssues,
      getItem,
      getItemQuantity,
      addItem,
      setItemQuantity,
      incrementItem,
      decrementItem,
      setItemNote,
      removeItem,
      clearCart,
      setSelectedTable,
      setOrderNote,
      syncWithMenuProducts,
      clampItemsToAvailable,
      toOrderDraftPayload,
    ],
  );

  return <CartContext.Provider value={value}>{isHydrated ? children : (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <ActivityIndicator accessibilityLabel="Đang khôi phục giỏ hàng" />
    </View>
  )}</CartContext.Provider>;
}

/**
 * Hook useCart: lấy trạng thái giỏ hàng và toàn bộ hàm thao tác giỏ hàng trong các màn hình mobile.
 */
export function useCart(): CartContextValue {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error('useCart phải được sử dụng bên trong CartProvider');
  }
  return context;
}
