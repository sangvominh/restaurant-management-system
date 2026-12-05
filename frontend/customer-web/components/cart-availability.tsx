"use client";

/**
 * FILE: cart-availability.tsx
 * VAI TRÒ: Component giám sát tình trạng tồn kho món ăn và tính hợp lệ của bàn đang chọn theo chu kỳ 5 giây trong giỏ hàng.
 * LUỒNG NGHIỆP VỤ: Thuộc luồng kiểm tra giỏ hàng thời gian thực; gọi fetchProducts và lookupDiningTableStrict (lib/api.ts), cập nhật CartContext và hiển thị cảnh báo kịp thời.
 */

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useCart } from '@/context/cart-context';
import { ApiError, fetchProducts, lookupDiningTableStrict } from '@/lib/api';

/**
 * Component kiểm tra tính khả dụng của giỏ hàng: định kỳ polling tồn kho + trạng thái bàn và gợi ý chọn lại nếu có món hết hoặc bàn không hợp lệ.
 */
export function CartAvailability({ onChooseTable, onChooseProduct }: { onChooseTable: () => void; onChooseProduct?: () => void }) {
  // Gọi useCart (context/cart-context.tsx) lấy danh sách món, danh sách lỗi tồn kho, mã bàn và hàm đồng bộ sản phẩm
  const { items, stockIssues, syncWithProducts, tableCode } = useCart();
  // State lưu lỗi riêng của bàn ăn (bàn bị khóa/không tồn tại) và cảnh báo khi mất mạng
  const [tableError, setTableError] = useState('');
  const [warning, setWarning] = useState('');
  // Bước 1: Thiết lập kiểm tra định kỳ mỗi 5 giây (và khi tab trình duyệt quay lại hiển thị) để đồng bộ tồn kho + bàn
  useEffect(() => {
    const controller = new AbortController();
    // Cờ chống chạy chồng chéo 2 lượt kiểm tra cùng lúc
    let busy = false;
    // [REALTIME-SYNC]: Gọi song song fetchProducts và lookupDiningTableStrict (lib/api.ts) để cập nhật tồn kho + trạng thái bàn
    async function check() {
      // Nếu đang có lượt kiểm tra chạy dở hoặc tab đang bị ẩn thì bỏ qua
      if (busy || document.hidden) return;
      busy = true;
      const results = await Promise.allSettled([
        // Nhánh 1: Gọi fetchProducts (lib/api.ts) rồi truyền vào syncWithProducts (context/cart-context.tsx) để phát hiện món vừa hết/giảm tồn
        fetchProducts(undefined, controller.signal).then(products => {
          if (!controller.signal.aborted) syncWithProducts(products);
        }),
        // Nhánh 2: Nếu có mã bàn thì gọi lookupDiningTableStrict (lib/api.ts); lỗi 404/409 báo lỗi bàn cụ thể, lỗi khác ném ra để hiện cảnh báo mạng
        tableCode ? lookupDiningTableStrict(tableCode, controller.signal).then(() => {
          if (!controller.signal.aborted) setTableError('');
        }).catch(error => {
          if (controller.signal.aborted) return;
          if (error instanceof ApiError && [404, 409].includes(error.statusCode)) setTableError(error.message);
          else throw error;
        }) : Promise.resolve(),
      ]);
      // Nếu có bất kỳ API nào thất bại (mất kết nối) thì hiện cảnh báo mạng
      if (!controller.signal.aborted) setWarning(results.some(result => result.status === 'rejected') ? 'Chưa kiểm tra được tình trạng mới nhất. Vui lòng kiểm tra kết nối.' : '');
      busy = false;
    }
    // Chạy kiểm tra ngay lập tức lần đầu, sau đó lặp mỗi 5 giây và chạy lại khi người dùng quay lại tab
    void check();
    const timer = setInterval(() => { void check(); }, 5000);
    document.addEventListener('visibilitychange', check);
    // Cleanup: hủy request, dừng timer và gỡ listener khi đóng giỏ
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
