'use client';
/**
 * FILE: inventory-app.tsx
 * VAI TRÒ: Component điều phối màn hình Kho nguyên liệu giữa chế độ "Tồn nguyên liệu" (`StockDashboard`) và "Nhập nguyên liệu" (`ReceiptWorkspace`).
 * LUỒNG NGHIỆP VỤ: Được gọi từ `warehouse-app.tsx` khi người dùng chọn tab Nhập nguyên liệu hoặc Tồn nguyên liệu.
 */

import type { User } from './catalog-api';
import ReceiptWorkspace from './receipt-workspace';
import StockDashboard from './stock-dashboard';

/** Điều hướng hiển thị bảng tồn kho nguyên liệu hoặc không gian lập phiếu nhập nguyên liệu theo props `mode`. */
export default function InventoryApp({ user, mode }: { user: User; mode: 'receipts' | 'inventory' }) {
  return mode === 'inventory'
    ? <StockDashboard kind="materials" user={user} />
    : <ReceiptWorkspace kind="material" user={user} />;
}
