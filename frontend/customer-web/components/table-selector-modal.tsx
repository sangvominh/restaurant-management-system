"use client";

/**
 * FILE: table-selector-modal.tsx
 * VAI TRÒ: Hộp thoại (Modal) hiển thị thông tin phiên truy cập QR/thiết bị và cho phép khách nhập mã bàn hoặc chuyển sang chế độ đặt mang đi.
 * LUỒNG NGHIỆP VỤ: Thuộc luồng chọn bàn/hình thức phục vụ; gọi lookupDiningTableStrict (lib/api.ts), cập nhật CartContext và SessionContext.
 */

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useCart } from "@/context/cart-context";
import { useSession } from "@/context/session-context";
import { ApiError, lookupDiningTableStrict } from "@/lib/api";
import {
  formatDeviceBadge,
  formatEntryClock,
  triggerHaptic,
} from "@/lib/device";
import { formatTableDisplayLabel } from "@/lib/format";

interface TableSelectorModalProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Component nội dung hộp thoại chọn bàn: hiển thị trạng thái phiên hiện tại, xác thực mã bàn với server hoặc chuyển sang mang đi.
 */
function TableSelectorDialogContent({ onClose }: { onClose: () => void }) {
  const { tableCode, tableName, tableArea, setDiningTable } = useCart();
  const { session, markTableSelected } = useSession();
  const [inputCode, setInputCode] = useState(tableCode);
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  /**
   * Xử lý xác thực mã bàn người dùng nhập bằng API lookupDiningTableStrict và lưu vào giỏ + phiên.
   */
  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // Bước 1: Kiểm tra mã bàn không được để trống
    const trimmed = inputCode.trim();
    if (!trimmed) {
      setStatusMessage("Vui lòng nhập mã bàn hoặc chọn Mang đi.");
      return;
    }

    setSubmitting(true);
    setStatusMessage(null);
    try {
      // Bước 2: Gọi API kiểm tra bàn tồn tại và đang hoạt động
      const resolved = await lookupDiningTableStrict(trimmed);
      setDiningTable(resolved);
      markTableSelected({ source: "manual", verified: true, error: null });
      triggerHaptic(15);
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.statusCode === 0) {
          // Mất kết nối mạng: vẫn cho phép ghi nhận tạm mã bàn kèm cảnh báo
          setDiningTable({ code: trimmed, name: trimmed });
          markTableSelected({
            source: "manual",
            verified: false,
            error: err.message,
          });
          onClose();
          return;
        }
        setStatusMessage(err.message);
      } else {
        setStatusMessage("Không thể kiểm tra mã bàn lúc này. Vui lòng thử lại.");
      }
      triggerHaptic([18, 30, 18]);
    } finally {
      setSubmitting(false);
    }
  };

  /**
   * Chuyển hình thức phục vụ sang "Đặt mang đi" (xóa bàn đang gắn khỏi giỏ và phiên).
   */
  const handleSelectTakeaway = () => {
    setDiningTable(null);
    markTableSelected({ source: "takeaway", verified: true, error: null });
    triggerHaptic(10);
    onClose();
  };

  const hasTable = Boolean(tableCode);
  const currentLabel = hasTable
    ? formatTableDisplayLabel(tableName, tableCode, tableArea)
    : "Đang chọn: Mang đi";
  const entryClock = formatEntryClock(
    session.tableScannedAt || session.enteredAt,
  );
  const deviceBadge = formatDeviceBadge(session.device);
  const sourceLabel =
    session.entrySource === "qr"
      ? "Quét mã QR tại bàn"
      : session.entrySource === "manual"
        ? "Chọn mã bàn thủ công"
        : "Đặt mang đi";

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/35 p-0 sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="table-modal-title"
    >
      <div
        className="surface-sheet animate-sheet-up w-full max-w-md rounded-t-[30px] p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:rounded-[30px] sm:pb-5"
        onClick={(event) => event.stopPropagation()}
      >
        {/* iOS Bottom Sheet Grabber */}
        <div className="mx-auto mb-3.5 h-1.5 w-10 rounded-full bg-black/15 sm:hidden" />

        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="table-modal-title"
              className="text-[18px] font-bold tracking-[-0.02em] text-foreground"
            >
              Thông tin bàn &amp; Phiên
            </h2>
            <p className="mt-0.5 text-xs text-muted">{currentLabel}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại chọn bàn"
            className="press-feedback flex h-8 w-8 items-center justify-center rounded-full bg-black/6 text-base font-semibold text-muted hover:bg-black/10 hover:text-foreground"
          >
            ×
          </button>
        </div>

        {/* Auto-detected QR & Device Session Card */}
        <div className="mt-4 rounded-2xl border border-black/6 bg-white/75 p-3.5 text-xs shadow-xs">
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-black/6">
            <span className="font-semibold text-foreground">
              Phiên truy cập tự động
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                hasTable && session.tableVerified
                  ? "bg-[#34C759]/14 text-[#248A3D]"
                  : hasTable && session.tableVerificationError
                    ? "bg-[#FF9500]/16 text-[#C96A00]"
                    : "bg-black/6 text-muted"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  hasTable && session.tableVerified
                    ? "bg-[#34C759]"
                    : hasTable && session.tableVerificationError
                      ? "bg-[#FF9500]"
                      : "bg-muted-soft"
                }`}
              />
              {hasTable
                ? session.tableVerified
                  ? "Đã xác thực bàn"
                  : "Chưa xác thực"
                : "Mang đi"}
            </span>
          </div>

          <dl className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-2 text-[11.5px]">
            <div>
              <dt className="text-muted-soft">Nguồn vào</dt>
              <dd className="mt-0.5 font-semibold text-foreground">
                {sourceLabel}
              </dd>
            </div>
            <div>
              <dt className="text-muted-soft">Thời điểm vào</dt>
              <dd className="mt-0.5 font-semibold tabular-nums text-foreground">
                {entryClock || "Vừa xong"}
              </dd>
            </div>
            <div>
              <dt className="text-muted-soft">Hệ điều hành</dt>
              <dd className="mt-0.5 font-semibold text-foreground">
                {deviceBadge}
              </dd>
            </div>
            <div>
              <dt className="text-muted-soft">Trình duyệt</dt>
              <dd className="mt-0.5 font-semibold text-foreground">
                {session.device.browser}
                {session.device.isStandalonePwa ? " · PWA" : ""}
              </dd>
            </div>
          </dl>

          {hasTable && session.tableVerificationError ? (
            <p className="mt-2.5 rounded-xl bg-[#FF9500]/12 px-2.5 py-1.5 text-[11px] font-medium text-[#A15400]">
              {session.tableVerificationError}
            </p>
          ) : null}
        </div>

        {/* Switch Table / Takeaway Form */}
        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div>
            <label
              htmlFor="table-code-input"
              className="block text-xs font-semibold text-foreground"
            >
              Nhập hoặc đổi mã bàn tại quán
            </label>
            <input
              ref={inputRef}
              id="table-code-input"
              type="text"
              maxLength={60}
              value={inputCode}
              onChange={(event) => {
                setInputCode(event.target.value);
                if (statusMessage) setStatusMessage(null);
              }}
              placeholder="Ví dụ: BBQ-A01, Bàn 02..."
              className="mt-1.5 h-11 w-full rounded-2xl border border-black/10 bg-white/85 px-3.5 text-foreground placeholder:text-muted-soft focus:border-brand focus:bg-white focus:outline-none sm:text-sm"
            />
            {statusMessage ? (
              <p className="mt-1.5 text-xs font-medium text-danger">
                {statusMessage}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-2 pt-1 sm:flex-row">
            <button
              type="submit"
              disabled={submitting}
              className="primary-action press-feedback inline-flex h-11 flex-1 items-center justify-center rounded-2xl px-4 text-sm font-semibold text-white disabled:opacity-60"
            >
              {submitting ? "Đang kiểm tra bàn..." : "Xác nhận bàn"}
            </button>
            <button
              type="button"
              onClick={handleSelectTakeaway}
              className={`press-feedback inline-flex h-11 items-center justify-center rounded-2xl border px-4 text-sm font-semibold ${
                !tableCode
                  ? "border-brand/40 bg-brand/10 text-brand"
                  : "border-black/10 bg-white/75 text-foreground hover:bg-white"
              }`}
            >
              Đặt mang đi
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/**
 * Component Modal chọn bàn: chỉ mount nội dung hộp thoại khi prop open === true.
 */
export function TableSelectorModal({ open, onClose }: TableSelectorModalProps) {
  if (!open) return null;
  return <TableSelectorDialogContent onClose={onClose} />;
}
