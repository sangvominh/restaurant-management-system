'use client';

import type { User } from './catalog-api';
import ReceiptWorkspace from './receipt-workspace';

export default function ProductReceipts({ user }: { user: User }) {
  return <ReceiptWorkspace kind="product" user={user} />;
}
