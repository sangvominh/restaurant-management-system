'use client';
/**
 * FILE: lookup-picker-modal.tsx
 * VAI TRÒ: Cung cấp hàm chuẩn hóa tiếng Việt không dấu (`normalizeVi`) và hộp thoại tra cứu chọn nhanh hỗ trợ bàn phím (`LookupPickerModal`).
 * LUỒNG NGHIỆP VỤ: Được dùng để tra cứu thành viên/khuyến mãi trong `sale-member-fields.tsx`, chọn món trong `promotion-form.tsx`;
 *   hàm `normalizeVi` được dùng chung cho mọi ô tìm kiếm tiếng Việt không dấu toàn ứng dụng.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import './sales-pickers.css';

/**
 * Chuẩn hóa chuỗi tiếng Việt về chữ thường không dấu (đổi đ/Đ -> d) để hỗ trợ tìm kiếm không dấu.
 */
export function normalizeVi(text: string): string {
  // Tách dấu tiếng Việt dạng tổ hợp (NFD), xóa toàn bộ dấu thanh/mũ, đổi đ/Đ thành d rồi chuyển chữ thường
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLocaleLowerCase('vi');
}

export interface LookupOption {
  id: string;
  title: string;
  description: string;
}

/**
 * Component hộp thoại modal tra cứu nhanh trên danh sách có sẵn, hỗ trợ phím mũi tên Lên/Xuống, Enter để chọn và Esc để đóng.
 */
export default function LookupPickerModal({
  title,
  rows,
  onChoose,
  onClose,
}: {
  title: string;
  rows: LookupOption[];
  onChoose: (id: string) => void;
  onClose: () => void;
}) {
  // Ref tới thẻ <dialog> gốc của trình duyệt; search = từ khóa đang gõ; index = vị trí dòng đang tô sáng bằng bàn phím
  const dialog = useRef<HTMLDialogElement>(null);
  const [search, setSearch] = useState('');
  const [index, setIndex] = useState(0);

  // [REUSE-LIST-SEARCH]: Lọc mảng prop rows trực tiếp trên RAM theo từ khóa không dấu (dùng normalizeVi() cùng file)
  const matches = useMemo(() => {
    const keyword = normalizeVi(search.trim());
    return rows.filter(row => normalizeVi(row.title + ' ' + row.description).includes(keyword));
  }, [rows, search]);
  // Đảm bảo chỉ số dòng đang chọn (active) không vượt quá độ dài danh sách kết quả matches sau khi lọc
  const active = Math.min(index, matches.length - 1);

  // Effect mở hộp thoại modal native bằng showModal() khi mount và tự đóng khi unmount
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="lookup-picker"
      aria-label={title}
      // Sự kiện onCancel kích hoạt khi người dùng nhấn Esc: chặn đóng mặc định và gọi callback onClose từ cha
      onCancel={event => {
        event.preventDefault();
        onClose();
      }}
      // Sự kiện bàn phím trong hộp thoại: mũi tên Lên/Xuống di chuyển lựa chọn, Enter xác nhận chọn dòng đang sáng
      onKeyDown={event => {
        // Ngăn sự kiện phím nổi bọt ra các phím tắt bên ngoài modal
        event.stopPropagation();
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          const offset = event.key === 'ArrowDown' ? 1 : -1;
          const next = Math.max(0, Math.min(active + offset, matches.length - 1));
          setIndex(next);
          dialog.current?.querySelectorAll('li > button')[next]?.scrollIntoView({ block: 'nearest' });
        }
        // Nếu nhấn Enter ngay trong ô tìm kiếm và có dòng khớp thì gọi onChoose() trả id về component cha
        if (event.key === 'Enter' && event.target instanceof HTMLInputElement && matches[active]) {
          event.preventDefault();
          onChoose(matches[active].id);
        }
      }}
    >
      <header>
        <h3>{title}</h3>
        <button type="button" onClick={onClose} aria-label="Đóng">×</button>
      </header>
      <input
        autoFocus
        aria-label="Tìm nhanh"
        placeholder="Tìm nhanh…"
        type="search"
        value={search}
        onChange={event => {
          setSearch(event.target.value);
          setIndex(0);
        }}
      />
      <ul>
        {matches.map((row, rowIndex) => (
          <li key={row.id}>
            <button
              type="button"
              className={rowIndex === active ? 'lookup-active' : ''}
              onClick={() => onChoose(row.id)}
            >
              <strong>{row.title}</strong>
              <small>{row.description}</small>
            </button>
          </li>
        ))}
      </ul>
      {!matches.length && <p className="empty">Không tìm thấy kết quả.</p>}
    </dialog>
  );
}
