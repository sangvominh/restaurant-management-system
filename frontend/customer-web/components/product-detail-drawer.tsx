"use client";

import Link from "next/link";
import { useParams, usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { ProductImage } from "@/components/product-image";
import { ApiErrorState, EmptyStateCard } from "@/components/ui-states";
import { useCart } from "@/context/cart-context";
import { ApiError, fetchProductById } from "@/lib/api";
import { triggerHaptic } from "@/lib/device";
import {
  MAX_ITEM_NOTE_LENGTH,
  calculateLineTotal,
  cleanCategoryName,
  formatAvailableCount,
  formatQuantity,
  formatServingUnit,
  formatVnd,
  getDefaultAddQty,
  getMaxOrderableQty,
  getQuantityStep,
  getQuickQuantityPresets,
  isLowStockProduct,
  roundQuantity,
} from "@/lib/format";
import type { ProductItem } from "@/lib/types";

function ProductDetailSkeleton() {
  return (
    <div className="mx-auto w-full max-w-[1200px] px-3.5 py-5 sm:px-6 lg:px-8">
      <div className="mb-4 h-4 w-44 animate-pulse rounded-lg bg-black/7" />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:gap-7">
        <div className="aspect-[16/10] w-full animate-pulse rounded-[26px] bg-black/7 lg:col-span-6" />
        <div className="surface-card space-y-3.5 rounded-[26px] p-5 sm:p-6 lg:col-span-6">
          <div className="h-4 w-24 animate-pulse rounded-lg bg-black/7" />
          <div className="h-7 w-3/4 animate-pulse rounded-lg bg-black/7" />
          <div className="h-6 w-36 animate-pulse rounded-lg bg-black/7" />
          <div className="h-16 w-full animate-pulse rounded-2xl bg-black/5" />
          <div className="h-11 w-full animate-pulse rounded-2xl bg-black/7" />
        </div>
      </div>
    </div>
  );
}

function ProductDetailScreen({ onAdded }: { onAdded: () => void }) {
  const params = useParams<{ id: string }>();
  const productId = typeof params?.id === "string" ? params.id : "";

  const { getItemQuantity, getItem, addItem } = useCart();

  const [product, setProduct] = useState<ProductItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [quantity, setQuantity] = useState<number | null>(null);
  const [noteInput, setNoteInput] = useState<string | null>(null);

  useEffect(() => {
    if (!productId) return;
    const controller = new AbortController();

    async function loadDetail() {
      setLoading(true);
      setError(null);
      try {
        const data = await fetchProductById(productId, controller.signal);
        if (!controller.signal.aborted) {
          setProduct(data);
          setQuantity(null);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(
          err instanceof ApiError
            ? err
            : new ApiError("Không thể tải thông tin chi tiết món ăn.", 0),
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void loadDetail();
    return () => controller.abort();
  }, [productId, reloadKey]);

  if (loading) {
    return <ProductDetailSkeleton />;
  }

  if (error) {
    if (error.statusCode === 404 || error.statusCode === 400) {
      return (
        <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 lg:px-8">
          <EmptyStateCard
            title="Không tìm thấy món ăn"
            description="Món ăn này không tồn tại hoặc hiện đã ngừng phục vụ trên thực đơn."
            actionLabel="Quay lại thực đơn"
            actionHref="/"
          />
        </div>
      );
    }
    return (
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 lg:px-8">
        <ApiErrorState
          message={error.message}
          onRetry={() => setReloadKey((prev) => prev + 1)}
        />
      </div>
    );
  }

  if (!product) {
    return null;
  }

  const maxOrderable = getMaxOrderableQty(product);
  const qtyInCart = getItemQuantity(product.id);
  const existingItem = getItem(product.id);
  const remainingCanAdd = roundQuantity(Math.max(0, maxOrderable - qtyInCart));
  const isAvailable = product.inStock && maxOrderable > 0;
  const isLowStock = isAvailable && isLowStockProduct(product);
  const step = getQuantityStep(product.unit);
  const defaultAdd = getDefaultAddQty(product);
  const minStep =
    remainingCanAdd > 0 ? Math.min(step, remainingCanAdd) : defaultAdd;

  const baseDesired = quantity !== null ? quantity : minStep;
  const clampedQuantity =
    remainingCanAdd > 0
      ? roundQuantity(Math.min(Math.max(minStep, baseDesired), remainingCanAdd))
      : minStep;

  const effectiveNote =
    noteInput !== null ? noteInput : (existingItem?.note ?? "");
  const linePreviewTotal = calculateLineTotal(
    product.sellingPrice,
    clampedQuantity,
  );
  const servingUnit = formatServingUnit(product.unit);
  const availableAmount = formatAvailableCount(product.available);
  const presets = getQuickQuantityPresets(product).filter(
    (q) => q <= remainingCanAdd,
  );
  const categoryLabel =
    cleanCategoryName(product.category.name) || product.category.name;

  const handleAddToCart = () => {
    if (!isAvailable || remainingCanAdd <= 0) return;
    const added = addItem(product, clampedQuantity, effectiveNote);
    if (added) {
      triggerHaptic(15);
      onAdded();
    }
  };

  return (
    <>
      <div className="drawer-scroll">
        <ProductImage imageUrl={product.imageUrl} alt={product.name} categoryName={product.category.name}
          dimmed={!isAvailable} className="detail-image" />
        <div className="detail-copy">
          <h1 className="detail-title">{product.name}</h1>
          <p className="detail-price tabular-nums">{formatVnd(product.sellingPrice)} / {servingUnit.label}</p>
          <DrawerDescription className="detail-description">{product.description?.trim() || categoryLabel}</DrawerDescription>
          <p className="detail-description">
            {isAvailable ? `${isLowStock ? "Sắp hết · " : ""}Còn ${formatQuantity(availableAmount)} ${servingUnit.label}` : "Tạm hết"}
            {qtyInCart > 0 && <> · <Link href="/cart">Trong giỏ: {formatQuantity(qtyInCart)} {servingUnit.label}</Link></>}
          </p>
        </div>
        {isAvailable && remainingCanAdd > 0 && <>
          <div className="section-divider" />
          <div className="note-section">
            <label htmlFor="dish-note">Ghi chú cho món</label><span>Không bắt buộc</span>
            <textarea id="dish-note" value={effectiveNote} onChange={event => setNoteInput(event.target.value)}
              maxLength={MAX_ITEM_NOTE_LENGTH} placeholder="Ví dụ: cho thêm sốt, không hành..." />
            {presets.length > 1 && <div className="flex flex-wrap gap-2" aria-label="Chọn nhanh định lượng">
              {presets.map(preset => <button key={preset} className="subtle-button" aria-pressed={clampedQuantity === preset}
                onClick={() => { setQuantity(preset); triggerHaptic(6); }}>{formatQuantity(preset)} {servingUnit.label}</button>)}
            </div>}
          </div>
        </>}
      </div>
      <div className="detail-footer">
        {!isAvailable ? <button className="primary-button add-button" disabled>Tạm hết món</button>
          : remainingCanAdd <= 0 ? <Link className="primary-button add-button grid place-items-center" href="/cart">Xem giỏ món</Link>
          : <>
            <div className="stepper">
              <button disabled={clampedQuantity <= minStep} aria-label="Giảm số lượng"
                onClick={() => { setQuantity(roundQuantity(Math.max(minStep, clampedQuantity - step))); triggerHaptic(6); }}>−</button>
              <span className="tabular-nums">{formatQuantity(clampedQuantity)}</span>
              <button disabled={clampedQuantity >= remainingCanAdd} aria-label="Tăng số lượng"
                onClick={() => { setQuantity(roundQuantity(Math.min(remainingCanAdd, clampedQuantity + step))); triggerHaptic(6); }}>+</button>
            </div>
            <button className="primary-button add-button" onClick={handleAddToCart}>
              Thêm vào giỏ <span>·</span> {formatVnd(linePreviewTotal)}
            </button>
          </>}
      </div>
    </>
  );
}

export function ProductDetailDrawer({ intercepted = false }: { intercepted?: boolean }) {
  const router = useRouter();
  const pathname = usePathname();

  // The parallel slot can stay mounted when the browser returns to the menu.
  if (!/^\/menu\/[^/]+\/?$/.test(pathname)) return null;

  function close() {
    if (intercepted) router.back();
    else router.replace("/");
  }

  return (
    <Drawer
      open
      onOpenChange={(isOpen) => { if (!isOpen) close(); }}
      autoFocus
    >
      <DrawerContent aria-describedby={undefined} className="drawer-content detail-drawer max-w-[430px]">
        <div className="drawer-top">
          <DrawerTitle>CHI TIẾT MÓN</DrawerTitle>
          <DrawerClose className="close-button" aria-label="Đóng chi tiết món"><span aria-hidden="true">×</span></DrawerClose>
        </div>
        <Suspense fallback={<ProductDetailSkeleton />}>
          <ProductDetailScreen onAdded={close} />
        </Suspense>
      </DrawerContent>
    </Drawer>
  );
}
