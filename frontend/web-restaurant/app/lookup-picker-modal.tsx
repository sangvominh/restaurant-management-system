'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import './sales-pickers.css';

export function normalizeVi(text: string): string {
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
  const dialog = useRef<HTMLDialogElement>(null);
  const [search, setSearch] = useState('');
  const [index, setIndex] = useState(0);

  // [REUSE-LIST-SEARCH]: Lọc trực tiếp trên danh sách đã tải trong RAM.
  const matches = useMemo(() => {
    const keyword = normalizeVi(search.trim());
    return rows.filter(row => normalizeVi(row.title + ' ' + row.description).includes(keyword));
  }, [rows, search]);
  const active = Math.min(index, matches.length - 1);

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
      onCancel={event => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={event => {
        event.stopPropagation();
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          const offset = event.key === 'ArrowDown' ? 1 : -1;
          const next = Math.max(0, Math.min(active + offset, matches.length - 1));
          setIndex(next);
          dialog.current?.querySelectorAll('li > button')[next]?.scrollIntoView({ block: 'nearest' });
        }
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
