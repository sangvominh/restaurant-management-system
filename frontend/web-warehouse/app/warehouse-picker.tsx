'use client';
/**
 * FILE: warehouse-picker.tsx
 * VAI TRÒ: Cung cấp trường chọn nhanh kết hợp hộp thoại tra cứu mặt hàng/nhà cung cấp có tìm kiếm tiếng Việt không dấu và điều khiển bằng bàn phím.
 * LUỒNG NGHIỆP VỤ: Dùng trong form lập/sửa phiếu nhập (`receipt-editor.tsx`), lọc trực tiếp trên danh sách đã tải trong RAM.
 */

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { normalizeVi, type ExcelCatalogItem } from './warehouse-values';
import { money } from './receipt-model';

/** Ô chọn danh mục gồm dropdown chuẩn kèm nút "..." mở hộp thoại tra cứu nhanh (`LookupPickerModal`). */
export function PickerField({ title, items, value, onSelect }: {
  title: string;
  items: ExcelCatalogItem[];
  value: string;
  onSelect: (item: ExcelCatalogItem | undefined) => void;
}) {
  // State open kiểm soát việc đóng/mở hộp thoại tra cứu LookupPickerModal; id dùng liên kết <label> với <select>
  const [open, setOpen] = useState(false);
  const id = useId();
  return <div className="field">
    <label htmlFor={id}>{title}</label>
    <div className="field-with-picker">
      {/* Dropdown chuẩn: khi người dùng đổi lựa chọn thì tìm object mặt hàng tương ứng trong prop items và gọi callback onSelect */}
      <select id={id} value={value} onChange={event => onSelect(items.find(item => item.id === event.target.value))}>
        <option value="">Chọn {title.toLocaleLowerCase('vi')}…</option>
        {/* Nếu phiếu cũ đang chọn mặt hàng đã ngừng hoạt động (không còn trong items) vẫn hiển thị nhãn để không mất giá trị */}
        {value && !items.some(item => item.id === value) && <option value={value}>Đã ngừng hoạt động</option>}
        {items.map(item => <option value={item.id} key={item.id}>{item.code ? `${item.code} · ` : ''}{item.name}</option>)}
      </select>
      {/* Nút "..." mở hộp thoại tra cứu nâng cao hỗ trợ tìm không dấu và phím tắt */}
      <button type="button" className="picker-dots-btn" aria-label={`Tra cứu ${title.toLocaleLowerCase('vi')}`} onClick={() => setOpen(true)}>...</button>
    </div>
    {open && <LookupPickerModal title={title} items={items} close={() => setOpen(false)} select={item => {
      onSelect(item);
      setOpen(false);
    }} />}
  </div>;
}

/** Hộp thoại tra cứu danh mục hỗ trợ gõ không dấu và điều hướng phím Lên/Xuống/Enter/Escape. */
export function LookupPickerModal({ title, items, close, select }: {
  title: string;
  items: ExcelCatalogItem[];
  close: () => void;
  select: (item: ExcelCatalogItem) => void;
}) {
  // Các ref giữ phần tử DOM của dialog, ô input tìm kiếm và dòng đang được chọn để tự focus & tự cuộn
  const heading = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const highlighted = useRef<HTMLTableRowElement>(null);
  // query: từ khóa người dùng gõ; index: vị trí dòng đang tô sáng bằng phím mũi tên; showUnits: chỉ hiện cột đơn vị/giá khi là danh mục hàng hóa
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const showUnits = items.some(item => item.unitSymbol);

  // [REUSE-LIST-SEARCH]: Lọc trực tiếp trên danh sách đã tải trong RAM, KHÔNG gọi lại SQL mỗi lần gõ phím
  // Gọi normalizeVi (từ warehouse-values.ts) để bỏ dấu tiếng Việt ở cả mã/tên mặt hàng lẫn từ khóa query
  const rows = useMemo(() => items.filter(item => normalizeVi(`${item.code ?? ''} ${item.name}`).includes(normalizeVi(query))), [items, query]);
  // useEffect chạy 1 lần khi mở modal: gọi showModal() gốc của thẻ <dialog>, đưa con trỏ vào ô tìm kiếm và trả focus về phần tử cũ khi đóng
  useEffect(() => {
    const modal = dialog.current;
    const previous = document.activeElement;
    modal?.showModal();
    search.current?.focus();
    return () => {
      modal?.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);
  // useEffect chạy mỗi khi chỉ số dòng đang chọn (index) thay đổi để cuộn bảng sao cho dòng đang tô sáng luôn nằm trong tầm nhìn
  useEffect(() => {
    highlighted.current?.scrollIntoView({ block: 'nearest' });
  }, [index]);

  /** Xử lý phím tắt trong hộp thoại tra cứu: Escape để đóng, mũi tên lên/xuống để di chuyển dòng, Enter để chọn. */
  function keys(event: KeyboardEvent<HTMLDialogElement>) {
    // Chặn sự kiện nổi bọt lên modal cha bên ngoài (tránh đóng nhầm form phiếu nhập)
    event.stopPropagation();
    if (event.key === 'Escape') {
      // Nhấn Escape: đóng hộp thoại tra cứu
      event.preventDefault();
      close();
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      // Nhấn mũi tên Lên/Xuống: dịch chuyển vị trí dòng tô sáng trong khoảng [0, rows.length - 1]
      event.preventDefault();
      setIndex(current => Math.max(0, Math.min(rows.length - 1, current + (event.key === 'ArrowDown' ? 1 : -1))));
    } else if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
      // Nhấn Enter khi đang gõ ở ô tìm kiếm: chọn ngay mặt hàng đang được tô sáng ở vị trí index
      event.preventDefault();
      if (rows[index]) select(rows[index]);
    }
  }

  return <dialog className="picker-modal-card" ref={dialog} aria-labelledby={heading} onKeyDown={keys} onCancel={event => { event.preventDefault(); close(); }}>
    <div className="picker-modal-header"><h3 id={heading}>{title}</h3><button type="button" onClick={close}>Đóng</button></div>
    <div className="picker-search-bar">
      <input ref={search} aria-label="Tìm mã hoặc tên" placeholder="Tìm theo mã hoặc tên, có thể gõ không dấu…" value={query} onChange={event => { setQuery(event.target.value); setIndex(0); }} />
    </div>
    <div className="picker-list-wrap">
      <table className="picker-table">
        <thead><tr><th>Mã</th><th>Tên</th>{showUnits && <th>Đơn vị / Giá gần nhất</th>}</tr></thead>
        <tbody>{rows.map((item, rowIndex) => <tr key={item.id} ref={index === rowIndex ? highlighted : undefined} className={`picker-row${index === rowIndex ? ' is-active' : ''}`} onClick={() => select(item)}>
          <td>{item.code || '—'}</td>
          <td><button type="button" className="text-button" onClick={event => { event.stopPropagation(); select(item); }}>{item.name}</button></td>
          {showUnits && <td>{item.unitSymbol || '—'}{item.defaultPrice && <small>{money(item.defaultPrice)}</small>}</td>}
        </tr>)}</tbody>
      </table>
      {!rows.length && <p className="empty">Không tìm thấy kết quả.</p>}
    </div>
  </dialog>;
}
