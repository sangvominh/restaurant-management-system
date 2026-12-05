'use client';
/**
 * FILE: product-receipts.tsx
 * VAI TRÒ: Màn hình bọc cho chức năng "Nhập thành phẩm trực tiếp" (hàng mua sẵn không qua chế biến), tái sử dụng `ReceiptWorkspace`.
 * LUỒNG NGHIỆP VỤ: Được gọi từ `warehouse-app.tsx` khi chọn tab Nhập thành phẩm trực tiếp.
 */

import type { User } from './catalog-api';
import ReceiptWorkspace from './receipt-workspace';

/** Render không gian phiếu nhập kho ở chế độ thành phẩm mua sẵn (`kind="product"`). */
export default function ProductReceipts({ user }: { user: User }) {
  return <ReceiptWorkspace kind="product" user={user} />;
}
