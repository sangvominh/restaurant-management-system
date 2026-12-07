'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';

export interface ConfirmOptions {
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

type PendingConfirm = {
  options: ConfirmOptions;
  resolve: (value: boolean) => void;
};

let listener: ((pending: PendingConfirm | null) => void) | null = null;
const queue: PendingConfirm[] = [];
let active: PendingConfirm | null = null;

function flush() {
  if (active || !queue.length) return;
  active = queue.shift() ?? null;
  listener?.(active);
}

function inferDefaults(message: string): Pick<ConfirmOptions, 'title' | 'confirmLabel' | 'danger'> {
  const lower = message.toLowerCase();
  if (lower.includes('xóa') || lower.includes('hủy') || lower.includes('từ chối') || lower.includes('bỏ')) {
    return { title: 'Xác nhận thao tác', confirmLabel: 'Xác nhận', danger: true };
  }
  return { title: 'Xác nhận thao tác', confirmLabel: 'Xác nhận', danger: false };
}

/**
 * Mở hộp thoại xác nhận thiết kế theo chuẩn hệ thống (thay thế hoàn toàn window.confirm).
 */
export function confirmDialog(input: string | ConfirmOptions): Promise<boolean> {
  const raw: ConfirmOptions = typeof input === 'string' ? { message: input } : input;
  const defaults = inferDefaults(raw.message);
  const options: ConfirmOptions = {
    title: raw.title ?? defaults.title,
    message: raw.message,
    confirmLabel: raw.confirmLabel ?? defaults.confirmLabel,
    cancelLabel: raw.cancelLabel ?? 'Hủy',
    danger: raw.danger ?? defaults.danger,
  };
  return new Promise<boolean>((resolve) => {
    queue.push({ options, resolve });
    flush();
  });
}

export function ConfirmHost() {
  const [current, setCurrent] = useState<PendingConfirm | null>(active);

  useEffect(() => {
    listener = setCurrent;
    setCurrent(active);
    return () => {
      if (listener === setCurrent) listener = null;
    };
  }, []);

  function settle(result: boolean) {
    if (!active) return;
    const done = active;
    active = null;
    setCurrent(null);
    done.resolve(result);
    flush();
  }

  useEffect(() => {
    if (!current) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        settle(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [current]);

  if (!current) return null;
  const { title, message, confirmLabel, cancelLabel, danger } = current.options;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="app-confirm-title"
      aria-describedby="app-confirm-message"
      onClick={(e) => {
        if (e.target === e.currentTarget) settle(false);
      }}
      className="tw:fixed tw:inset-0 tw:z-[120] tw:flex tw:items-center tw:justify-center tw:bg-black/40 tw:p-4 tw:backdrop-blur-[2px]"
    >
      <div className="tw:w-full tw:max-w-md tw:overflow-hidden tw:rounded-xl tw:border tw:border-solid tw:border-border tw:bg-card tw:font-sans tw:text-foreground tw:shadow-2xl">
        <div className="tw:px-5 tw:pt-5 tw:pb-4">
          <h2 id="app-confirm-title" className="tw:m-0 tw:text-base tw:font-semibold tw:tracking-tight tw:text-foreground">
            {title}
          </h2>
          <p id="app-confirm-message" className="tw:m-0 tw:mt-2 tw:text-sm tw:leading-relaxed tw:text-muted-foreground">
            {message}
          </p>
        </div>
        <div className="tw:flex tw:items-center tw:justify-end tw:gap-2 tw:border-t tw:border-solid tw:border-border tw:bg-muted/30 tw:px-5 tw:py-3">
          <Button type="button" variant="outline" size="sm" onClick={() => settle(false)}>
            {cancelLabel}
          </Button>
          <Button
            type="button"
            size="sm"
            variant={danger ? 'destructive' : 'default'}
            autoFocus
            onClick={() => settle(true)}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
