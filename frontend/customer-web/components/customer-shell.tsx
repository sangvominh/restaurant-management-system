"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { ChevronRight, ClipboardList, ShoppingBag, UserRound, UtensilsCrossed } from "./reference-icons";
import { CustomerFooter, CustomerHeader } from "./customer-header";
import { MobileTabBar } from "./mobile-tab-bar";
import { ReferenceCartDrawer } from "./reference-cart-drawer";
import { useCart } from "@/context/cart-context";
import { formatQuantity, formatVnd } from "@/lib/format";

export function CustomerShell({ children, dish }: { children: ReactNode; dish: ReactNode }) {
  const pathname = usePathname();
  const { lineCount, totalQuantity, subtotal } = useCart();
  const [cartOpen, setCartOpen] = useState(false);
  const account = pathname === "/account";
  const orders = pathname === "/orders" || pathname.startsWith("/orders/");
  const reference = account || orders || pathname === "/" || pathname === "/search" || pathname === "/menu" || pathname.startsWith("/menu/");

  if (!reference) return <>
    <CustomerHeader />
    <main className="flex-1">{children}</main>
    {dish}
    <CustomerFooter />
    <MobileTabBar />
  </>;

  return (
    <main className="app-frame">
      {children}
      {dish}
      <div className="floating-controls">
        {lineCount > 0 && (
          <button className="cart-bar" onClick={() => setCartOpen(true)}>
            <span className="cart-icon"><ShoppingBag size={22} /><span>{formatQuantity(totalQuantity)}</span></span>
            <span className="cart-label"><small>Giỏ hàng của bạn</small><strong>{formatVnd(subtotal)}</strong></span>
            <span className="cart-action">Xem giỏ <ChevronRight size={17} /></span>
          </button>
        )}
        <nav className="bottom-nav" aria-label="Điều hướng chính">
          {([
            { href: "/", name: "Thực đơn", icon: UtensilsCrossed, active: !account && !orders },
            { href: "/orders", name: "Đơn của tôi", icon: ClipboardList, active: orders },
            { href: "/account", name: "Tài khoản", icon: UserRound, active: account },
          ] as const).map(({ href, name, icon: Icon, active }) => (
            <Link key={href} href={href} className={active ? "nav-item active" : "nav-item"} aria-current={active ? "page" : undefined}>
              <Icon size={18} strokeWidth={active ? 2.4 : 1.8} /><span>{name}</span>
            </Link>
          ))}
        </nav>
      </div>
      {cartOpen && <ReferenceCartDrawer onOpenChange={setCartOpen} />}
    </main>
  );
}
