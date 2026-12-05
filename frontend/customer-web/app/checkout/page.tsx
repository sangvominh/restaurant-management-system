"use client";

/**
 * FILE: checkout/page.tsx
 * VAI TRÒ: Trang xác nhận và gửi đơn đặt món lên hệ thống nhà hàng (hỗ trợ cả ăn tại bàn và mang đi).
 * LUỒNG NGHIỆP VỤ: Thuộc luồng đặt món (Giỏ hàng -> Checkout -> Theo dõi đơn); sử dụng CartContext, SessionContext, gọi submitCustomerOrder (lib/api.ts).
 */

import Link from "next/link";
import { PromotionPicker } from '@/components/promotion-picker';
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { TableSelectorModal } from "@/components/table-selector-modal";
import { EmptyStateCard } from "@/components/ui-states";
import { useCart } from "@/context/cart-context";
import { useSession } from "@/context/session-context";
import { ApiError, submitCustomerOrder } from "@/lib/api";
import {
  formatDeviceBadge,
  formatEntryClock,
  triggerHaptic,
} from "@/lib/device";
import {
  MAX_ORDER_NOTE_LENGTH,
  calculateLineTotal,
  formatQuantity,
  formatTableDisplayLabel,
  formatVnd,
} from "@/lib/format";

/**
 * Component trang Xác nhận đặt món: kiểm tra thông tin liên hệ, gửi payload đơn hàng lên backend và chuyển sang trang theo dõi đơn.
 */
export default function CheckoutPage() {
  // Hook điều hướng trang của Next.js (dùng để chuyển sang /orders/[code] sau khi đặt món thành công)
  const router = useRouter();
  // Gọi useCart (context/cart-context.tsx) lấy danh sách món, bàn ăn, ghi chú, tổng tạm tính và các hàm xóa giỏ/đóng gói payload
  const {
    items,
    tableCode,
    tableName,
    tableArea,
    orderNote,
    subtotal,
    hasStockIssues,
    setOrderNote,
    clearCart,
    toOrderDraftPayload,
  } = useCart();
  // Gọi useSession (context/session-context.tsx) lấy thông tin phiên thiết bị/QR và hàm recordOrder để lưu lịch sử đơn mới đặt
  const { session, recordOrder } = useSession();

  // State quản lý hộp thoại chọn bàn, tên/SĐT khách nhập, trạng thái đang gửi đơn và thông báo lỗi gửi đơn
  const [tableModalOpen, setTableModalOpen] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Chuẩn bị các nhãn hiển thị (bàn/mang đi, giờ vào quán, tên thiết bị) bằng các hàm định dạng từ lib/format.ts và lib/device.ts
  const hasTable = Boolean(tableCode);
  const tableLabel = hasTable
    ? formatTableDisplayLabel(tableName, tableCode, tableArea)
    : "Đặt mang đi";
  const entryClock = formatEntryClock(
    session.tableScannedAt || session.enteredAt,
  );
  const deviceLabel = formatDeviceBadge(session.device);

  // Nếu giỏ hàng trống (items.length === 0) thì hiển thị thẻ trạng thái trống thay vì form đặt món
  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 lg:px-8">
        <EmptyStateCard
          title="Chưa có món để gửi đơn"
          description="Giỏ món hiện đang trống. Hãy chọn món từ thực đơn trước khi xác nhận đặt."
          actionLabel="Mở thực đơn"
          actionHref="/"
        />
      </div>
    );
  }

  /**
   * Xử lý gửi đơn đặt món lên server khi khách bấm xác nhận.
   * Nhận sự kiện form (nếu có), kiểm tra điều kiện hợp lệ, gọi API tạo đơn rồi xóa giỏ và chuyển trang.
   */
  const handleSubmitOrder = async (event?: FormEvent) => {
    // Ngăn trình duyệt reload trang khi submit form
    event?.preventDefault();
    // Nếu đang gửi đơn hoặc giỏ còn lỗi tồn kho thì bỏ qua để tránh gửi trùng/sai
    if (submitting || hasStockIssues) return;

    // Bước 1: Chuẩn hóa tên và số điện thoại khách nhập (xóa khoảng trắng đầu/cuối)
    const trimmedName = customerName.trim();
    const trimmedPhone = customerPhone.trim();

    // Bước 2: Nếu là đơn mang đi (!hasTable), không nhập tên/SĐT và chưa đăng nhập thành viên thì chặn và báo lỗi
    if (!hasTable && !trimmedName && !trimmedPhone && !localStorage.getItem('customer-token')) {
      setSubmitError(
        "Đơn mang đi cần nhập tên hoặc số điện thoại để nhân viên liên hệ khi có món.",
      );
      // Rung báo lỗi trên thiết bị di động bằng triggerHaptic (lib/device.ts)
      triggerHaptic([18, 30, 18]);
      return;
    }

    // Bật trạng thái đang gửi và xóa lỗi cũ trước khi gọi API
    setSubmitting(true);
    setSubmitError(null);

    try {
      // Bước 3: Gọi toOrderDraftPayload (context/cart-context.tsx) đóng gói giỏ hàng và gửi lên backend bằng submitCustomerOrder (lib/api.ts)
      const draft = toOrderDraftPayload();
      const created = await submitCustomerOrder({
        ...draft,
        ...(trimmedName ? { customerName: trimmedName } : {}),
        ...(trimmedPhone ? { customerPhone: trimmedPhone } : {}),
      });

      // Bước 4: Rung báo thành công, gọi recordOrder (context/session-context.tsx) lưu vào lịch sử phiên, xóa mã ưu đãi tạm và gọi clearCart (context/cart-context.tsx) làm trống giỏ
      triggerHaptic([15, 40, 20]);
      recordOrder(created);
      try { localStorage.removeItem('customer-promotion'); } catch { /* Order was accepted. */ }
      clearCart();
      // Chuyển ngay sang trang theo dõi chi tiết đơn hàng vừa tạo (replace để nút Back không quay lại form đặt)
      router.replace(
        `/orders/${encodeURIComponent(created.code)}?justPlaced=1`,
      );
    } catch (err) {
      // Nếu gọi API thất bại: rung báo lỗi và hiển thị thông điệp từ ApiError (lib/api.ts) hoặc lỗi mạng chung
      triggerHaptic([20, 30, 20]);
      if (err instanceof ApiError) {
        setSubmitError(err.message);
      } else {
        setSubmitError(
          "Không thể gửi đơn lúc này. Vui lòng kiểm tra kết nối và thử lại.",
        );
      }
    } finally {
      // Luôn tắt trạng thái đang gửi dù thành công hay thất bại
      setSubmitting(false);
    }
  };

  return (
    <>
      <form
        onSubmit={handleSubmitOrder}
        className="mx-auto w-full max-w-3xl space-y-4 px-3.5 pt-4 pb-32 sm:px-6 sm:py-6 lg:px-8 lg:pb-12"
      >
        <div className="flex items-center justify-between gap-2">
          <Link
            href="/cart"
            className="surface-pill press-feedback inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold text-foreground hover:text-brand"
          >
            <span aria-hidden="true">‹</span>
            <span>Giỏ món</span>
          </Link>
          <span className="text-xs font-medium text-muted">
            {items.length} loại món
          </span>
        </div>

        {/* Section 1: Table / Takeaway & Auto Session Context */}
        <PromotionPicker />
        <section className="surface-card rounded-[26px] p-4.5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h1 className="text-xl font-bold tracking-[-0.02em] text-foreground sm:text-2xl">
                Xác nhận đặt món
              </h1>
              <p className="mt-0.5 text-xs text-muted">
                Đơn sẽ được gửi trực tiếp đến nhân viên phục vụ để xác nhận.
              </p>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl bg-white/75 p-3.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                  hasTable
                    ? "bg-[#34C759] shadow-[0_0_0_4px_rgba(52,199,89,0.18)]"
                    : "bg-muted-soft"
                }`}
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-foreground">
                  {tableLabel}
                </p>
                <p className="mt-0.5 truncate text-[11px] text-muted">
                  {entryClock ? `Vào lúc ${entryClock}` : "Phiên hiện tại"} ·{" "}
                  {deviceLabel}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setTableModalOpen(true)}
              className="surface-pill press-feedback shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold text-brand"
            >
              Đổi bàn
            </button>
          </div>

          {hasTable && session.tableVerificationError ? (
            <div
              role="alert"
              className="mt-3 rounded-2xl bg-[#FF9500]/12 px-3.5 py-2.5 text-xs font-medium text-[#A15400]"
            >
              {session.tableVerificationError}
            </div>
          ) : null}
        </section>

        {/* Section 2: Customer Contact & Order Note */}
        <section className="surface-card space-y-3.5 rounded-[26px] p-4.5 sm:p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-bold text-foreground">
              Thông tin liên hệ
            </h2>
            <span className="text-[11px] font-medium text-muted">
              {hasTable ? "Tùy chọn khi ngồi tại bàn" : "Bắt buộc khi mang đi"}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="checkout-name"
                className="block text-xs font-semibold text-muted"
              >
                Tên của bạn {!hasTable ? "*" : ""}
              </label>
              <input
                id="checkout-name"
                type="text"
                maxLength={100}
                value={customerName}
                onChange={(e) => {
                  setCustomerName(e.target.value);
                  if (submitError) setSubmitError(null);
                }}
                placeholder="Ví dụ: Anh Minh"
                className="mt-1.5 h-11 w-full rounded-2xl border border-black/10 bg-white/80 px-3.5 text-foreground placeholder:text-muted-soft focus:border-brand focus:bg-white focus:outline-none sm:text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="checkout-phone"
                className="block text-xs font-semibold text-muted"
              >
                Số điện thoại {!hasTable ? "*" : ""}
              </label>
              <input
                id="checkout-phone"
                type="tel"
                inputMode="tel"
                maxLength={20}
                value={customerPhone}
                onChange={(e) => {
                  setCustomerPhone(e.target.value);
                  if (submitError) setSubmitError(null);
                }}
                placeholder="Ví dụ: 0909 123 456"
                className="mt-1.5 h-11 w-full rounded-2xl border border-black/10 bg-white/80 px-3.5 text-foreground placeholder:text-muted-soft focus:border-brand focus:bg-white focus:outline-none sm:text-sm"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="checkout-note"
              className="block text-xs font-semibold text-muted"
            >
              Ghi chú chung cho bếp / phục vụ
            </label>
            <textarea
              id="checkout-note"
              rows={2}
              maxLength={MAX_ORDER_NOTE_LENGTH}
              value={orderNote}
              onChange={(e) => setOrderNote(e.target.value)}
              placeholder="Ví dụ: Mang nước ra trước, thêm chén đũa..."
              className="mt-1.5 w-full rounded-2xl border border-black/10 bg-white/80 p-3 text-foreground placeholder:text-muted-soft focus:border-brand focus:bg-white focus:outline-none sm:text-sm"
            />
          </div>
        </section>

        {/* Section 3: Order Items Summary */}
        <section className="surface-card rounded-[26px] p-4.5 sm:p-6">
          <h2 className="text-[15px] font-bold text-foreground">
            Chi tiết món đặt
          </h2>

          <ul className="mt-3 divide-y divide-black/7 text-sm text-foreground">
            {items.map((item) => (
              <li
                key={item.productId}
                className="flex items-start justify-between gap-3 py-2.5"
              >
                <div className="min-w-0">
                  <span className="font-semibold">
                    {formatQuantity(item.quantity)} {item.unitSymbol} ×{" "}
                    {item.name}
                  </span>
                  {item.note ? (
                    <p className="mt-0.5 text-xs text-muted">
                      Ghi chú: {item.note}
                    </p>
                  ) : null}
                </div>
                <span className="shrink-0 font-bold tabular-nums">
                  {formatVnd(calculateLineTotal(item.unitPrice, item.quantity))}
                </span>
              </li>
            ))}
          </ul>

          <div className="mt-3 flex items-baseline justify-between border-t border-black/8 pt-3.5">
            <span className="text-sm font-semibold text-muted">
              Tổng trước giảm
            </span>
            <strong className="text-xl font-bold tabular-nums text-brand">
              {formatVnd(subtotal)}
            </strong>
          </div>

          {submitError ? (
            <div
              role="alert"
              className="mt-4 rounded-2xl border border-danger/25 bg-danger/8 px-3.5 py-3 text-xs font-medium text-danger"
            >
              {submitError}
            </div>
          ) : null}

          {/* Desktop Submit Button */}
          <div className="mt-5 hidden lg:block">
            <button
              type="submit"
              disabled={submitting || hasStockIssues}
              className="primary-action press-feedback flex h-12 w-full items-center justify-center rounded-2xl px-6 text-[15px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-55"
            >
              {submitting
                ? "Đang gửi đơn đến nhà hàng..."
                : 'Gửi đơn đặt món'}
            </button>
          </div>
        </section>
      </form>

      {/* Mobile Floating Liquid Glass Submit Bar */}
      <div className="fixed inset-x-0 bottom-0 z-40 px-4 pb-[max(0.85rem,env(safe-area-inset-bottom))] pt-2 lg:hidden">
        <div className="surface-raised mx-auto flex max-w-lg items-center gap-3 rounded-[26px] p-2.5">
          <div className="min-w-0 pl-2">
            <span className="block text-[10.5px] font-medium text-muted">
              Tổng trước giảm
            </span>
            <strong className="text-[15px] font-bold tabular-nums text-foreground">
              {formatVnd(subtotal)}
            </strong>
          </div>

          <button
            type="button"
            disabled={submitting || hasStockIssues}
            onClick={() => void handleSubmitOrder()}
            className="primary-action press-feedback inline-flex h-11 flex-1 items-center justify-center rounded-2xl px-4 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-55"
          >
            {submitting ? "Đang gửi đơn..." : "Gửi đơn ngay"}
          </button>
        </div>
      </div>

      <TableSelectorModal
        open={tableModalOpen}
        onClose={() => setTableModalOpen(false)}
      />
    </>
  );
}
