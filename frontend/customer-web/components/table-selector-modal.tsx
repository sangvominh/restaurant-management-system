"use client";

/**
 * FILE: table-selector-modal.tsx
 * VAI TRÒ: Hộp thoại gọn gàng cho khách trên web chọn "Đặt mang đi" hoặc nhập mã bàn ngồi tại quán.
 */

import { useEffect, useState, type FormEvent } from "react";
import { useCart } from "@/context/cart-context";
import { useSession } from "@/context/session-context";
import { ApiError, lookupDiningTableStrict } from "@/lib/api";
import { triggerHaptic } from "@/lib/device";
import { formatTableDisplayLabel } from "@/lib/format";

interface TableSelectorModalProps {
  open: boolean;
  onClose: () => void;
}

function TableSelectorDialogContent({ onClose }: { onClose: () => void }) {
  const { tableCode, tableName, tableArea, setDiningTable } = useCart();
  const { markTableSelected } = useSession();
  const [inputCode, setInputCode] = useState(tableCode);
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = inputCode.trim();
    if (!trimmed) {
      setStatusMessage("Vui lòng nhập mã bàn.");
      return;
    }

    setSubmitting(true);
    setStatusMessage(null);
    try {
      const resolved = await lookupDiningTableStrict(trimmed);
      setDiningTable(resolved);
      markTableSelected({ source: "manual", verified: true, error: null });
      triggerHaptic(15);
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setStatusMessage(err.message);
      } else {
        setStatusMessage("Không tìm thấy bàn này. Vui lòng kiểm tra lại mã bàn.");
      }
      triggerHaptic([18, 30, 18]);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSelectTakeaway = () => {
    setDiningTable(null);
    markTableSelected({ source: "takeaway", verified: true, error: null });
    triggerHaptic(10);
    onClose();
  };

  const hasTable = Boolean(tableCode);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Chọn hình thức dùng bữa"
    >
      <div
        className="w-full max-w-md rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 pb-4">
          <h2 className="text-lg font-bold text-neutral-900">Hình thức dùng bữa</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-neutral-100 text-neutral-600 hover:bg-neutral-200"
          >
            ✕
          </button>
        </div>

        <button
          type="button"
          onClick={handleSelectTakeaway}
          className={`flex w-full items-center justify-between rounded-2xl border-2 px-4 py-3.5 text-left transition ${
            !hasTable
              ? "border-[#d93025] bg-red-50/60"
              : "border-neutral-200 bg-white hover:border-neutral-300"
          }`}
        >
          <div>
            <div className="text-sm font-bold text-neutral-900">Đặt mang đi</div>
            <div className="text-xs text-neutral-500">Nhận món trực tiếp tại quầy</div>
          </div>
          {!hasTable && <span className="text-sm font-bold text-[#d93025]">✓</span>}
        </button>

        <div className="mt-4 rounded-2xl border border-neutral-200 p-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-sm font-bold text-neutral-900">Ngồi tại bàn</span>
            {hasTable && (
              <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                {formatTableDisplayLabel(tableName, tableCode, tableArea)}
              </span>
            )}
          </div>
          <p className="mb-3 text-xs text-neutral-500">
            Quét mã QR trên bàn bằng camera điện thoại hoặc nhập mã bàn bên dưới.
          </p>

          <form onSubmit={handleSubmit} className="flex gap-2">
            <input
              type="text"
              value={inputCode}
              onChange={(e) => {
                setInputCode(e.target.value);
                if (statusMessage) setStatusMessage(null);
              }}
              placeholder="Nhập mã bàn..."
              className="flex-1 rounded-xl border border-neutral-300 px-3.5 py-2.5 text-sm outline-none focus:border-[#d93025] focus:ring-2 focus:ring-[#d93025]/15"
            />
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-[#d93025] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#b71c1c] disabled:opacity-60"
            >
              {submitting ? "Đang tìm…" : "Xác nhận"}
            </button>
          </form>

          {statusMessage && (
            <p className="mt-2 text-xs font-medium text-red-600" role="alert">
              {statusMessage}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

export function TableSelectorModal({ open, onClose }: TableSelectorModalProps) {
  if (!open) return null;
  return <TableSelectorDialogContent onClose={onClose} />;
}
