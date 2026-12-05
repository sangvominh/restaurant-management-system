'use client';
/**
 * FILE: list-pagination.tsx
 * VAI TRÒ: Cung cấp hook `usePagination` cắt lát danh sách theo trang trên client và component `Pagination` điều hướng trang.
 * LUỒNG NGHIỆP VỤ: Phân trang dùng chung cho bảng tài khoản, vai trò, nhân viên, khách hàng và bảng lương trong `web-admin-system`.
 */
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

/**
 * Hook phân trang phía client: nhận mảng `rows`, khóa `resetKey` (để tự quay về trang 1 khi đổi bộ lọc/từ khóa)
 * và số dòng mỗi trang mặc định; trả về danh sách dòng của trang hiện tại cùng hàm đổi trang/kích thước.
 */
export function usePagination<T>(rows: T[], resetKey: string, initialSize = 12) {
  const [state, setState] = useState({ key: resetKey, page: 1, size: initialSize });
  // Tính tổng số trang, chuẩn hóa trang hiện tại về 1 nếu resetKey thay đổi
  const pages = Math.max(1, Math.ceil(rows.length / state.size));
  const page = state.key === resetKey ? Math.min(state.page, pages) : 1;
  const start = (page - 1) * state.size;
  return { rows: rows.slice(start, start + state.size), total: rows.length, page, pages, size: state.size, start, setPage: (page: number) => setState({ key: resetKey, page: Math.max(1, Math.min(page, pages)), size: state.size }), setSize: (size: number) => setState({ key: resetKey, page: 1, size }) };
}

/**
 * Component thanh phân trang: hiển thị số bản ghi đang xem, chọn số dòng/trang (12/24/48) và nút chuyển trang đầu/trước/sau/cuối.
 */
export function Pagination({ pager, disabled = false }: { pager: ReturnType<typeof usePagination>; disabled?: boolean }) {
  const { total, page, pages, size, start, setPage, setSize } = pager;
  return <div className="pagination"><span aria-live="polite">{total ? `${start + 1}–${Math.min(start + size, total)} / ${total}` : '0 kết quả'}</span><div className="tw:ml-auto tw:flex tw:items-center tw:gap-2">Hiển thị
    <Select disabled={disabled} value={String(size)} onValueChange={value => setSize(Number(value))}>
      <SelectTrigger size="sm" aria-label="Số kết quả mỗi trang"><SelectValue /></SelectTrigger>
      <SelectContent position="popper">{[12, 24, 48].map(n => <SelectItem key={n} value={String(n)}>{n} / trang</SelectItem>)}</SelectContent>
    </Select>
  </div><nav aria-label="Phân trang"><Button type="button" variant="outline" size="icon-sm" disabled={disabled || page <= 1} onClick={() => setPage(1)} aria-label="Trang đầu">«</Button><Button type="button" variant="outline" size="icon-sm" disabled={disabled || page <= 1} onClick={() => setPage(page - 1)} aria-label="Trang trước">‹</Button><span>Trang {page} / {pages}</span><Button type="button" variant="outline" size="icon-sm" disabled={disabled || page >= pages} onClick={() => setPage(page + 1)} aria-label="Trang sau">›</Button><Button type="button" variant="outline" size="icon-sm" disabled={disabled || page >= pages} onClick={() => setPage(pages)} aria-label="Trang cuối">»</Button></nav></div>;
}
