"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ProductImage } from "@/components/product-image";
import { EmptyStateCard } from "@/components/ui-states";
import { useCart } from "@/context/cart-context";
import { fetchProducts } from "@/lib/api";
import {
  MAX_ITEM_NOTE_LENGTH,
  MAX_ORDER_NOTE_LENGTH,
  calculateLineTotal,
  formatQuantity,
  formatServingUnit,
  formatVnd,
  getQuantityStep,
} from "@/lib/format";

export default function CartPage() {
  const {
    items,
    lineCount,
    subtotal,
    tableCode,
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

  const [syncWarning, setSyncWarning] = useState<string | null>(null);

  // Tự động đối chiếu lại tồn kho & giá bán mới nhất khi khách mở Giỏ hàng
  useEffect(() => {
    if (lineCount === 0) return;
    const controller = new AbortController();
    fetchProducts(undefined, controller.signal)
      .then((liveProducts) => {
        setSyncWarning(null);
        syncWithProducts(liveProducts);
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setSyncWarning(
          "Chưa kiểm tra được tồn kho mới nhất. Hệ thống sẽ kiểm tra lại khi gửi đơn.",
        );
      });

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="mx-auto w-full max-w-[1480px] space-y-5 px-4 py-5 sm:px-6 sm:py-6 lg:px-10">
      {/* Tiêu đề trang Giỏ hàng */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-full bg-[#fceee6] px-2.5 py-0.5 text-[11px] font-bold text-[#a33f10]">
              ĐƠN HÀNG CỦA BẠN
            </span>
            <span className="text-xs font-medium text-[#75665c]">
              • {lineCount} loại món đã chọn
            </span>
            {tableCode ? (
              <span className="rounded-full border border-[#e4cdb9] bg-[#fdf5ef] px-2 py-0.5 text-[11px] font-bold text-[#8a3208]">
                Bàn {tableCode}
              </span>
            ) : null}
          </div>
          <h1 className="mt-1.5 text-xl font-extrabold tracking-tight text-[#1f1712] sm:text-2xl">
            Giỏ hàng
          </h1>
        </div>

        <Link
          href="/menu"
          className="inline-flex items-center gap-1 text-xs font-bold text-[#a33f10] hover:underline"
        >
          <span aria-hidden="true">←</span>
          <span>Tiếp tục chọn món</span>
        </Link>
      </div>

      {syncWarning ? (
        <div
          role="status"
          className="rounded-xl border border-[#ead5b8] bg-[#fff9f0] px-4 py-2.5 text-xs font-medium text-[#8a5111]"
        >
          {syncWarning}
        </div>
      ) : null}

      {hasStockIssues ? (
        <div
          role="alert"
          className="flex flex-col gap-2.5 rounded-xl border border-[#f1cbc3] bg-[#fff4f2] p-4 text-xs text-[#8f2d1e] sm:flex-row sm:items-center sm:justify-between"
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
            onClick={clampItemsToAvailable}
            className="inline-flex shrink-0 items-center justify-center rounded-lg bg-[#8f2d1e] px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#732215]"
          >
            Tự động điều chỉnh giỏ hàng
          </button>
        </div>
      ) : null}

      {items.length === 0 ? (
        <EmptyStateCard
          title="Giỏ hàng của bạn đang trống"
          description="Hãy mở thực đơn để chọn các món thịt hun khói, món ăn kèm hoặc đồ uống yêu thích vào giỏ hàng."
          actionLabel="Xem thực đơn"
          actionHref="/menu"
        />
      ) : (
        /* Desktop: danh sách món bên trái, khung tạm tính bên phải. Điện thoại: tạm tính dưới danh sách */
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12 lg:gap-6">
          {/* Danh sách món trong giỏ */}
          <section
            aria-label="Danh sách món trong giỏ hàng"
            className="space-y-3 lg:col-span-8"
          >
            {items.map((item) => {
              const lineTotal = calculateLineTotal(item.unitPrice, item.quantity);
              const unitLabel = formatServingUnit({
                name: item.unitName,
                symbol: item.unitSymbol,
              }).label;
              const step = getQuantityStep({
                name: item.unitName,
                symbol: item.unitSymbol,
              });
              const reachedMax =
                !item.inStock ||
                (item.maxQuantity !== null && item.quantity >= item.maxQuantity);
              const hasIssue = stockIssues.some(
                (i) => i.productId === item.productId,
              );

              return (
                <article
                  key={item.productId}
                  className={`flex gap-3 rounded-xl border bg-white p-3 shadow-[0_2px_10px_rgba(31,23,18,0.03)] sm:gap-3.5 sm:p-4 ${
                    hasIssue ? "border-[#e7a69a]" : "border-[#e8dfd3]"
                  }`}
                >
                  <Link
                    href={`/menu/${item.productId}`}
                    className="h-16 w-16 shrink-0 overflow-hidden rounded-lg sm:h-20 sm:w-20"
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
                          className="line-clamp-2 text-[13.5px] font-bold text-[#1f1712] hover:text-[#a33f10] sm:text-sm"
                        >
                          {item.name}
                        </Link>
                        <p className="mt-0.5 text-[11.5px] text-[#75665c]">
                          Đơn giá: {formatVnd(item.unitPrice)} / {unitLabel}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => removeItem(item.productId)}
                        aria-label={`Xóa món ${item.name} khỏi giỏ hàng`}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-[#9a3b2b] transition-colors hover:bg-[#fff0ed]"
                      >
                        <svg
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.9"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          className="h-3.5 w-3.5"
                          aria-hidden="true"
                        >
                          <path d="M3 6h18" />
                          <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
                          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
                          <line x1="10" y1="11" x2="10" y2="17" />
                          <line x1="14" y1="11" x2="14" y2="17" />
                        </svg>
                        <span className="hidden sm:inline">Xóa</span>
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
                      className="h-8 w-full rounded-lg border border-[#ebe2d6] bg-[#fcfaf6] px-2.5 text-xs text-[#1f1712] placeholder:text-[#9c8c80] focus:border-[#a33f10] focus:bg-white focus:outline-none"
                    />

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex h-8 items-center rounded-lg border border-[#dfd3c4] bg-[#faf6f0] p-0.5">
                        <button
                          type="button"
                          onClick={() => decrementItem(item.productId)}
                          disabled={item.quantity <= step}
                          aria-label={`Giảm số lượng ${item.name}`}
                          className="flex h-6.5 w-6.5 items-center justify-center rounded-md bg-white text-xs font-bold text-[#3f332b] transition-colors hover:bg-[#efe6db] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          −
                        </button>
                        <span className="min-w-12 px-1.5 text-center text-xs font-extrabold tabular-nums text-[#1f1712]">
                          {formatQuantity(item.quantity)} {unitLabel}
                        </span>
                        <button
                          type="button"
                          onClick={() => incrementItem(item.productId)}
                          disabled={reachedMax}
                          aria-label={`Tăng số lượng ${item.name}`}
                          className="flex h-6.5 w-6.5 items-center justify-center rounded-md bg-white text-xs font-bold text-[#3f332b] transition-colors hover:bg-[#efe6db] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          +
                        </button>
                      </div>

                      <div className="text-right">
                        <span className="block text-sm font-extrabold tabular-nums text-[#a33f10]">
                          {formatVnd(lineTotal)}
                        </span>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </section>

          {/* Khung tạm tính & chuyển sang Đặt món */}
          <aside
            aria-label="Tạm tính giỏ hàng"
            className="rounded-2xl border border-[#e8dfd3] bg-white p-4.5 shadow-[0_4px_20px_rgba(31,23,18,0.04)] sm:p-5 lg:sticky lg:top-20 lg:col-span-4"
          >
            <h2 className="text-base font-extrabold text-[#1f1712]">
              Tóm tắt đơn hàng
            </h2>

            <div className="mt-3.5 space-y-2 rounded-xl bg-[#f9f4ed] p-3.5 text-xs">
              <div className="flex items-center justify-between gap-2 text-[#6e6056]">
                <span>Số loại món</span>
                <strong className="font-bold tabular-nums text-[#1f1712]">
                  {lineCount} loại
                </strong>
              </div>
              {tableCode ? (
                <div className="flex items-center justify-between gap-2 text-[#6e6056]">
                  <span>Bàn phục vụ</span>
                  <strong className="font-bold text-[#8a3208]">
                    {tableCode}
                  </strong>
                </div>
              ) : null}
              <div className="flex items-center justify-between gap-2 border-t border-[#e6dbce] pt-2 text-[#6e6056]">
                <span>Tạm tính món ăn</span>
                <strong className="font-bold tabular-nums text-[#1f1712]">
                  {formatVnd(subtotal)}
                </strong>
              </div>
            </div>

            <div className="mt-3.5">
              <label
                htmlFor="order-note"
                className="block text-xs font-semibold text-[#54463d]"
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
                className="mt-1.5 w-full rounded-xl border border-[#dfd3c4] bg-[#fdfbf8] p-2.5 text-xs text-[#1f1712] placeholder:text-[#96867a] focus:border-[#a33f10] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="mt-4 flex items-baseline justify-between gap-3 border-t border-[#efe6db] pt-3.5">
              <div>
                <span className="block text-xs font-bold text-[#1f1712] sm:text-sm">
                  Tổng tạm tính
                </span>
                <span className="text-[10.5px] text-[#8a7a70]">
                  Tính theo đơn giá hiện tại
                </span>
              </div>
              <strong className="text-xl font-extrabold tabular-nums text-[#a33f10]">
                {formatVnd(subtotal)}
              </strong>
            </div>

            <div className="mt-5 space-y-2">
              {hasStockIssues ? (
                <button
                  type="button"
                  disabled
                  className="flex h-10 w-full cursor-not-allowed items-center justify-center rounded-xl bg-[#d8cfc4] px-4 text-xs font-bold text-[#786b60] sm:text-sm"
                >
                  Điều chỉnh tồn kho trước khi đặt món
                </button>
              ) : (
                <Link
                  href="/checkout"
                  className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-[#a33f10] px-4 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#87320b] sm:text-sm"
                >
                  <span>Tiến hành đặt món →</span>
                </Link>
              )}

              <Link
                href="/menu"
                className="flex h-9 w-full items-center justify-center rounded-xl border border-[#e3d6c7] bg-[#faf6f0] px-3.5 text-xs font-semibold text-[#4f4138] transition-colors hover:bg-[#efe6db]"
              >
                Chọn thêm món khác
              </Link>

              <button
                type="button"
                onClick={clearCart}
                className="flex h-9 w-full items-center justify-center rounded-xl border border-[#e3d6c7] bg-white px-3.5 text-xs font-semibold text-[#7a685c] transition-colors hover:border-[#d6b9ae] hover:bg-[#fff5f2] hover:text-[#9a3b2b]"
              >
                Xóa toàn bộ giỏ hàng
              </button>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
