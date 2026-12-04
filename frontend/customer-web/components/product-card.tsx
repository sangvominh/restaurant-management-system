"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ProductImage } from "@/components/product-image";
import { useCart } from "@/context/cart-context";
import { triggerHaptic } from "@/lib/device";
import {
  formatQuantity,
  formatServingUnit,
  formatVnd,
  getMaxOrderableQty,
  isLowStockProduct,
  normalizeVietnamese,
} from "@/lib/format";
import type { ProductItem } from "@/lib/types";

interface ProductCardProps {
  product: ProductItem;
  highlightQuery?: string;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function renderHighlightedText(text: string, query?: string): ReactNode {
  const cleaned = query?.trim();
  if (!cleaned) return text;

  const regex = new RegExp(`(${escapeRegExp(cleaned)})`, "gi");
  const parts = text.split(regex);
  if (parts.length <= 1) {
    if (normalizeVietnamese(text).includes(normalizeVietnamese(cleaned))) {
      return text;
    }
    return text;
  }

  return parts.map((part, idx) =>
    part.toLowerCase() === cleaned.toLowerCase() ? (
      <mark
        key={`${part}-${idx}`}
        className="rounded-md bg-brand/12 px-0.5 font-semibold text-brand"
      >
        {part}
      </mark>
    ) : (
      <span key={`${part}-${idx}`}>{part}</span>
    ),
  );
}

export function ProductCard({ product, highlightQuery }: ProductCardProps) {
  const { getItemQuantity, addItem, incrementItem, decrementItem } = useCart();

  const maxOrderable = getMaxOrderableQty(product);
  const isAvailable = product.inStock && maxOrderable > 0;
  const isLowStock = isAvailable && isLowStockProduct(product);
  const qtyInCart = getItemQuantity(product.id);
  const servingUnit = formatServingUnit(product.unit);

  return (
    <article className="group flex min-w-0 items-center gap-3 border-b border-neutral-100 py-3 last:border-b-0">
      <Link href={`/menu/${product.id}`} scroll={false} tabIndex={-1} aria-hidden="true" className="size-[72px] shrink-0 overflow-hidden rounded-xl">
        <ProductImage imageUrl={product.imageUrl} alt="" dimmed={!isAvailable} className="size-full" />
      </Link>
      <div className="min-w-0 flex-1">
        <Link href={`/menu/${product.id}`} scroll={false} className="line-clamp-2 text-sm font-semibold leading-snug text-neutral-950 hover:text-brand">
          {renderHighlightedText(product.name, highlightQuery)}
        </Link>
        {product.description?.trim() ? <p className="mt-0.5 line-clamp-1 text-xs text-muted">{product.description.trim()}</p> : null}
        <p className="mt-1 text-sm font-medium tabular-nums">
          {formatVnd(product.sellingPrice)}
          <span className="ml-1 text-xs text-muted">/ {servingUnit.label}</span>
        </p>
        {!isAvailable ? <Badge className="mt-1">Tạm hết</Badge> : isLowStock ? <Badge className="mt-1 bg-amber-50 text-amber-900">Sắp hết</Badge> : null}
      </div>
      <div className="flex shrink-0 flex-col items-center gap-0.5">
        <Button
          type="button"
          size="icon-sm"
          className="rounded-full text-lg leading-none"
          disabled={!isAvailable || qtyInCart >= maxOrderable}
          aria-label={`Thêm ${product.name} vào giỏ`}
          onClick={() => {
            if (qtyInCart > 0) {
              incrementItem(product.id);
              triggerHaptic(10);
            } else {
              addItem(product);
              triggerHaptic(12);
            }
          }}
        >+</Button>
        {isAvailable && qtyInCart > 0 ? (
          <>
            <span className="text-[11px] font-medium tabular-nums">{formatQuantity(qtyInCart)}</span>
            <Button type="button" size="icon-sm" variant="secondary" className="rounded-full" aria-label={`Giảm số lượng ${product.name}`} onClick={() => { decrementItem(product.id); triggerHaptic(8); }}>−</Button>
          </>
        ) : null}
      </div>
    </article>
  );
}
