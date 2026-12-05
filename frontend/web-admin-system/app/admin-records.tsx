'use client';
/**
 * FILE: admin-records.tsx
 * VAI TRÒ: Component bao bọc (wrapper) dùng chung để tải danh sách bản ghi theo đường dẫn API, xử lý trạng thái đang tải / lỗi và truyền dữ liệu cùng hàm `reload` xuống component con.
 * LUỒNG NGHIỆP VỤ: Tải dữ liệu cho phân hệ Bảng lương (`payrolls`) và Khách thành viên (`customers`) trong `admin-app.tsx`.
 */

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { api } from './admin-api';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

/**
 * Component generic `AdminRecords<Row>`: nhận đường dẫn `path` và render-prop `children(rows, reload)`.
 * Tự gọi API khi mount và cung cấp hàm `reload` để đồng bộ lại dữ liệu sau khi thêm/sửa/xóa.
 */
export default function AdminRecords<Row>({ path, children }: {
  path: string;
  children: (rows: Row[], reload: () => Promise<void>) => ReactNode;
}) {
  // State lưu danh sách bản ghi tải từ API (undefined = đang tải lần đầu)
  const [rows, setRows] = useState<Row[]>();
  // State lưu thông báo lỗi nếu gọi API thất bại
  const [error, setError] = useState('');

  // [REALTIME-SYNC]: Hàm tải lại danh sách bản ghi mới nhất từ DB theo prop `path`
  const reload = useCallback(async () => {
    // Gọi `api<Row[]>(path)` từ `admin-api.ts` (GET `/api/admin/{path}`) và cập nhật `rows`
    setRows(await api<Row[]>(path));
    setError('');
  }, [path]);

  // Bước 1: Tự động gọi API lấy dữ liệu ban đầu mỗi khi prop `path` thay đổi
  useEffect(() => {
    // Cờ `active` chặn setState nếu component bị unmount trước khi request xong
    let active = true;
    // Gọi `api<Row[]>(path)` từ `admin-api.ts` để nạp danh sách ban đầu
    void api<Row[]>(path).then((data) => {
      if (active) setRows(data);
    }).catch((err: unknown) => {
      if (active) setError(err instanceof Error ? err.message : 'Không tải được dữ liệu');
    });
    return () => { active = false; };
  }, [path]);

  // Bước 2: Thử tải lại dữ liệu khi người dùng bấm nút "Tải lại" lúc gặp lỗi mạng/backend
  function retry() {
    // Gọi lại `reload()` và bắt lỗi để hiển thị ra state `error`
    void reload().catch((err: unknown) => {
      setError(err instanceof Error ? err.message : 'Không tải được dữ liệu');
    });
  }

  // Nhánh 1: Nếu có lỗi -> hiện khung cảnh báo kèm nút bấm gọi `retry()`
  if (error) {
    return (
      <Card className="tw:p-4"><div className="error tw:m-0" role="alert">
        {error} <Button type="button" size="sm" variant="outline" className="tw:ml-2" onClick={retry}>Tải lại</Button>
      </div></Card>
    );
  }
  // Nhánh 2: Chưa có dữ liệu (`rows` đang undefined) -> hiện thông báo đang tải
  if (!rows) return <Card><p className="empty tw:m-0" role="status">Đang tải dữ liệu…</p></Card>;
  // Nhánh 3: Đã có dữ liệu -> truyền mảng `rows` và hàm `reload` cho render-prop `children`
  return children(rows, reload);
}
