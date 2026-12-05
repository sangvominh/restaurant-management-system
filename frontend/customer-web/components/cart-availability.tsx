"use client";

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useCart } from '@/context/cart-context';
import { ApiError, fetchProducts, lookupDiningTableStrict } from '@/lib/api';

export function CartAvailability({ onChooseTable, onChooseProduct }: { onChooseTable: () => void; onChooseProduct?: () => void }) {
  const { items, stockIssues, syncWithProducts, tableCode } = useCart();
  const [tableError, setTableError] = useState('');
  const [warning, setWarning] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    let busy = false;
    async function check() {
      if (busy || document.hidden) return;
      busy = true;
      const results = await Promise.allSettled([
        fetchProducts(undefined, controller.signal).then(products => {
          if (!controller.signal.aborted) syncWithProducts(products);
        }),
        tableCode ? lookupDiningTableStrict(tableCode, controller.signal).then(() => {
          if (!controller.signal.aborted) setTableError('');
        }).catch(error => {
          if (controller.signal.aborted) return;
          if (error instanceof ApiError && [404, 409].includes(error.statusCode)) setTableError(error.message);
          else throw error;
        }) : Promise.resolve(),
      ]);
      if (!controller.signal.aborted) setWarning(results.some(result => result.status === 'rejected') ? 'Chưa kiểm tra được tình trạng mới nhất. Vui lòng kiểm tra kết nối.' : '');
      busy = false;
    }
    void check();
    const timer = setInterval(() => { void check(); }, 5000);
    document.addEventListener('visibilitychange', check);
    return () => { controller.abort(); clearInterval(timer); document.removeEventListener('visibilitychange', check); };
  }, [tableCode, syncWithProducts]);
  return <section className="cart-section" aria-live="polite">
    {warning && <p role="status">{warning}</p>}
    {tableCode && tableError && <p role="alert">{tableError} <button type="button" className="subtle-button" onClick={onChooseTable}>Chọn lại</button></p>}
    {stockIssues.map(issue => {
      const item = items.find(value => value.productId === issue.productId);
      const query = new URLSearchParams(item?.categoryId ? { categoryId: item.categoryId } : { categoryName: item?.categoryName ?? '' });
      return <p key={issue.productId} role="alert">{issue.productName}: {issue.reason === 'OUT_OF_STOCK' ? 'Món vừa hết hàng hoặc ngừng bán.' : 'Không còn đủ số lượng đã chọn.'}{' '}
        <Link className="subtle-button" href={`/?${query}`} onClick={onChooseProduct}>Chọn lại</Link>
      </p>;
    })}
  </section>;
}
