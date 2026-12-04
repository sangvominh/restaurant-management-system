"use client";

import Link from "next/link";
import { useState } from "react";
import { TableSelectorModal } from "@/components/table-selector-modal";
import { useCart } from "@/context/cart-context";
import {
  MAX_ITEM_NOTE_LENGTH,
  MAX_ORDER_NOTE_LENGTH,
  calculateLineTotal,
  formatQuantity,
  formatServingUnit,
  formatTableDisplayLabel,
  formatVnd,
} from "@/lib/format";

export function LiveOrderTray() {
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
    clampItemsToAvailable,
  } = useCart();

  const [tableModalOpen, setTableModalOpen] = useState(false);
  const [openNoteIds, setOpenNoteIds] = useState<Record<string, boolean>>({});
  const [showOrderNote, setShowOrderNote] = useState(false);

  const hasTable = Boolean(tableCode);
  const tableLabel = hasTable
    ? formatTableDisplayLabel(tableName, tableCode, tableArea)
    : "Mang đi";

  const toggleItemNote = (productId: string) => {
    setOpenNoteIds((prev) => ({
      ...prev,
      [productId]: !prev[productId],
    }));
  };

  return (
    <>
      <aside
        aria-label="Giỏ món tại bàn"
        className="surface-card sticky top-[72px] rounded-[26px] p-4.5"
      >
        {/* Header: Title + Table Context */}
        <div className="flex items-center justify-between gap-2 border-b border-black/7 pb-3">
          <div className="min-w-0">
            <h2 className="text-[15.5px] font-bold tracking-[-0.015em] text-foreground">
              Giỏ món tại bàn
            </h2>
            <div className="mt-1 flex items-center gap-1.5 text-xs text-muted">
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  hasTable ? "bg-[#34C759]" : "bg-muted-soft"
                }`}
                aria-hidden="true"
              />
              <span className="truncate font-semibold text-foreground">
                {tableLabel}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setTableModalOpen(true)}
            className="surface-pill press-feedback shrink-0 rounded-full px-3 py-1 text-xs font-semibold text-foreground"
          >
            Đổi bàn
          </button>
        </div>

        {/* Stock issues alert */}
        {hasStockIssues ? (
          <div
            role="alert"
            className="mt-3 rounded-2xl border border-danger/20 bg-danger/7 p-3 text-xs text-danger"
          >
            <p className="font-semibold">
              Một số món vượt tồn phục vụ hiện tại:
            </p>
            <ul className="mt-1 list-inside list-disc space-y-0.5 text-[11px]">
              {stockIssues.map((issue) => (
                <li key={issue.productId}>
                  {issue.productName}:{" "}
                  {issue.reason === "OUT_OF_STOCK"
                    ? "tạm hết"
                    : `còn tối đa ${formatQuantity(issue.availableQuantity)} ${issue.unitSymbol}`}
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={clampItemsToAvailable}
              className="press-feedback mt-2 inline-flex rounded-full bg-danger px-3 py-1 text-[11px] font-semibold text-white"
            >
              Điều chỉnh tự động
            </button>
          </div>
        ) : null}

        {/* Items list or empty state */}
        {items.length === 0 ? (
          <div className="py-10 text-center">
            <div className="mx-auto mb-2.5 flex h-11 w-11 items-center justify-center rounded-2xl bg-black/5 text-muted">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-5 w-5"
                aria-hidden="true"
              >
                <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
                <path d="M3 6h18" />
                <path d="M16 10a4 4 0 0 1-8 0" />
              </svg>
            </div>
            <p className="text-sm font-semibold text-foreground">
              Chưa có món nào
            </p>
            <p className="mt-1 text-xs text-muted">
              Chạm nút + trên món ăn để thêm vào đơn.
            </p>
          </div>
        ) : (
          <>
            <div className="max-h-[44vh] divide-y divide-black/6 overflow-y-auto pr-1">
              {items.map((item) => {
                const unitLabel = formatServingUnit({
                  name: item.unitName,
                  symbol: item.unitSymbol,
                }).label;
                const lineTotal = calculateLineTotal(
                  item.unitPrice,
                  item.quantity,
                );
                const reachedMax =
                  !item.inStock ||
                  (item.maxQuantity !== null &&
                    item.quantity >= item.maxQuantity);
                const noteVisible =
                  Boolean(openNoteIds[item.productId]) || Boolean(item.note);

                return (
                  <div key={item.productId} className="py-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <Link
                          href={`/menu/${item.productId}`}
                          className="line-clamp-1 text-[13px] font-semibold text-foreground hover:text-brand"
                        >
                          {item.name}
                        </Link>
                        <p className="mt-0.5 text-[11px] text-muted">
                          {formatVnd(item.unitPrice)} / {unitLabel}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeItem(item.productId)}
                        aria-label={`Xóa ${item.name}`}
                        className="press-feedback flex size-11 shrink-0 items-center justify-center rounded-full text-sm text-muted hover:bg-black/6 hover:text-foreground"
                      >
                        ×
                      </button>
                    </div>

                    <div className="mt-2 flex items-center justify-between gap-2">
                      <div className="inline-flex items-center rounded-full border border-black/8 bg-white/80 p-0.5">
                        <button
                          type="button"
                          onClick={() => decrementItem(item.productId)}
                          aria-label={`Giảm ${item.name}`}
                          className="press-feedback flex size-11 items-center justify-center rounded-full bg-black/5 text-xs font-bold text-foreground"
                        >
                          −
                        </button>
                        <span className="min-w-11 px-1.5 text-center text-[11.5px] font-bold tabular-nums text-foreground">
                          {formatQuantity(item.quantity)} {unitLabel}
                        </span>
                        <button
                          type="button"
                          onClick={() => incrementItem(item.productId)}
                          disabled={reachedMax}
                          aria-label={`Tăng ${item.name}`}
                          className="press-feedback flex size-11 items-center justify-center rounded-full bg-black/5 text-xs font-bold text-foreground disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          +
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => toggleItemNote(item.productId)}
                          className="text-[11px] font-medium text-muted hover:text-brand"
                        >
                          {noteVisible ? "Ẩn ghi chú" : "+ Ghi chú"}
                        </button>
                        <span className="text-[13px] font-bold tabular-nums text-foreground">
                          {formatVnd(lineTotal)}
                        </span>
                      </div>
                    </div>

                    {noteVisible ? (
                      <input
                        type="text"
                        maxLength={MAX_ITEM_NOTE_LENGTH}
                        value={item.note}
                        onChange={(e) =>
                          setItemNote(item.productId, e.target.value)
                        }
                        aria-label={`Ghi chú cho ${item.name}`}
                        placeholder="Ghi chú món (cắt sẵn, ít cay...)"
                        className="mt-2 h-8 w-full rounded-xl border border-black/10 bg-white/80 px-2.5 text-[11.5px] text-foreground placeholder:text-muted-soft focus:border-brand focus:bg-white focus:outline-none"
                      />
                    ) : null}
                  </div>
                );
              })}
            </div>

            {/* Order Note Toggle */}
            <div className="border-t border-black/7 pt-3">
              {showOrderNote || orderNote ? (
                <div>
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="tray-order-note"
                      className="text-[11.5px] font-medium text-muted"
                    >
                      Ghi chú chung
                    </label>
                    {!orderNote ? (
                      <button
                        type="button"
                        onClick={() => setShowOrderNote(false)}
                        className="text-[11px] text-muted hover:text-foreground"
                      >
                        Đóng
                      </button>
                    ) : null}
                  </div>
                  <input
                    id="tray-order-note"
                    type="text"
                    maxLength={MAX_ORDER_NOTE_LENGTH}
                    value={orderNote}
                    onChange={(e) => setOrderNote(e.target.value)}
                    placeholder="Ví dụ: Mang ra cùng lúc..."
                    className="mt-1 h-8.5 w-full rounded-xl border border-black/10 bg-white/80 px-2.5 text-xs text-foreground placeholder:text-muted-soft focus:border-brand focus:bg-white focus:outline-none"
                  />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowOrderNote(true)}
                  className="text-xs font-medium text-muted hover:text-brand"
                >
                  + Thêm ghi chú chung cho đơn
                </button>
              )}
            </div>

            {/* Subtotal & Actions */}
            <div className="mt-3 space-y-3 border-t border-black/7 pt-3">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs text-muted">
                  Tạm tính ({lineCount} món)
                </span>
                <strong className="text-lg font-bold tabular-nums text-foreground">
                  {formatVnd(subtotal)}
                </strong>
              </div>

              {hasStockIssues ? (
                <button
                  type="button"
                  disabled
                  className="flex h-10.5 w-full cursor-not-allowed items-center justify-center rounded-2xl bg-black/8 px-4 text-xs font-semibold text-muted"
                >
                  Điều chỉnh số lượng trước khi đặt
                </button>
              ) : (
                <Link
                  href="/checkout"
                  className="primary-action press-feedback flex h-10.5 w-full items-center justify-center rounded-2xl px-4 text-sm font-semibold text-white"
                >
                  Tiến hành đặt món →
                </Link>
              )}

              <div className="flex items-center justify-between text-xs">
                <Link
                  href="/cart"
                  className="font-medium text-muted hover:text-foreground"
                >
                  Xem chi tiết giỏ
                </Link>
                <button
                  type="button"
                  onClick={clearCart}
                  className="font-medium text-muted hover:text-danger"
                >
                  Xóa giỏ
                </button>
              </div>
            </div>
          </>
        )}
      </aside>

      <TableSelectorModal
        open={tableModalOpen}
        onClose={() => setTableModalOpen(false)}
      />
    </>
  );
}
