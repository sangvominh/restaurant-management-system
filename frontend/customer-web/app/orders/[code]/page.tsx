"use client";

/**
 * FILE: orders/[code]/page.tsx
 * VAI TRÒ: Trang chi tiết và theo dõi tiến trình đơn hàng theo thời gian thực dựa trên mã đơn trên URL.
 * LUỒNG NGHIỆP VỤ: Thuộc luồng theo dõi đơn; gọi fetchOrderByCode (lib/api.ts) định kỳ 6 giây, cập nhật SessionContext và hiển thị biên nhận OrderReceipt.
 */

import Link from "next/link";
import { OrderReceipt } from '@/components/order-receipt';
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { ApiErrorState, EmptyStateCard } from "@/components/ui-states";
import { useSession } from "@/context/session-context";
import { ApiError, fetchOrderByCode } from "@/lib/api";
import { formatOrderTimestamp, triggerHaptic } from "@/lib/device";
import {
  cleanCategoryName,
  formatQuantity,
  formatVnd,
} from "@/lib/format";
import type { CustomerOrder } from "@/lib/types";

const TRACKING_STEPS = [
  { key: "PENDING", label: "Đã gửi đơn" },
  { key: "CONFIRMED", label: "Đang phục vụ" },
  { key: "COMPLETED", label: "Hoàn tất" },
] as const;

/**
 * Chuyển đổi trạng thái đơn hàng thành chỉ số bước (0, 1, 2) cho thanh tiến trình 3 bước.
 */
function getStepIndex(trackingStatus: string): number {
  if (trackingStatus === "COMPLETED") return 2;
  if (trackingStatus === "CONFIRMED") return 1;
  return 0;
}

/**
 * Component nội dung chi tiết đơn hàng: tải dữ liệu đơn, tự động polling trạng thái và hiển thị danh sách món + biên nhận.
 */
function OrderDetailScreen() {
  // Đọc tham số mã đơn [code] trên đường dẫn URL và query string (?justPlaced=1 khi vừa đặt xong)
  const params = useParams<{ code: string }>();
  const searchParams = useSearchParams();
  const orderCode = decodeURIComponent(
    typeof params?.code === "string" ? params.code : "",
  ).trim();
  const justPlaced = searchParams.get("justPlaced") === "1";

  // Gọi useSession (context/session-context.tsx) lấy hàm recordOrder để lưu lại trạng thái đơn mới nhất vào lịch sử
  const { recordOrder } = useSession();

  // State lưu chi tiết đơn hàng, cờ đang tải, lỗi API và trạng thái đã sao chép mã đơn
  const [order, setOrder] = useState<CustomerOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);
  const [copied, setCopied] = useState(false);

  // Bước 1: Hàm gọi API tải thông tin chi tiết đơn hàng (hỗ trợ chế độ silent khi polling nền để không nhấp nháy loading)
  const loadOrder = useCallback(
    async (signal?: AbortSignal, silent = false) => {
      // Nếu mã đơn rỗng thì không gọi API
      if (!orderCode) return;
      // Chỉ bật spinner loading khi tải lần đầu hoặc khách bấm nút "Làm mới" (không bật lúc polling nền)
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      try {
        // [REALTIME-SYNC]: Gọi fetchOrderByCode (lib/api.ts) lấy chi tiết & trạng thái mới nhất của đơn hàng từ server
        const data = await fetchOrderByCode(orderCode, signal);
        if (!signal?.aborted) {
          // Cập nhật giao diện và lưu lại bản tóm tắt mới nhất vào lịch sử phiên qua recordOrder (context/session-context.tsx)
          setOrder(data);
          setError(null);
          recordOrder(data);
        }
      } catch (err) {
        // Bỏ qua nếu request bị hủy do rời trang
        if (err instanceof DOMException && err.name === "AbortError") return;
        // Chỉ hiển thị màn hình lỗi khi không phải polling nền; nếu polling nền lỗi thì giữ nguyên dữ liệu cũ
        if (!silent) {
          setError(
            err instanceof ApiError
              ? err
              : new ApiError("Không thể tải thông tin đơn hàng.", 0),
          );
        }
      } finally {
        if (!signal?.aborted && !silent) {
          setLoading(false);
        }
      }
    },
    [orderCode, recordOrder],
  );

  // Bước 2: Gọi loadOrder ngay khi mở trang hoặc khi mã đơn trên URL thay đổi
  useEffect(() => {
    if (!orderCode) return;
    const controller = new AbortController();
    async function runInitialLoad() {
      await loadOrder(controller.signal, false);
    }
    void runInitialLoad();
    return () => controller.abort();
  }, [orderCode, loadOrder]);

  // Bước 3: Tự động polling mỗi 6 giây khi đơn đang chờ xác nhận (PENDING) hoặc đang phục vụ (CONFIRMED)
  useEffect(() => {
    if (!order) return;
    // Nếu đơn đã kết thúc (hoàn tất / bị từ chối / đã hủy) thì dừng polling để tiết kiệm tài nguyên
    const isTerminal =
      order.trackingStatus === "COMPLETED" ||
      order.trackingStatus === "REJECTED" ||
      order.trackingStatus === "CANCELLED";
    if (isTerminal) return;

    const timer = window.setInterval(() => {
      void loadOrder(undefined, true);
    }, 6000);

    // Dọn dẹp bộ đếm khi trạng thái đơn thay đổi hoặc khi rời trang
    return () => window.clearInterval(timer);
  }, [order, loadOrder]);

  /**
   * Sao chép mã đơn hàng vào bộ nhớ tạm (clipboard) để khách dễ chia sẻ hoặc đối chiếu.
   */
  const handleCopyCode = async () => {
    if (!order) return;
    try {
      await navigator.clipboard.writeText(order.code);
      setCopied(true);
      // Rung nhẹ xác nhận đã chép bằng triggerHaptic (lib/device.ts), sau 1.8 giây đổi lại nhãn nút
      triggerHaptic(10);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-3xl space-y-4 px-3.5 py-6 sm:px-6 lg:px-8">
        <div className="h-7 w-40 animate-pulse rounded-xl bg-black/7" />
        <div className="surface-card h-52 animate-pulse rounded-[28px]" />
        <div className="surface-card h-44 animate-pulse rounded-[28px]" />
      </div>
    );
  }

  if (error) {
    if (error.statusCode === 404 || error.statusCode === 400) {
      return (
        <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 lg:px-8">
          <EmptyStateCard
            title="Không tìm thấy đơn đặt món"
            description={`Mã đơn "${orderCode}" không tồn tại trên hệ thống. Vui lòng kiểm tra lại mã đơn.`}
            actionLabel="Về danh sách đơn"
            actionHref="/orders"
          />
        </div>
      );
    }
    return (
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 lg:px-8">
        <ApiErrorState
          message={error.message}
          onRetry={() => void loadOrder(undefined, false)}
        />
      </div>
    );
  }

  if (!order) return null;

  const isRejected =
    order.trackingStatus === "REJECTED" ||
    order.trackingStatus === "CANCELLED";
  const currentStep = getStepIndex(order.trackingStatus);
  const isLive =
    order.trackingStatus === "PENDING" ||
    order.trackingStatus === "CONFIRMED";
  const tableLabel = order.table
    ? `${cleanCategoryName(order.table.name) || order.table.name}${
        order.table.area ? ` · ${cleanCategoryName(order.table.area)}` : ""
      }`
    : "Đặt mang đi";

  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 px-3.5 pt-4 pb-28 sm:px-6 sm:pt-5 lg:px-8 lg:pb-12">
      <OrderReceipt order={order} />
      <div className="flex items-center justify-between gap-2">
        <Link
          href="/orders"
          className="surface-pill press-feedback inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold text-foreground hover:text-brand"
        >
          <span aria-hidden="true">‹</span>
          <span>Đơn của tôi</span>
        </Link>

        {isLive ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#34C759]/12 px-2.5 py-1 text-[11px] font-semibold text-[#248A3D]">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#34C759]" />
            Tự cập nhật
          </span>
        ) : null}
      </div>

      {justPlaced ? (
        <div className="surface-card rounded-[24px] border border-[#34C759]/30 bg-[#34C759]/8 px-4 py-3 text-xs font-medium text-[#1D6A32]">
          Đơn đặt món của bạn đã được gửi thành công! Nhân viên nhà hàng sẽ xác
          nhận trong giây lát.
        </div>
      ) : null}

      {/* Status & Progress Card */}
      <section className="surface-card rounded-[28px] p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-muted">
              Mã đơn đặt món
            </p>
            <div className="mt-1 flex items-center gap-2">
              <h1 className="font-mono text-lg font-bold tracking-tight text-foreground sm:text-xl">
                {order.code}
              </h1>
              <button
                type="button"
                onClick={handleCopyCode}
                className="press-feedback rounded-full bg-black/6 px-2.5 py-0.5 text-[11px] font-semibold text-foreground hover:bg-black/10"
              >
                {copied ? "Đã chép" : "Sao chép"}
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              triggerHaptic(8);
              void loadOrder(undefined, false);
            }}
            className="surface-pill press-feedback rounded-full px-3 py-1.5 text-xs font-semibold text-[#007AFF]"
          >
            Làm mới
          </button>
        </div>

        {/* Status Headline */}
        <div
          className={`mt-4 rounded-2xl p-3.5 ${
            isRejected
              ? "bg-danger/8 text-danger"
              : order.trackingStatus === "COMPLETED"
                ? "bg-[#34C759]/12 text-[#1D6A32]"
                : order.trackingStatus === "CONFIRMED"
                  ? "bg-[#007AFF]/10 text-[#005BB5]"
                  : "bg-[#FF9500]/12 text-[#A15400]"
          }`}
        >
          <p className="text-[15px] font-bold">{order.trackingLabel}</p>
          {order.rejectReason ? (
            <p className="mt-1 text-xs">
              Lý do: <strong>{order.rejectReason}</strong>
            </p>
          ) : order.trackingStatus === "PENDING" ? (
            <p className="mt-0.5 text-xs opacity-90">
              Vui lòng giữ màn hình này hoặc tiếp tục chọn thêm món, trạng thái
              sẽ tự động cập nhật.
            </p>
          ) : order.trackingStatus === "CONFIRMED" ? (
            <p className="mt-0.5 text-xs opacity-90">
              Nhân viên đã tiếp nhận đơn của bạn và đang chuẩn bị phục vụ.
            </p>
          ) : null}
        </div>

        {/* 3-Step Apple Progress Bar */}
        {!isRejected ? (
          <div className="mt-5 grid grid-cols-3 gap-2">
            {TRACKING_STEPS.map((step, index) => {
              const reached = index <= currentStep;
              return (
                <div key={step.key} className="space-y-1.5">
                  <div
                    className={`h-1.5 rounded-full transition-colors ${
                      reached ? "bg-brand" : "bg-black/10"
                    }`}
                  />
                  <p
                    className={`text-[11px] font-semibold ${
                      reached ? "text-foreground" : "text-muted-soft"
                    }`}
                  >
                    {step.label}
                  </p>
                </div>
              );
            })}
          </div>
        ) : null}

        {/* Metadata */}
        <dl className="mt-5 grid grid-cols-2 gap-3 border-t border-black/7 pt-4 text-xs sm:grid-cols-3">
          <div>
            <dt className="text-muted-soft">Hình thức</dt>
            <dd className="mt-0.5 font-semibold text-foreground">{tableLabel}</dd>
          </div>
          <div>
            <dt className="text-muted-soft">Thời gian gửi</dt>
            <dd className="mt-0.5 font-semibold tabular-nums text-foreground">
              {formatOrderTimestamp(order.createdAt)}
            </dd>
          </div>
          {order.customerName || order.customerPhone ? (
            <div>
              <dt className="text-muted-soft">Khách hàng</dt>
              <dd className="mt-0.5 font-semibold text-foreground">
                {[order.customerName, order.customerPhone]
                  .filter(Boolean)
                  .join(" · ")}
              </dd>
            </div>
          ) : null}
        </dl>
      </section>

      {/* Ordered Items */}
      <section className="surface-card rounded-[28px] p-5 sm:p-6">
        <h2 className="text-[15px] font-bold text-foreground">
          Món đã đặt ({order.lines.length})
        </h2>

        <ul className="mt-3 divide-y divide-black/7 text-sm">
          {order.lines.map((line) => (
            <li
              key={line.id}
              className="flex items-start justify-between gap-3 py-2.5"
            >
              <div className="min-w-0">
                <p className="font-semibold text-foreground">
                  {formatQuantity(line.quantity)} {line.unitSymbol} ×{" "}
                  {line.productName}
                </p>
                {line.note ? (
                  <p className="mt-0.5 text-xs text-muted">
                    Ghi chú: {line.note}
                  </p>
                ) : null}
              </div>
              <span className="shrink-0 font-bold tabular-nums text-foreground">
                {formatVnd(line.lineTotal)}
              </span>
            </li>
          ))}
        </ul>

        {order.note ? (
          <p className="mt-3 rounded-2xl bg-black/4 px-3 py-2 text-xs text-muted">
            Ghi chú đơn: <strong className="text-foreground">{order.note}</strong>
          </p>
        ) : null}

        <div className="mt-4 flex items-baseline justify-between border-t border-black/8 pt-3.5">
          <span className="text-sm font-semibold text-muted">
            Tổng tiền đơn này
          </span>
          <strong className="text-xl font-bold tabular-nums text-brand">
            {formatVnd(order.total)}
          </strong>
        </div>

        <div className="mt-5 flex flex-col gap-2 sm:flex-row">
          <Link
            href="/"
            className="primary-action press-feedback inline-flex h-11 flex-1 items-center justify-center rounded-2xl px-4 text-sm font-semibold text-white"
          >
            + Gọi thêm món
          </Link>
          <Link
            href="/orders"
            className="press-feedback inline-flex h-11 items-center justify-center rounded-2xl bg-black/6 px-4 text-sm font-semibold text-foreground hover:bg-black/10"
          >
            Xem tất cả đơn
          </Link>
        </div>
      </section>
    </div>
  );
}

/**
 * Component trang Theo dõi đơn hàng (bọc Suspense do sử dụng useSearchParams của Next.js).
 */
export default function OrderTrackingPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto w-full max-w-3xl px-3.5 py-6 sm:px-6 lg:px-8">
          <div className="surface-card h-64 animate-pulse rounded-[28px]" />
        </div>
      }
    >
      <OrderDetailScreen />
    </Suspense>
  );
}
