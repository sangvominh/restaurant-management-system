"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { EmptyStateCard } from "@/components/ui-states";
import { useSession } from "@/context/session-context";
import { fetchOrderByCode } from "@/lib/api";
import { formatOrderTimestamp, triggerHaptic } from "@/lib/device";
import { cleanCategoryName, formatVnd } from "@/lib/format";
import type { OrderTrackingStatus } from "@/lib/types";

function getStatusPillStyle(status: OrderTrackingStatus): {
  bg: string;
  dot: string;
} {
  switch (status) {
    case "PENDING":
      return {
        bg: "bg-[#FF9500]/14 text-[#A15400]",
        dot: "bg-[#FF9500] animate-pulse",
      };
    case "CONFIRMED":
      return {
        bg: "bg-[#007AFF]/12 text-[#005BB5]",
        dot: "bg-[#007AFF] animate-pulse",
      };
    case "COMPLETED":
      return {
        bg: "bg-[#34C759]/14 text-[#248A3D]",
        dot: "bg-[#34C759]",
      };
    case "REJECTED":
    case "CANCELLED":
      return {
        bg: "bg-danger/10 text-danger",
        dot: "bg-danger",
      };
    default:
      return {
        bg: "bg-black/6 text-muted",
        dot: "bg-muted-soft",
      };
  }
}

export default function OrdersPage() {
  const router = useRouter();
  const { recentOrders, recordOrder } = useSession();
  const [lookupCode, setLookupCode] = useState("");
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // Tự động đồng bộ trạng thái mới nhất cho các đơn đang mở khi vào trang
  useEffect(() => {
    const activeCodes = recentOrders
      .filter(
        (order) =>
          order.trackingStatus === "PENDING" ||
          order.trackingStatus === "CONFIRMED",
      )
      .map((order) => order.code);

    if (activeCodes.length === 0) return;

    const controller = new AbortController();

    async function syncActiveOrders() {
      setRefreshing(true);
      try {
        const results = await Promise.allSettled(
          activeCodes.map((code) => fetchOrderByCode(code, controller.signal)),
        );
        if (controller.signal.aborted) return;
        for (const res of results) {
          if (res.status === "fulfilled") {
            recordOrder(res.value);
          }
        }
      } finally {
        if (!controller.signal.aborted) setRefreshing(false);
      }
    }

    void syncActiveOrders();

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLookup = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalized = lookupCode.trim().toUpperCase();
    if (!normalized) {
      setLookupError("Vui lòng nhập mã đơn (ví dụ: KH-20261203-ABC123).");
      return;
    }
    setLookupError(null);
    triggerHaptic(10);
    router.push(`/orders/${encodeURIComponent(normalized)}`);
  };

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5 px-3.5 pt-4 pb-28 sm:px-6 sm:pt-5 lg:px-8 lg:pb-12">
      <div className="flex items-baseline justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-[-0.02em] text-foreground">
            Đơn của tôi
          </h1>
          <p className="mt-0.5 text-xs text-muted">
            Theo dõi trạng thái các lượt gọi món trong phiên hiện tại.
          </p>
        </div>
        {refreshing ? (
          <span className="text-[11px] font-medium text-[#007AFF]">
            Đang cập nhật...
          </span>
        ) : null}
      </div>

      {/* Tra cứu nhanh theo mã đơn */}
      <form
        onSubmit={handleLookup}
        className="surface-card space-y-2.5 rounded-[24px] p-4"
      >
        <label
          htmlFor="order-code-lookup"
          className="block text-xs font-semibold text-foreground"
        >
          Tra cứu theo mã đơn
        </label>
        <div className="flex gap-2">
          <Input
            id="order-code-lookup"
            type="text"
            value={lookupCode}
            onChange={(e) => {
              setLookupCode(e.target.value);
              if (lookupError) setLookupError(null);
            }}
            placeholder="Nhập mã đơn (VD: KH-...)"
            className="h-10.5 flex-1 rounded-2xl border border-black/10 bg-white/80 px-3.5 text-foreground uppercase placeholder:normal-case placeholder:text-muted-soft focus:border-brand focus:bg-white focus:outline-none sm:text-sm"
          />
          <Button
            type="submit"
            className="primary-action press-feedback inline-flex h-10.5 shrink-0 items-center justify-center rounded-2xl px-4 text-xs font-semibold text-white sm:text-sm"
          >
            Xem đơn
          </Button>
        </div>
        {lookupError ? (
          <p className="text-xs font-medium text-danger">{lookupError}</p>
        ) : null}
      </form>

      {/* Danh sách đơn trong phiên */}
      {recentOrders.length === 0 ? (
        <EmptyStateCard
          title="Chưa có đơn đặt món nào"
          description="Các đơn bạn gửi từ thiết bị này sẽ xuất hiện tại đây để theo dõi tiến trình phục vụ theo thời gian thực."
          actionLabel="Chọn món ngay"
          actionHref="/"
        />
      ) : (
        <section aria-label="Danh sách đơn đã gửi" className="surface-card divide-y divide-neutral-100 overflow-hidden rounded-panel">
          {recentOrders.map((order) => {
            const style = getStatusPillStyle(order.trackingStatus);
            const tableText = order.tableName
              ? cleanCategoryName(order.tableName) || order.tableName
              : "Mang đi";

            return (
              <Link
                key={order.code}
                href={`/orders/${encodeURIComponent(order.code)}`}
                onClick={() => triggerHaptic(8)}
                className="press-feedback block p-4 hover:bg-neutral-50"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold tracking-tight text-foreground">
                    {order.code}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${style.bg}`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
                    {order.trackingLabel}
                  </span>
                </div>

                <div className="mt-2.5 flex items-baseline justify-between gap-2 text-xs text-muted">
                  <span>
                    {order.orderType === "DINE_IN"
                      ? `Bàn ${tableText.replace(/^bàn\s+/i, "")}`
                      : "Mang đi"}{" "}
                    · {order.itemCount} món ·{" "}
                    {formatOrderTimestamp(order.createdAt)}
                  </span>
                  <strong className="text-[15px] font-bold tabular-nums text-foreground">
                    {formatVnd(order.total)}
                  </strong>
                </div>
              </Link>
            );
          })}
        </section>
      )}
    </div>
  );
}
