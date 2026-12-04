"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerClose, DrawerContent, DrawerTitle, DrawerTrigger } from "@/components/ui/drawer";
import { ProductImage } from "@/components/product-image";
import { useCart } from "@/context/cart-context";
import { triggerHaptic } from "@/lib/device";
import { calculateLineTotal, formatQuantity, formatVnd } from "@/lib/format";

export function MobileCartBar() {
  const { items, lineCount, subtotal } = useCart();
  const [previewOpen, setPreviewOpen] = useState(false);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1024px)");
    const closeOnDesktop = () => {
      if (desktop.matches) setPreviewOpen(false);
    };
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, []);

  if (lineCount === 0) return null;

  return (
    <Drawer open={previewOpen} onOpenChange={setPreviewOpen}>
      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(4.75rem+max(0.75rem,env(safe-area-inset-bottom)))] z-40 px-3 lg:hidden">
        <div className="pointer-events-auto mx-auto flex min-h-14 max-w-md items-center justify-between gap-2 overflow-hidden rounded-2xl border border-neutral-200/80 bg-white p-1.5 pl-3 shadow-lg">
          <div className="flex min-w-0 items-center gap-2">
            <span className="relative mr-1.5 shrink-0">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" className="size-6" aria-hidden="true">
                <path d="M5 7h14l1 14H4L5 7Z" /><path d="M9 9V6a3 3 0 0 1 6 0v3" />
              </svg>
              <Badge className="absolute -top-1 -right-2 min-w-4 justify-center bg-brand px-1 text-[10px] leading-tight text-white">{lineCount}</Badge>
            </span>
            <strong className="truncate text-sm font-semibold tabular-nums">{formatVnd(subtotal)}</strong>
          </div>
          <DrawerTrigger asChild>
            <Button type="button" onClick={() => triggerHaptic(10)} className="rounded-xl">Xem giỏ</Button>
          </DrawerTrigger>
        </div>
      </div>
      <DrawerContent aria-describedby={undefined}>
        <header className="flex shrink-0 items-center justify-between border-b border-hairline-soft px-5 pt-2 pb-2">
          <DrawerTitle className="text-display-lg font-semibold">Giỏ món</DrawerTitle>
          <DrawerClose asChild>
            <Button type="button" variant="secondary" size="icon" aria-label="Đóng giỏ món" className="rounded-full text-xl">
              <span aria-hidden="true">×</span>
            </Button>
          </DrawerClose>
        </header>
        <ul className="min-h-0 divide-y divide-hairline-soft overflow-y-auto overscroll-contain px-5">
          {items.map((item) => (
            <li key={item.productId} className="flex items-center gap-3 py-3">
              <ProductImage imageUrl={item.imageUrl} alt={item.name} categoryName={item.categoryName} className="size-14 shrink-0 rounded-control" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{item.name}</p>
                <p className="text-body-sm tabular-nums text-muted">
                  {formatQuantity(item.quantity)} {item.unitSymbol}
                </p>
              </div>
              <span className="shrink-0 text-body-sm font-semibold tabular-nums">
                {formatVnd(calculateLineTotal(item.unitPrice, item.quantity))}
              </span>
            </li>
          ))}
        </ul>
        <div className="border-t border-hairline-soft px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <div className="mb-3 flex justify-between gap-3 text-title-md">
            <span>Tạm tính</span>
            <strong className="tabular-nums">{formatVnd(subtotal)}</strong>
          </div>
          <Link
            href="/cart"
            onClick={() => setPreviewOpen(false)}
            className="primary-action press-feedback flex items-center justify-center rounded-control px-4 font-semibold"
          >
            Xem giỏ món
          </Link>
        </div>
      </DrawerContent>
    </Drawer>
  );
}
