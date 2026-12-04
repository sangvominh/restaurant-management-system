"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCart } from "@/context/cart-context";
import { useSession } from "@/context/session-context";
import { triggerHaptic } from "@/lib/device";

const MOBILE_TABS = [
  { href: "/", label: "Thực đơn" },
  { href: "/search", label: "Tìm kiếm" },
  { href: "/orders", label: "Đơn hàng" },
  { href: "/cart", label: "Giỏ món" },
] as const;

function isTabActive(pathname: string, href: string): boolean {
  if (href === "/") {
    return pathname === "/" || pathname === "/menu";
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

function TabIcon({
  href,
  active,
}: {
  href: (typeof MOBILE_TABS)[number]["href"];
  active: boolean;
}) {
  const strokeWidth = active ? 2.3 : 1.85;

  if (href === "/") {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-5 w-5"
        aria-hidden="true"
      >
        <path d="M12 2c1.8 2.6 3.5 4.7 3.5 7.4a3.5 3.5 0 1 1-7 0C8.5 6.7 10.2 4.6 12 2Z" />
        <path d="M4 14h16" />
        <path d="M6 14a6 6 0 0 0 12 0" />
        <path d="M8.5 20 7 22" />
        <path d="M15.5 20 17 22" />
      </svg>
    );
  }

  if (href === "/search") {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-5 w-5"
        aria-hidden="true"
      >
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </svg>
    );
  }

  if (href === "/orders") {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-5 w-5"
        aria-hidden="true"
      >
        <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
        <rect x="9" y="3" width="6" height="4" rx="1.5" />
        <path d="M9 12h6" />
        <path d="M9 16h4" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-5 w-5"
      aria-hidden="true"
    >
      <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
      <path d="M3 6h18" />
      <path d="M16 10a4 4 0 0 1-8 0" />
    </svg>
  );
}

/**
 * Floating Liquid Glass Bottom Tab Bar (phong cách iOS 26) cho điện thoại.
 * Ẩn tự động ở trang chi tiết món & trang checkout (vốn có thanh action riêng ở đáy).
 */
export function MobileTabBar() {
  const pathname = usePathname() || "/";
  const { lineCount } = useCart();
  const { activeOrderCount } = useSession();

  const hideOnFocusedFlows =
    pathname.startsWith("/menu/") || pathname === "/checkout";

  if (hideOnFocusedFlows) return null;

  return (
    <nav
      aria-label="Thanh điều hướng di động"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 mx-3 mb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden"
    >
      <div className="pointer-events-auto mx-auto grid max-w-md grid-cols-4 items-center gap-1 rounded-full border border-neutral-200/70 bg-white/85 px-2 py-1.5 shadow-lg backdrop-blur-xl">
        {MOBILE_TABS.map((tab) => {
          const active = isTabActive(pathname, tab.href);
          const badge =
            tab.href === "/cart"
              ? lineCount
              : tab.href === "/orders"
                ? activeOrderCount
                : 0;

          return (
            <Link
              key={tab.href}
              href={tab.href}
              onClick={() => triggerHaptic(8)}
              aria-current={active ? "page" : undefined}
              className={`press-feedback relative flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-[22px] py-1.5 text-[10.5px] font-semibold ${
                active
                  ? "bg-brand/10 text-brand"
                  : "text-muted"
              }`}
            >
              <span className="relative">
                <TabIcon href={tab.href} active={active} />
                {badge > 0 ? (
                  <span
                    className={`absolute -top-1.5 -right-2.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[9.5px] font-bold text-white tabular-nums shadow-sm ${
                      tab.href === "/orders" ? "bg-[#34C759]" : "bg-brand"
                    }`}
                  >
                    {badge > 99 ? "99+" : badge}
                  </span>
                ) : null}
              </span>
              <span className="leading-none">{tab.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
