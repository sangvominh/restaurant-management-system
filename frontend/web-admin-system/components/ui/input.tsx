import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export function Input({ className, type, ...props }: ComponentProps<'input'>) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        'tw:mt-0 tw:h-9 tw:w-full tw:min-w-0 tw:rounded-md tw:border tw:border-solid tw:border-input tw:bg-card tw:px-3 tw:py-1 tw:font-sans tw:text-sm tw:text-foreground tw:tabular-nums tw:placeholder:text-muted-foreground tw:focus-visible:border-ring tw:focus-visible:outline-none tw:focus-visible:ring-3 tw:focus-visible:ring-ring/50 tw:disabled:opacity-50',
        className,
      )}
      {...props}
    />
  );
}
