"use client";

/**
 * FILE: cart/page.tsx
 * VAI TRÒ: Trang giỏ hàng của khách hàng trên web, cho phép xem/sửa món đã chọn, chọn bàn/mang đi, áp mã khuyến mãi và kiểm tra tồn kho.
 * LUỒNG NGHIỆP VỤ: Thuộc luồng đặt món (Giỏ hàng -> Xác nhận đặt món); sử dụng CartContext, gọi fetchProducts (lib/api.ts), nhúng PromotionPicker, CartAvailability và TableSelectorModal.
 */

import Link from "next/link";
import { PromotionPicker } from '@/components/promotion-picker';
import { CartAvailability } from '@/components/cart-availability';
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ProductImage } from "@/components/product-image";
import { TableSelectorModal } from "@/components/table-selector-modal";
import { EmptyStateCard } from "@/components/ui-states";
import { useCart } from "@/context/cart-context";
import { fetchProducts } from "@/lib/api";
import { triggerHaptic } from "@/lib/device";
import {
  MAX_ITEM_NOTE_LENGTH,
  MAX_ORDER_NOTE_LENGTH,
  calculateLineTotal,
  formatQuantity,
  formatServingUnit,
  formatTableDisplayLabel,
  formatVnd,
} from "@/lib/format";

/**
 * Component trang Giỏ hàng: hiển thị danh sách món đã chọn, đồng bộ tồn kho mới nhất và điều hướng sang trang thanh toán (/checkout).
 */
export default function CartPage() {
  // Gọi hook useCart (context/cart-context.tsx) để lấy danh sách món, bàn ăn, ghi chú, cảnh báo tồn kho và các hàm thao tác giỏ hàng
  const {
    items,
    lineCount,
    subtotal,
    tableCode,
    tableName,
    tableArea,
    orderNote,
    stockIssues,
    hasStockIssues,
    decrementItem,
    incrementItem,
    setItemNote,
    setOrderNote,
    removeItem,
    clearCart,
    syncWithProducts,
    clampItemsToAvailable,
  } = useCart();

  // State lưu thông báo cảnh báo khi chưa gọi được API kiểm tra tồn kho và trạng thái đóng/mở hộp thoại chọn bàn
  const [syncWarning, setSyncWarning] = useState<string | null>(null);
  const [tableModalOpen, setTableModalOpen] = useState(false);

  // Bước 1: Tự động gọi API lấy danh sách sản phẩm mới nhất khi mở giỏ để kiểm tra tồn kho thực tế
  useEffect(() => {
    // Nếu giỏ hàng đang trống (lineCount === 0) thì không cần gọi API kiểm tra tồn kho
    if (lineCount === 0) return;
    // Tạo AbortController để hủy request mạng nếu người dùng thoát trang giữa chừng
    const controller = new AbortController();
    // [REALTIME-SYNC]: Gọi fetchProducts (lib/api.ts) lấy danh sách món + tồn kho mới nhất từ server
    fetchProducts(undefined, controller.signal)
      .then((liveProducts) => {
        // Khi lấy thành công: xóa cảnh báo cũ và gọi syncWithProducts (context/cart-context.tsx) để cập nhật giá + tồn kho vào giỏ
        setSyncWarning(null);
        syncWithProducts(liveProducts);
      })
      .catch((err) => {
        // Nếu lỗi do chủ động hủy request (AbortError) khi đóng trang thì bỏ qua
        if (err instanceof DOMException && err.name === "AbortError") return;
        // Nếu mất mạng hoặc lỗi server thì hiện cảnh báo mềm để khách biết hệ thống sẽ kiểm tra lại lúc gửi đơn
        setSyncWarning(
          "Chưa kiểm tra được tồn kho mới nhất. Hệ thống sẽ kiểm tra lại khi gửi đơn.",
        );
      });

    // Hàm dọn dẹp (cleanup) của useEffect: hủy request đang chạy khi component unmount
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Bước 2: Xác định nhãn hiển thị bàn hiện tại hoặc đặt mang đi bằng formatTableDisplayLabel (lib/format.ts)
  const hasTable = Boolean(tableCode);
  const tableLabel = hasTable
    ? formatTableDisplayLabel(tableName, tableCode, tableArea)
    : "Mang đi";

  return (
    <>
      <div
        className={`mx-auto w-full max-w-[1200px] space-y-5 px-3.5 pt-4 sm:px-6 sm:pt-5 lg:px-8 ${
          items.length > 0 ? "pb-44 lg:pb-10" : "pb-28 lg:pb-10"
        }`}
      >
        <header className="grid grid-cols-[44px_minmax(0,1fr)_44px] items-center gap-2">
          <Button type="button" variant="ghost" size="icon" disabled={items.length === 0} onClick={() => { clearCart(); triggerHaptic(12); }} className="rounded-full text-danger">
            Xoá
          </Button>
          <h1 className="text-center text-lg font-semibold">Xác nhận đơn hàng</h1>
          <Button asChild variant="secondary" size="icon" className="rounded-full text-xl">
            <Link href="/" aria-label="Đóng giỏ món"><span aria-hidden="true">×</span></Link>
          </Button>
        </header>

        <section className="surface-card flex items-center justify-between gap-3 rounded-panel px-4 py-2">
          <div>
            <h2 className="text-xs font-medium text-muted">Hình thức đặt món</h2>
            <p className="mt-0.5 text-sm font-semibold">{tableLabel}</p>
          </div>
          <Button type="button" variant="secondary" onClick={() => setTableModalOpen(true)} className="rounded-full">Thay đổi</Button>
        </section>

        {syncWarning ? (
          <div
            role="status"
            className="surface-card rounded-2xl px-4 py-2.5 text-xs text-muted"
          >
            {syncWarning}
          </div>
        ) : null}

        <CartAvailability onChooseTable={() => setTableModalOpen(true)} />
        {!!lineCount && <PromotionPicker />}

        {hasStockIssues ? (
          <div
            role="alert"
            className="surface-card flex flex-col gap-2.5 rounded-2xl border border-danger/25 bg-danger/6 p-4 text-xs text-danger sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="space-y-1">
              <p className="font-bold">
                Một số món trong giỏ vượt lượng còn phục vụ tại quầy:
              </p>
              <ul className="list-inside list-disc space-y-0.5">
                {stockIssues.map((issue) => (
                  <li key={issue.productId}>
                    <strong>{issue.productName}</strong>:{" "}
                    {issue.reason === "OUT_OF_STOCK"
                      ? "hiện đã tạm hết món"
                      : `chỉ còn tối đa ${formatQuantity(issue.availableQuantity)} ${issue.unitSymbol}`}
                  </li>
                ))}
              </ul>
            </div>
            <button
              type="button"
              onClick={() => {
                // Gọi clampItemsToAvailable (context/cart-context.tsx) để tự bỏ món hết hàng / giảm món vượt tồn kho, kèm rung nhẹ triggerHaptic (lib/device.ts)
                clampItemsToAvailable();
                triggerHaptic(12);
              }}
              className="press-feedback inline-flex shrink-0 items-center justify-center rounded-full bg-danger px-4 py-2 text-xs font-semibold text-white"
            >
              Điều chỉnh tự động
            </button>
          </div>
        ) : null}

        {items.length === 0 ? (
          <EmptyStateCard
            title="Giỏ món đang trống"
            description="Mở thực đơn để chọn các món thịt hun khói, món ăn kèm hoặc đồ uống."
            actionLabel="Xem thực đơn"
            actionHref="/"
          />
        ) : (
          <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12 lg:gap-6">
            <section
              aria-label="Danh sách món trong giỏ"
              className="space-y-2.5 lg:col-span-8"
            >
              <div className="surface-card flex items-center justify-between gap-2 rounded-panel px-4 py-2">
                <h2 className="text-sm font-semibold">Món đã chọn</h2>
                <Button asChild variant="ghost" className="rounded-full text-brand">
                  <Link href="/">+ Thêm</Link>
                </Button>
              </div>
              {items.map((item) => {
                // Gọi calculateLineTotal (lib/format.ts) tính thành tiền từng dòng = đơn giá × số lượng
                const lineTotal = calculateLineTotal(
                  item.unitPrice,
                  item.quantity,
                );
                // Gọi formatServingUnit (lib/format.ts) chuẩn hóa nhãn đơn vị hiển thị (phần, kg, chai...)
                const unitLabel = formatServingUnit({
                  name: item.unitName,
                  symbol: item.unitSymbol,
                }).label;
                // Kiểm tra món đã chạm giới hạn tồn kho chưa để vô hiệu hóa nút "+"
                const reachedMax =
                  !item.inStock ||
                  (item.maxQuantity !== null &&
                    item.quantity >= item.maxQuantity);
                // Kiểm tra món này có nằm trong danh sách cảnh báo tồn kho (stockIssues) để tô viền đỏ
                const hasIssue = stockIssues.some(
                  (i) => i.productId === item.productId,
                );

                return (
                  <article
                    key={item.productId}
                    className={`surface-card flex gap-3 rounded-[22px] p-3.5 sm:p-4 ${
                      hasIssue ? "ring-1.5 ring-danger/45" : ""
                    }`}
                  >
                    <Link
                      href={`/menu/${item.productId}`}
                      className="h-19 w-19 shrink-0 overflow-hidden rounded-[16px] border border-white/80 shadow-xs sm:h-20 sm:w-20"
                    >
                      <ProductImage
                        imageUrl={item.imageUrl}
                        alt={item.name}
                        categoryName={item.categoryName}
                        dimmed={!item.inStock}
                        className="h-full w-full"
                      />
                    </Link>

                    <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <Link
                            href={`/menu/${item.productId}`}
                            className="line-clamp-2 text-[14.5px] font-semibold text-foreground hover:text-brand"
                          >
                            {item.name}
                          </Link>
                          <p className="mt-0.5 text-xs text-muted">
                            {formatVnd(item.unitPrice)} / {unitLabel}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            removeItem(item.productId);
                            triggerHaptic(10);
                          }}
                          aria-label={`Xóa ${item.name} khỏi giỏ`}
                          className="press-feedback inline-flex shrink-0 items-center rounded-full bg-black/5 px-2.5 py-1 text-[11px] font-semibold text-muted hover:bg-danger/10 hover:text-danger"
                        >
                          Xóa
                        </button>
                      </div>

                      <input
                        type="text"
                        maxLength={MAX_ITEM_NOTE_LENGTH}
                        value={item.note}
                        onChange={(e) =>
                          setItemNote(item.productId, e.target.value)
                        }
                        aria-label={`Ghi chú cho ${item.name}`}
                        placeholder="Ghi chú món (ít cay, cắt sẵn...)"
                        className="h-9.5 w-full rounded-xl border border-black/10 bg-white/75 px-3 text-xs text-foreground placeholder:text-muted-soft focus:border-brand focus:bg-white focus:outline-none"
                      />

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="inline-flex items-center rounded-full border border-black/8 bg-white/85 p-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              decrementItem(item.productId);
                              triggerHaptic(8);
                            }}
                            aria-label={`Giảm số lượng ${item.name}`}
                            className="press-feedback flex size-11 items-center justify-center rounded-full bg-black/5 text-xs font-bold text-foreground"
                          >
                            −
                          </button>
                          <span className="min-w-13 px-2 text-center text-xs font-bold tabular-nums text-foreground">
                            {formatQuantity(item.quantity)} {unitLabel}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              incrementItem(item.productId);
                              triggerHaptic(10);
                            }}
                            disabled={reachedMax}
                            aria-label={`Tăng số lượng ${item.name}`}
                            className="primary-action press-feedback flex size-11 items-center justify-center rounded-full text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            +
                          </button>
                        </div>

                        <span className="text-[15px] font-bold tabular-nums text-foreground">
                          {formatVnd(lineTotal)}
                        </span>
                      </div>
                    </div>
                  </article>
                );
              })}
            </section>

            <aside
              aria-label="Tóm tắt đơn hàng"
              className="surface-card rounded-[26px] p-4.5 sm:p-5 lg:sticky lg:top-[72px] lg:col-span-4"
            >
              <h2 className="text-base font-bold text-foreground">
                Tóm tắt đơn hàng
              </h2>

              <div className="mt-3 space-y-2 rounded-2xl bg-white/70 p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2 text-muted">
                  <span>Hình thức</span>
                  <strong className="font-semibold text-foreground">
                    {tableLabel}
                  </strong>
                </div>
                <div className="flex items-center justify-between gap-2 text-muted">
                  <span>Số loại món</span>
                  <strong className="font-semibold tabular-nums text-foreground">
                    {lineCount} loại
                  </strong>
                </div>
                <div className="flex items-center justify-between gap-2 border-t border-black/7 pt-2 text-muted">
                  <span>Tổng trước giảm</span>
                  <strong className="text-base font-bold tabular-nums text-foreground">
                    {formatVnd(subtotal)}
                  </strong>
                </div>
              </div>

              <div className="mt-3.5">
                <label
                  htmlFor="order-note"
                  className="block text-xs font-semibold text-muted"
                >
                  Ghi chú chung cho đơn hàng
                </label>
                <textarea
                  id="order-note"
                  rows={2}
                  maxLength={MAX_ORDER_NOTE_LENGTH}
                  value={orderNote}
                  onChange={(e) => setOrderNote(e.target.value)}
                  placeholder="Ví dụ: Mang ra cùng lúc, thêm khăn giấy..."
                  className="mt-1.5 w-full rounded-2xl border border-black/10 bg-white/80 p-3 text-xs text-foreground placeholder:text-muted-soft focus:border-brand focus:bg-white focus:outline-none"
                />
              </div>

              <div className="mt-4 hidden space-y-2 lg:block">
                {hasStockIssues ? (
                  <button
                    type="button"
                    disabled
                    className="flex h-11 w-full cursor-not-allowed items-center justify-center rounded-2xl bg-black/8 px-4 text-sm font-semibold text-muted"
                  >
                    Điều chỉnh tồn kho trước khi đặt món
                  </button>
                ) : (
                  <Link
                    href="/checkout"
                    className="primary-action press-feedback flex h-11 w-full items-center justify-center rounded-full px-4 text-sm font-semibold text-white"
                  >
                    ĐẶT HÀNG
                  </Link>
                )}

              </div>
            </aside>
          </div>
        )}
      </div>

      {/* Mobile Floating Checkout Capsule above Bottom Tab Bar */}
      {items.length > 0 ? (
        <div className="pointer-events-none fixed inset-x-0 bottom-[calc(4.75rem+max(0.75rem,env(safe-area-inset-bottom)))] z-40 px-3 lg:hidden">
          <div className="pointer-events-auto mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl border border-neutral-200/80 bg-white py-1.5 pr-2 pl-4 shadow-lg">
            <div className="min-w-0">
              <span className="block text-[10.5px] font-medium text-muted">
                {lineCount} món · Tạm tính
              </span>
              <strong className="text-[15px] font-bold tabular-nums text-foreground">
                {formatVnd(subtotal)}
              </strong>
            </div>

            {hasStockIssues ? (
              <button
                type="button"
                disabled
                className="inline-flex h-11 shrink-0 cursor-not-allowed items-center justify-center rounded-full bg-black/8 px-4 text-xs font-semibold text-muted"
              >
                Cần chỉnh tồn kho
              </button>
            ) : (
              <Link
                href="/checkout"
                onClick={() => triggerHaptic(12)}
                className="primary-action press-feedback inline-flex h-11 shrink-0 items-center justify-center rounded-full px-5 text-sm font-semibold text-white"
              >
                ĐẶT HÀNG
              </Link>
            )}
          </div>
        </div>
      ) : null}

      <TableSelectorModal
        open={tableModalOpen}
        onClose={() => setTableModalOpen(false)}
      />
    </>
  );
}
