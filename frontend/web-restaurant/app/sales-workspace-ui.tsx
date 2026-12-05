'use client';
/**
 * FILE: sales-workspace-ui.tsx
 * VAI TRÒ: Chứa các lớp CSS Tailwind dùng chung và 2 component chuẩn hóa giao diện (`WorkspaceSelect`, `WorkspacePagination`) dựa trên shadcn/ui.
 * LUỒNG NGHIỆP VỤ: Dùng trong các màn hình quản lý danh sách hiện đại như `sales-orders.tsx`, `store-inventory.tsx`, `sales-settings.tsx`.
 */

import type { ComponentProps } from 'react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { usePagination } from './list-pagination';

export const fieldClass = 'tw:m-0 tw:flex tw:min-w-0 tw:flex-col tw:gap-2 tw:text-label-sm tw:text-muted-foreground';
export const hintClass = 'tw:m-0 tw:text-sm tw:text-muted-foreground';
export const alertClass = 'tw:m-0 tw:rounded-md tw:border tw:border-solid tw:border-destructive/25 tw:bg-card tw:px-4 tw:py-3 tw:text-sm tw:text-destructive';
export const detailClass = 'tw:mt-1 tw:block tw:text-xs tw:text-muted-foreground';

/**
 * Component hộp chọn (Select) bọc Radix Select, tự mã hóa tiền tố `option:` để hỗ trợ giá trị rỗng `""` cho bộ lọc "Tất cả".
 */
export function WorkspaceSelect({
  label, value, options, onChange, className, required, disabled, placeholder, onEscapeKeyDown,
}: {
  label: string;
  value: string;
  options: ReadonlyArray<readonly [value: string, label: string, disabled?: boolean]>;
  onChange: (value: string) => void;
  className?: string;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
  onEscapeKeyDown?: ComponentProps<typeof SelectContent>['onEscapeKeyDown'];
}) {
  // Radix reserves its empty value for a placeholder. Encode actual options,
  // including the empty-string value used by the existing filter state.
  const selected = value === '' && placeholder ? '' : `option:${value}`;
  return (
    <Select value={selected} onValueChange={next => onChange(next.slice('option:'.length))} required={required} disabled={disabled}>
      <SelectTrigger aria-label={label} className={className}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent position="popper" onEscapeKeyDown={onEscapeKeyDown} className="tw:max-w-[min(28rem,calc(100vw-2rem))] tw:tabular-nums">
        {options.map(([id, text, optionDisabled]) => (
          <SelectItem key={id} value={`option:${id}`} disabled={optionDisabled} className="tw:whitespace-normal">{text}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/**
 * Component thanh phân trang phiên bản Tailwind/shadcn kết nối trực tiếp với hook `usePagination`.
 */
export function WorkspacePagination({ pager }: { pager: ReturnType<typeof usePagination> }) {
  const { total, page, pages, size, start, setPage, setSize } = pager;
  return (
    <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-3 tw:px-4 tw:py-3 tw:md:px-6 tw:text-xs tw:text-muted-foreground tw:tabular-nums">
      <span aria-live="polite">{total ? `${start + 1}–${Math.min(start + size, total)} / ${total}` : '0 kết quả'}</span>
      <WorkspaceSelect label="Số kết quả mỗi trang" value={String(size)} onChange={value => setSize(Number(value))}
        options={[12, 24, 48].map(n => [String(n), `${n} / trang`])} className="tw:tabular-nums" />
      <nav aria-label="Phân trang" className="tw:flex tw:items-center tw:gap-1">
        <Button type="button" variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(1)} aria-label="Trang đầu">«</Button>
        <Button type="button" variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Trang trước">‹</Button>
        <span className="tw:px-2">Trang {page} / {pages}</span>
        <Button type="button" variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage(page + 1)} aria-label="Trang sau">›</Button>
        <Button type="button" variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage(pages)} aria-label="Trang cuối">»</Button>
      </nav>
    </div>
  );
}
