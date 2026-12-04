'use client';

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { normalizeVi, type ExcelCatalogItem } from './warehouse-values';
import { money } from './receipt-model';

export function PickerField({ title, items, value, onSelect }: {
  title: string;
  items: ExcelCatalogItem[];
  value: string;
  onSelect: (item: ExcelCatalogItem | undefined) => void;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return <div className="field">
    <label htmlFor={id}>{title}</label>
    <div className="field-with-picker">
      <select id={id} value={value} onChange={event => onSelect(items.find(item => item.id === event.target.value))}>
        <option value="">Chọn {title.toLocaleLowerCase('vi')}…</option>
        {value && !items.some(item => item.id === value) && <option value={value}>Đã ngừng hoạt động</option>}
        {items.map(item => <option value={item.id} key={item.id}>{item.code ? `${item.code} · ` : ''}{item.name}</option>)}
      </select>
      <button type="button" className="picker-dots-btn" aria-label={`Tra cứu ${title.toLocaleLowerCase('vi')}`} onClick={() => setOpen(true)}>...</button>
    </div>
    {open && <LookupPickerModal title={title} items={items} close={() => setOpen(false)} select={item => {
      onSelect(item);
      setOpen(false);
    }} />}
  </div>;
}

export function LookupPickerModal({ title, items, close, select }: {
  title: string;
  items: ExcelCatalogItem[];
  close: () => void;
  select: (item: ExcelCatalogItem) => void;
}) {
  const heading = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const highlighted = useRef<HTMLTableRowElement>(null);
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const showUnits = items.some(item => item.unitSymbol);

  // [REUSE-LIST-SEARCH]: Lọc trực tiếp trên danh sách đã tải trong RAM, KHÔNG gọi lại SQL mỗi lần gõ phím
  const rows = useMemo(() => items.filter(item => normalizeVi(`${item.code ?? ''} ${item.name}`).includes(normalizeVi(query))), [items, query]);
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
  useEffect(() => {
    highlighted.current?.scrollIntoView({ block: 'nearest' });
  }, [index]);

  function keys(event: KeyboardEvent<HTMLDialogElement>) {
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      setIndex(current => Math.max(0, Math.min(rows.length - 1, current + (event.key === 'ArrowDown' ? 1 : -1))));
    } else if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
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
