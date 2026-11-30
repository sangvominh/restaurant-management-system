"use client";

import Link from "next/link";
import { EmptyStateCard } from "@/components/ui-states";
import { useCart } from "@/context/cart-context";
import { formatQuantity, formatVnd } from "@/lib/format";

/**
 * Trang điểm nối bàn giao dữ liệu giỏ hàng (`toOrderDraftPayload()`)
 * cho luồng Xác nhận đặt món & Gửi đơn (`POST /api/public/orders`).
 */
export default function CheckoutHandoffPage() {
  const { items, tableCode, subtotal, toOrderDraftPayload } = useCart();
  const payload = toOrderDraftPayload();

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
        <EmptyStateCard
          title="Chưa có món để xác nhận đặt"
          description="Giỏ hàng hiện đang trống. Hãy chọn món từ thực đơn trước khi xác nhận đặt món."
          actionLabel="Mở thực đơn"
          actionHref="/menu"
        />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5 px-4 py-6 sm:px-6 lg:px-8">
      <Link
        href="/cart"
        className="inline-flex items-center gap-1.5 text-xs font-bold text-[#a33f10] hover:underline"
      >
        <span aria-hidden="true">←</span>
        <span>Quay lại giỏ hàng</span>
      </Link>

      <section className="space-y-4 rounded-2xl border border-[#e8dfd3] bg-white p-5 shadow-[0_4px_20px_rgba(31,23,18,0.04)] sm:p-6">
        <span className="inline-block rounded-full bg-[#fceee6] px-2.5 py-0.5 text-[11px] font-bold text-[#a33f10]">
          XÁC NHẬN ĐẶT MÓN
        </span>

        <h1 className="text-xl font-extrabold text-[#1f1712] sm:text-2xl">
          Kiểm tra đơn đặt món
        </h1>

        <p className="text-xs leading-relaxed text-[#6b5d53] sm:text-sm">
          Dữ liệu giỏ hàng đã chuẩn định dạng API{" "}
          <code className="rounded bg-[#f4ede4] px-1.5 py-0.5 font-mono text-xs text-[#8a3208]">
            POST /api/public/orders
          </code>{" "}
          sẵn sàng tích hợp bước xác nhận mã bàn và gửi đơn.
        </p>

        <div className="space-y-2 rounded-xl bg-[#f9f4ed] p-4 text-xs sm:text-sm">
          <p className="font-bold text-[#1f1712]">
            • Hình thức:{" "}
            {tableCode ? `Phục vụ tại bàn (${tableCode})` : "Chưa chọn bàn / Mang đi"}
          </p>
          <p className="font-bold text-[#1f1712]">
            • Tổng tạm tính: {formatVnd(subtotal)}
          </p>
          <ul className="space-y-1 pt-1 text-[#54463d]">
            {items.map((item) => (
              <li key={item.productId}>
                - {item.name}: {formatQuantity(item.quantity)} {item.unitSymbol}
                {item.note ? ` (${item.note})` : ""}
              </li>
            ))}
          </ul>
        </div>

        <pre className="overflow-x-auto rounded-xl bg-[#1f1712] p-4 font-mono text-xs text-[#f6ede2]">
          {JSON.stringify(payload, null, 2)}
        </pre>
      </section>
    </div>
  );
}
