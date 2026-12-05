"use client";

import Link from "next/link";
import { PromotionPicker } from './promotion-picker';
import { CartAvailability } from './cart-availability';
import { useEffect, useState } from "react";
import { useCart } from "@/context/cart-context";
import { fetchProducts } from "@/lib/api";
import { MAX_ITEM_NOTE_LENGTH, formatQuantity, formatTableDisplayLabel, formatVnd } from "@/lib/format";
import { BbqIcon } from "./bbq-icon";
import { ProductImage } from "./product-image";
import { TableSelectorModal } from "./table-selector-modal";
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerTitle } from "./ui/drawer";

export function ReferenceCartDrawer({ onOpenChange }: { onOpenChange: (open: boolean) => void }) {
  const cart = useCart();
  const [choosingTable, setChoosingTable] = useState(false);
  const [syncWarning, setSyncWarning] = useState(false);
  const { syncWithProducts } = cart;
  const table = formatTableDisplayLabel(cart.tableName, cart.tableCode, cart.tableArea);

  useEffect(() => {
    const controller = new AbortController();
    fetchProducts(undefined, controller.signal)
      .then(products => {
        if (!controller.signal.aborted) syncWithProducts(products);
      })
      .catch(() => {
        if (!controller.signal.aborted) setSyncWarning(true);
      });
    return () => controller.abort();
  }, [syncWithProducts]);

  if (choosingTable) return <TableSelectorModal open onClose={() => setChoosingTable(false)} />;

  return (
    <Drawer open onOpenChange={onOpenChange}>
      <DrawerContent className="drawer-content cart-drawer max-w-[430px]">
        <header className="cart-header">
          <button disabled={!cart.lineCount} onClick={cart.clearCart}>Xoá</button>
          <DrawerTitle>Xác nhận đơn hàng</DrawerTitle>
          <DrawerClose className="close-button" aria-label="Đóng giỏ hàng"><BbqIcon name="close" /></DrawerClose>
        </header>
        <DrawerDescription className="sr-only">Kiểm tra món ăn và hình thức nhận món.</DrawerDescription>
        <div className="cart-scroll">
          {!!cart.lineCount && <PromotionPicker />}
          <CartAvailability onChooseTable={() => setChoosingTable(true)} onChooseProduct={() => onOpenChange(false)} />
          {syncWarning && <p className="cart-section text-xs text-muted" role="status">
            Tồn kho sẽ được kiểm tra lại khi gửi đơn.
          </p>}
          <section className="cart-section">
            <div className="section-heading"><h2>{cart.tableCode ? "Dùng tại bàn" : "Mang đi"}</h2>
              <button className="subtle-button" onClick={() => setChoosingTable(true)}>Thay đổi</button>
            </div>
            <div className="location-line"><strong>bbqHouse · {cart.tableCode ? table : "Mang đi"}</strong></div>
          </section>
          <section className="cart-section">
            <div className="section-heading"><h2>Món đã chọn <span>({cart.lineCount})</span></h2>
              <DrawerClose className="subtle-button">+ Thêm</DrawerClose>
            </div>
            {cart.items.map(item => (
              <div className="cart-item" key={item.productId}>
                <ProductImage imageUrl={item.imageUrl} categoryName={item.categoryName} alt={item.name} className="cart-thumb" />
                <div className="cart-item-copy">
                  <strong>{item.name}</strong>
                  <input className="cart-note-input" aria-label={`Ghi chú cho ${item.name}`} placeholder="Ghi chú cho món"
                    value={item.note} maxLength={MAX_ITEM_NOTE_LENGTH}
                    onChange={event => cart.setItemNote(item.productId, event.target.value)} />
                  <div className="cart-quantity">
                    <button onClick={() => cart.decrementItem(item.productId)} aria-label={`Giảm ${item.name}`}>−</button>
                    <span>{formatQuantity(item.quantity)} {item.unitSymbol}</span>
                    <button onClick={() => cart.incrementItem(item.productId)} aria-label={`Tăng ${item.name}`}
                      disabled={!item.inStock || (item.maxQuantity !== null && item.quantity >= item.maxQuantity)}>+</button>
                  </div>
                </div>
                <strong>{formatVnd(item.unitPrice * item.quantity)}</strong>
              </div>
            ))}
            {!cart.lineCount && <div className="empty-cart"><BbqIcon name="bag" size={25} /><p>Giỏ hàng của bạn đang trống</p><DrawerClose>Khám phá thực đơn</DrawerClose></div>}
          </section>
          <section className="cart-section total-section">
            <h2>Tổng trước giảm</h2>
            <div><span>Tạm tính</span><span>{formatVnd(cart.subtotal)}</span></div>
            <div className="total-line"><strong>Giá trước giảm</strong><strong>{formatVnd(cart.subtotal)}</strong></div>
          </section>
        </div>
        {cart.lineCount > 0 && (
          <div className="cart-footer">
            <div><span>{cart.lineCount} món · Tổng trước giảm</span><strong>{formatVnd(cart.subtotal)}</strong></div>
            <Link href={cart.hasStockIssues ? "/cart" : "/checkout"} onClick={() => onOpenChange(false)}>
              {cart.hasStockIssues ? "Kiểm tra giỏ" : "Đặt hàng"} <BbqIcon name="next" size={17} />
            </Link>
          </div>
        )}
      </DrawerContent>
    </Drawer>
  );
}
