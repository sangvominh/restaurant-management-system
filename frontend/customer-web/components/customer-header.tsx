"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { TableSelectorModal } from "@/components/table-selector-modal";
import { useCart } from "@/context/cart-context";
import { useSession } from "@/context/session-context";
import { formatEntryClock } from "@/lib/device";
import { formatTableDisplayLabel } from "@/lib/format";

const DESKTOP_NAV_ITEMS = [
  { href: "/", label: "Thực đơn" },
  { href: "/menu", label: "Danh mục" },
  { href: "/search", label: "Tìm kiếm" },
  { href: "/orders", label: "Đơn của tôi" },
] as const;

function isNavActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  if (href === "/menu") {
    return pathname === "/menu" || pathname.startsWith("/menu/");
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function CustomerHeader() {
  const pathname = usePathname() || "/";
  const { lineCount, tableCode, tableName, tableArea } = useCart();
  const { session, isResolvingQrTable, activeOrderCount } = useSession();
  const [tableModalOpen, setTableModalOpen] = useState(false);

  const hasTable = Boolean(tableCode);
  const tablePillLabel = isResolvingQrTable
    ? "Đang nhận diện bàn..."
    : hasTable
      ? formatTableDisplayLabel(tableName, tableCode, tableArea)
      : "Chọn bàn / Mang đi";

  const entryClock = formatEntryClock(
    session.tableScannedAt || session.enteredAt,
  );
  const hasTableIssue = hasTable && Boolean(session.tableVerificationError);

  if (pathname === "/") return null;

  return (
    <>
      <header className="surface-header sticky top-0 z-40 pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex h-[54px] w-full max-w-[1440px] items-center justify-between gap-2 px-3.5 sm:px-6 lg:px-8">
          {/* Logo + Liquid Glass QR Table Session Pill */}
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <Link
              href="/"
              className="press-feedback flex shrink-0 items-center gap-2 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-[11px] bg-brand text-white">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="h-4 w-4"
                  aria-hidden="true"
                >
                  <path d="M12 2c1.8 2.6 3.5 4.7 3.5 7.4a3.5 3.5 0 1 1-7 0C8.5 6.7 10.2 4.6 12 2Z" />
                  <path d="M4 14h16" />
                  <path d="M6 14a6 6 0 0 0 12 0" />
                  <path d="M8.5 20 7 22" />
                  <path d="M15.5 20 17 22" />
                </svg>
              </span>
              <span className="text-[15.5px] font-bold tracking-[-0.02em] text-foreground">
                bbqHouse
              </span>
            </Link>

            <button
              type="button"
              onClick={() => setTableModalOpen(true)}
              aria-label={`Thông tin bàn và phiên: ${tablePillLabel}`}
              className={`surface-pill press-feedback inline-flex h-8.5 max-w-[195px] items-center gap-1.5 rounded-full px-2.5 text-[12px] font-semibold sm:max-w-[290px] sm:px-3 ${
                hasTableIssue
                  ? "text-[#C96A00]"
                  : hasTable
                    ? "text-foreground"
                    : "text-muted"
              }`}
            >
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  isResolvingQrTable
                    ? "animate-pulse bg-[#007AFF]"
                    : hasTableIssue
                      ? "bg-[#FF9500]"
                      : hasTable
                        ? "bg-[#34C759] shadow-[0_0_0_3px_rgba(52,199,89,0.2)]"
                        : "bg-muted-soft"
                }`}
                aria-hidden="true"
              />
              <span className="truncate">{tablePillLabel}</span>
              {hasTable && entryClock ? (
                <span className="hidden shrink-0 text-[11px] font-medium text-muted sm:inline">
                  · {entryClock}
                </span>
              ) : null}
              <svg
                viewBox="0 0 20 20"
                fill="currentColor"
                className="h-3.5 w-3.5 shrink-0 text-muted-soft"
                aria-hidden="true"
              >
                <path
                  fillRule="evenodd"
                  d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.168l3.71-3.938a.75.75 0 1 1 1.08 1.04l-4.25 4.5a.75.75 0 0 1-1.08 0l-4.25-4.5a.75.75 0 0 1 .02-1.06Z"
                  clipRule="evenodd"
                />
              </svg>
            </button>
          </div>

          {/* Right Actions: Desktop Nav + Mobile Orders Quick Pill + Desktop Cart */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <nav
              aria-label="Điều hướng chính"
              className="hidden items-center gap-1 lg:flex"
            >
              {DESKTOP_NAV_ITEMS.map((item) => {
                const active = isNavActive(pathname, item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`press-feedback relative inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-medium ${
                      active
                        ? "surface-pill font-semibold text-brand"
                        : "text-muted hover:bg-white/55 hover:text-foreground"
                    }`}
                  >
                    <span>{item.label}</span>
                    {item.href === "/orders" && activeOrderCount > 0 ? (
                      <span className="inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-[#34C759] px-1 text-[10px] font-bold text-white tabular-nums">
                        {activeOrderCount}
                      </span>
                    ) : null}
                  </Link>
                );
              })}
            </nav>

            {/* Mobile: Nút xem nhanh thông tin phiên / đơn đang chờ */}
            {activeOrderCount > 0 ? (
              <Link
                href="/orders"
                aria-label={`Đang theo dõi ${activeOrderCount} đơn`}
                className="surface-pill press-feedback inline-flex h-8.5 items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-semibold text-[#248A3D] lg:hidden"
              >
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#34C759]" />
                <span>{activeOrderCount} đơn</span>
              </Link>
            ) : null}

            {/* Desktop Cart Button */}
            <Link
              href="/cart"
              aria-label={`Giỏ món, hiện có ${lineCount} món`}
              className={`press-feedback hidden h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold lg:inline-flex ${
                pathname === "/cart" || lineCount > 0
                  ? "primary-action text-white"
                  : "surface-pill text-foreground"
              }`}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-3.5 w-3.5 shrink-0"
                aria-hidden="true"
              >
                <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
                <path d="M3 6h18" />
                <path d="M16 10a4 4 0 0 1-8 0" />
              </svg>
              <span>Giỏ món</span>
              {lineCount > 0 ? (
                <span className="inline-flex min-w-4.5 items-center justify-center rounded-full bg-white/25 px-1.5 py-0.5 text-[11px] font-bold tabular-nums">
                  {lineCount}
                </span>
              ) : null}
            </Link>
          </div>
        </div>
      </header>

      <TableSelectorModal
        open={tableModalOpen}
        onClose={() => setTableModalOpen(false)}
      />
    </>
  );
}

export function CustomerFooter() {
  return (
    <footer className="hidden border-t border-black/5 bg-white lg:block">
      <div className="mx-auto flex w-full max-w-[1440px] items-center justify-between gap-3 px-4 py-3 text-[12px] text-muted sm:px-6 lg:px-8">
        <span>bbqHouse · Đặt món qua QR tại bàn &amp; mang đi</span>
        <span>10:00 – 22:00</span>
      </div>
    </footer>
  );
}
