'use client';

import type { User } from './catalog-api';
import ReceiptWorkspace from './receipt-workspace';
import StockDashboard from './stock-dashboard';

export default function InventoryApp({ user, mode }: { user: User; mode: 'receipts' | 'inventory' }) {
  return mode === 'inventory'
    ? <StockDashboard kind="materials" user={user} />
    : <ReceiptWorkspace kind="material" user={user} />;
}
