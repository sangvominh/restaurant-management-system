'use client';

import { useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Popover } from 'radix-ui';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api } from './sales-api';

export type InvoiceEmployee = { id: string; name: string; code: string };

type EmployeePage = {
  items: InvoiceEmployee[];
  total: number;
  pageSize: number;
};

export default function InvoiceEmployeeFilter({ value, onChange }: {
  value: InvoiceEmployee | null;
  onChange: (employee: InvoiceEmployee | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<{ key: string; data: EmployeePage }>();
  const [failure, setFailure] = useState<{ key: string; message: string }>();
  const [retry, setRetry] = useState(0);
  const query = new URLSearchParams({ page: String(page), q: search.trim() }).toString();
  const data = result?.key === query ? result.data : undefined;
  const error = failure?.key === query ? failure.message : '';
  const start = data ? (page - 1) * data.pageSize : 0;

  useEffect(() => {
    if (!open) return;
    let active = true;
    const timer = window.setTimeout(() => {
      api<EmployeePage>('sales/employee-options?' + query).then(
        response => {
          if (!active) return;
          const lastPage = Math.max(1, Math.ceil(response.total / response.pageSize));
          if (page > lastPage) {
            setPage(lastPage);
            return;
          }
          setFailure(undefined);
          setResult({ key: query, data: response });
        },
        reason => {
          if (!active) return;
          setResult(undefined);
          setFailure({ key: query, message: reason instanceof Error ? reason.message : 'Không tải được nhân viên.' });
        },
      );
    }, search.trim() ? 250 : 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [open, page, query, retry, search]);

  function changeOpen(next: boolean) {
    if (next) {
      setSearch('');
      setPage(1);
      setResult(undefined);
      setFailure(undefined);
    }
    setOpen(next);
  }

  function choose(employee: InvoiceEmployee | null) {
    onChange(employee);
    setOpen(false);
  }

  return (
    <Popover.Root open={open} onOpenChange={changeOpen}>
      <Popover.Trigger asChild>
        <Button type="button" variant="outline" aria-label="Chọn người lập đơn"
          className="tw:w-full tw:min-w-0 tw:justify-between tw:border-input tw:bg-card tw:px-3 tw:font-normal">
          <span className="tw:truncate">{value?.name ?? 'Mọi nhân viên'}</span>
          <ChevronDown className="tw:size-4 tw:opacity-50" aria-hidden="true" />
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="start" sideOffset={5} collisionPadding={12} onEscapeKeyDown={event => event.stopPropagation()} aria-label="Chọn người lập đơn"
          className="tw:z-50 tw:w-72 tw:max-h-[var(--radix-popover-content-available-height)] tw:overflow-y-auto tw:max-w-[calc(100vw-1.5rem)] tw:rounded-md tw:border tw:border-solid tw:border-border tw:bg-popover tw:p-2 tw:text-popover-foreground tw:shadow-floating">
          <Input type="search" aria-label="Tìm tên hoặc mã nhân viên" placeholder="Tìm tên hoặc mã nhân viên…"
            value={search} onChange={event => { setSearch(event.target.value); setPage(1); }}
            onKeyDown={event => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing && data?.items[0]) {
                event.preventDefault();
                choose(data.items[0]);
              }
            }} />
          <Button type="button" variant="ghost" size="sm" onClick={() => choose(null)}
            className="tw:mt-1 tw:w-full tw:justify-start tw:font-normal tw:text-muted-foreground">Mọi nhân viên</Button>
          {data?.items.length ? (
            <ul className="tw:m-0 tw:list-none tw:p-0">
              {data.items.map(person => (
                <li key={person.id}>
                  <Button type="button" size="sm" variant="ghost" aria-pressed={value?.id === person.id}
                    onClick={() => choose(person)} className="tw:w-full tw:justify-between tw:gap-2 tw:font-normal">
                    <span className="tw:truncate">{person.name}</span>
                    <span className="tw:shrink-0 tw:text-xs tw:text-muted-foreground">{person.code}</span>
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <div role="status" className="tw:px-2 tw:py-2 tw:text-sm tw:text-muted-foreground">
              {error || (data ? 'Không tìm thấy nhân viên.' : 'Đang tải nhân viên…')}
              {error && <Button type="button" size="sm" variant="ghost" onClick={() => { setFailure(undefined); setRetry(n => n + 1); }}>Thử lại</Button>}
            </div>
          )}
          {data && data.total > 0 && (
            <div className="tw:mt-1 tw:flex tw:items-center tw:justify-between tw:gap-2 tw:border-t tw:border-solid tw:border-border tw:pt-2">
              <small aria-live="polite" className="tw:text-xs tw:text-muted-foreground">
                {start + 1}–{start + data.items.length} / {data.total.toLocaleString('vi-VN')}
              </small>
              <div className="tw:flex tw:gap-1">
                <Button type="button" size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(n => n - 1)}>Trước</Button>
                <Button type="button" size="sm" variant="outline" disabled={start + data.items.length >= data.total} onClick={() => setPage(n => n + 1)}>Sau</Button>
              </div>
            </div>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

