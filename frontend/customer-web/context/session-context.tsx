"use client";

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

function writeStoredSessionMeta(meta: StoredSessionMeta) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(meta));
  } catch {
    // Ignore storage quota errors
  }
}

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

export function SessionProvider({ children }: { children: ReactNode }) {
  const { tableId, tableCode, setDiningTable } = useCart();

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

  // Hydrate client environment + stored session + tracked orders on mount
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDevice(detectDeviceEnvironment());
      setMeta(readStoredSessionMeta());
      setRecentOrders(readStoredOrders());
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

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

  const recordOrder = useCallback((order: CustomerOrder) => {
    const summary = toOrderSummary(order);
    setRecentOrders((prev) => {
      const filtered = prev.filter((item) => item.code !== summary.code);
      const next = [summary, ...filtered].slice(0, MAX_TRACKED_ORDERS);
      writeStoredOrders(next);
      return next;
    });
  }, []);

  const removeTrackedOrder = useCallback((code: string) => {
    const normalized = code.trim().toUpperCase();
    setRecentOrders((prev) => {
      const next = prev.filter((item) => item.code !== normalized);
      writeStoredOrders(next);
      return next;
    });
  }, []);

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

  useEffect(() => {
    if (!targetCodeToResolve) return;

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

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) {
    throw new Error("useSession cần được đặt bên trong SessionProvider");
  }
  return ctx;
}
