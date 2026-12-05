"use client";

/**
 * FILE: session-context.tsx
 * VAI TRÒ: Quản lý phiên truy cập của khách hàng (nhận diện thiết bị, tự động bắt mã bàn QR từ URL, lưu lịch sử 20 đơn đặt gần nhất vào localStorage).
 * LUỒNG NGHIỆP VỤ: Dùng chung toàn app web; liên kết với CartContext (gắn bàn tự động), gọi fetchDiningTable (lib/api.ts) và cung cấp SessionProvider, useSession().
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useSearchParams } from "next/navigation";
import { useCart } from "@/context/cart-context";
import { fetchDiningTable } from "@/lib/api";
import { DEFAULT_DEVICE_ENV, detectDeviceEnvironment } from "@/lib/device";
import type {
  CustomerOrder,
  DeviceEnvironmentInfo,
  TableEntrySource,
  TrackedOrderSummary,
  VisitSessionInfo,
} from "@/lib/types";

const SESSION_STORAGE_KEY = "rms_customer_visit_session_v1";
const ORDERS_STORAGE_KEY = "rms_customer_recent_orders_v1";
const MAX_TRACKED_ORDERS = 20;

interface StoredSessionMeta {
  enteredAt: string;
  tableScannedAt: string | null;
  entrySource: TableEntrySource;
  tableVerified: boolean;
  tableVerificationError: string | null;
}

/**
 * Đọc metadata phiên truy cập (thời điểm vào, nguồn QR/thủ công/mang đi, trạng thái xác thực bàn) từ localStorage.
 */
function readStoredSessionMeta(): StoredSessionMeta {
  const nowIso = new Date().toISOString();
  if (typeof window === "undefined") {
    return {
      enteredAt: nowIso,
      tableScannedAt: null,
      entrySource: "takeaway",
      tableVerified: false,
      tableVerificationError: null,
    };
  }
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) {
      const fresh: StoredSessionMeta = {
        enteredAt: nowIso,
        tableScannedAt: null,
        entrySource: "takeaway",
        tableVerified: false,
        tableVerificationError: null,
      };
      window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(fresh));
      return fresh;
    }
    const parsed = JSON.parse(raw) as Partial<StoredSessionMeta>;
    return {
      enteredAt:
        typeof parsed.enteredAt === "string" && parsed.enteredAt
          ? parsed.enteredAt
          : nowIso,
      tableScannedAt:
        typeof parsed.tableScannedAt === "string" ? parsed.tableScannedAt : null,
      entrySource:
        parsed.entrySource === "qr" ||
        parsed.entrySource === "manual" ||
        parsed.entrySource === "takeaway"
          ? parsed.entrySource
          : "takeaway",
      tableVerified: Boolean(parsed.tableVerified),
      tableVerificationError:
        typeof parsed.tableVerificationError === "string"
          ? parsed.tableVerificationError
          : null,
    };
  } catch {
    return {
      enteredAt: nowIso,
      tableScannedAt: null,
      entrySource: "takeaway",
      tableVerified: false,
      tableVerificationError: null,
    };
  }
}

/**
 * Lưu metadata phiên truy cập xuống localStorage.
 */
function writeStoredSessionMeta(meta: StoredSessionMeta) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(meta));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Đọc danh sách tóm tắt các đơn hàng gần đây (tối đa 20 đơn) từ localStorage.
 */
function readStoredOrders(): TrackedOrderSummary[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(ORDERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is TrackedOrderSummary =>
          Boolean(item) &&
          typeof item === "object" &&
          typeof item.code === "string" &&
          item.code.trim().length > 0,
      )
      .slice(0, MAX_TRACKED_ORDERS);
  } catch {
    return [];
  }
}

/**
 * Ghi danh sách đơn hàng gần đây xuống localStorage.
 */
function writeStoredOrders(orders: TrackedOrderSummary[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      ORDERS_STORAGE_KEY,
      JSON.stringify(orders.slice(0, MAX_TRACKED_ORDERS)),
    );
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Chuyển đổi đối tượng đơn hàng đầy đủ từ API sang bản tóm tắt gọn để lưu lịch sử phiên.
 */
function toOrderSummary(order: CustomerOrder): TrackedOrderSummary {
  return {
    code: order.code,
    createdAt: order.createdAt,
    tableName: order.table?.name ?? null,
    orderType: order.orderType,
    total: String(order.total),
    itemCount: order.lines.length,
    trackingStatus: order.trackingStatus,
    trackingLabel: order.trackingLabel,
  };
}

export interface SessionContextValue {
  session: VisitSessionInfo;
  isResolvingQrTable: boolean;
  recentOrders: TrackedOrderSummary[];
  activeOrderCount: number;
  markTableSelected: (options: {
    source: TableEntrySource;
    verified: boolean;
    error?: string | null;
  }) => void;
  recordOrder: (order: CustomerOrder) => void;
  removeTrackedOrder: (code: string) => void;
}

const SessionContext = createContext<SessionContextValue | null>(null);

/**
 * Provider quản lý phiên truy cập khách hàng, tự động kích hoạt QrTableAutoCapture để bắt mã bàn từ URL.
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  // Gọi useCart (context/cart-context.tsx) để đọc bàn hiện tại và truyền hàm setDiningTable cho bộ bắt mã QR
  const { tableId, tableCode, setDiningTable } = useCart();

  // State lưu thông tin thiết bị (OS/trình duyệt), metadata phiên vào quán, danh sách 20 đơn gần đây và cờ đang xác thực QR
  const [device, setDevice] = useState<DeviceEnvironmentInfo>(DEFAULT_DEVICE_ENV);
  const [meta, setMeta] = useState<StoredSessionMeta>(() => ({
    enteredAt: "",
    tableScannedAt: null,
    entrySource: "takeaway",
    tableVerified: false,
    tableVerificationError: null,
  }));
  const [recentOrders, setRecentOrders] = useState<TrackedOrderSummary[]>([]);
  const [isResolvingQrTable, setIsResolvingQrTable] = useState(false);

  // Sau khi render phía trình duyệt (mount): gọi detectDeviceEnvironment (lib/device.ts) và khôi phục phiên + lịch sử đơn từ localStorage
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDevice(detectDeviceEnvironment());
      setMeta(readStoredSessionMeta());
      setRecentOrders(readStoredOrders());
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  // Hàm nội bộ cập nhật metadata phiên đồng thời ghi bền vững xuống localStorage qua writeStoredSessionMeta
  const updateMeta = useCallback(
    (updater: (prev: StoredSessionMeta) => StoredSessionMeta) => {
      setMeta((prev) => {
        const base = prev.enteredAt ? prev : readStoredSessionMeta();
        const next = updater(base);
        writeStoredSessionMeta(next);
        return next;
      });
    },
    [],
  );

  // Đánh dấu nguồn chọn bàn (quét QR / chọn tay / mang đi), kết quả xác thực với server và thời điểm chọn
  const markTableSelected = useCallback(
    (options: {
      source: TableEntrySource;
      verified: boolean;
      error?: string | null;
    }) => {
      const nowIso = new Date().toISOString();
      updateMeta((prev) => ({
        enteredAt: prev.enteredAt || nowIso,
        tableScannedAt:
          options.source === "takeaway" ? null : nowIso,
        entrySource: options.source,
        tableVerified: options.verified,
        tableVerificationError: options.error ?? null,
      }));
    },
    [updateMeta],
  );

  // Ghi nhận hoặc cập nhật 1 đơn hàng vào đầu danh sách đơn gần đây của thiết bị (giữ tối đa MAX_TRACKED_ORDERS = 20 đơn)
  const recordOrder = useCallback((order: CustomerOrder) => {
    const summary = toOrderSummary(order);
    setRecentOrders((prev) => {
      // Lọc bỏ bản ghi cũ cùng mã đơn rồi đưa bản mới nhất lên đầu mảng
      const filtered = prev.filter((item) => item.code !== summary.code);
      const next = [summary, ...filtered].slice(0, MAX_TRACKED_ORDERS);
      writeStoredOrders(next);
      return next;
    });
  }, []);

  // Xóa 1 mã đơn cụ thể khỏi lịch sử theo dõi trên thiết bị
  const removeTrackedOrder = useCallback((code: string) => {
    const normalized = code.trim().toUpperCase();
    setRecentOrders((prev) => {
      const next = prev.filter((item) => item.code !== normalized);
      writeStoredOrders(next);
      return next;
    });
  }, []);

  // Đếm số lượng đơn hàng đang hoạt động (chờ xác nhận PENDING hoặc đang phục vụ CONFIRMED) để hiện badge thông báo
  const activeOrderCount = useMemo(
    () =>
      recentOrders.filter(
        (order) =>
          order.trackingStatus === "PENDING" ||
          order.trackingStatus === "CONFIRMED",
      ).length,
    [recentOrders],
  );

  const session = useMemo<VisitSessionInfo>(
    () => ({
      ...meta,
      device,
    }),
    [meta, device],
  );

  const value = useMemo<SessionContextValue>(
    () => ({
      session,
      isResolvingQrTable,
      recentOrders,
      activeOrderCount,
      markTableSelected,
      recordOrder,
      removeTrackedOrder,
    }),
    [
      session,
      isResolvingQrTable,
      recentOrders,
      activeOrderCount,
      markTableSelected,
      recordOrder,
      removeTrackedOrder,
    ],
  );

  return (
    <SessionContext.Provider value={value}>
      <QrTableAutoCapture
        tableId={tableId}
        tableCode={tableCode}
        setDiningTable={setDiningTable}
        markTableSelected={markTableSelected}
        setIsResolvingQrTable={setIsResolvingQrTable}
      />
      {children}
    </SessionContext.Provider>
  );
}

/**
 * Component con đọc query string URL khi khách quét mã QR bàn (`?table=`, `?tableCode=`, `?t=`, `?ban=`).
 * Được đặt trong Suspense ở RootLayout để tương thích Next.js 16 Cache Components.
 */
function QrTableAutoCapture({
  tableId,
  tableCode,
  setDiningTable,
  markTableSelected,
  setIsResolvingQrTable,
}: {
  tableId: string;
  tableCode: string;
  setDiningTable: ReturnType<typeof useCart>["setDiningTable"];
  markTableSelected: SessionContextValue["markTableSelected"];
  setIsResolvingQrTable: (loading: boolean) => void;
}) {
  const searchParams = useSearchParams();
  const lastResolvedRef = useRef<string>("");

  const urlTableParam = (
    searchParams.get("table") ||
    searchParams.get("tableCode") ||
    searchParams.get("t") ||
    searchParams.get("ban") ||
    ""
  ).trim();

  const targetCodeToResolve =
    urlTableParam || (!tableId && tableCode ? tableCode : "");

  // Tự động gọi fetchDiningTable (lib/api.ts) xác thực mã bàn khi phát hiện tham số QR trên URL hoặc bàn cũ chưa có UUID
  useEffect(() => {
    if (!targetCodeToResolve) return;

    // Tránh gọi lại API lặp vô ích nếu đúng mã bàn đó đã được xác thực thành công trước đó
    const resolveKey = `${urlTableParam ? "qr" : "saved"}::${targetCodeToResolve.toLowerCase()}`;
    if (
      urlTableParam &&
      tableCode.toLowerCase() === urlTableParam.toLowerCase() &&
      tableId &&
      lastResolvedRef.current === resolveKey
    ) {
      return;
    }

    const controller = new AbortController();
    setIsResolvingQrTable(true);

    // Gọi fetchDiningTable (lib/api.ts) lấy thông tin bàn từ server rồi cập nhật vào CartContext (setDiningTable) và SessionContext (markTableSelected)
    fetchDiningTable(targetCodeToResolve, controller.signal)
      .then(({ table, verified, error }) => {
        if (controller.signal.aborted) return;
        lastResolvedRef.current = resolveKey;
        if (table.code) {
          setDiningTable(table);
        }
        markTableSelected({
          source: urlTableParam ? "qr" : "manual",
          verified,
          error,
        });
      })
      .catch(() => {
        // Ignore AbortError
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsResolvingQrTable(false);
        }
      });

    return () => controller.abort();
  }, [
    targetCodeToResolve,
    urlTableParam,
    tableCode,
    tableId,
    setDiningTable,
    markTableSelected,
    setIsResolvingQrTable,
  ]);

  return null;
}

/**
 * Hook useSession: lấy thông tin phiên truy cập, danh sách đơn gần đây và các hàm cập nhật trạng thái bàn/đơn.
 */
export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) {
    throw new Error("useSession cần được đặt bên trong SessionProvider");
  }
  return ctx;
}
