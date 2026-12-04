import Link from "next/link";

export function ProductGridSkeleton({
  count = 6,
  gridClassName = "grid grid-cols-1 gap-4 sm:grid-cols-2",
}: {
  count?: number;
  gridClassName?: string;
}) {
  return (
    <div
      aria-busy="true"
      aria-label="Đang tải danh sách món ăn"
      className={gridClassName}
    >
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="flex items-center gap-3 border-b border-neutral-100 py-3">
          <div className="size-[72px] shrink-0 animate-pulse rounded-xl bg-surface-strong" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="h-4 w-3/4 animate-pulse rounded bg-surface-strong" />
            <div className="h-4 w-1/2 animate-pulse rounded bg-surface-strong" />
          </div>
          <div className="size-8 shrink-0 animate-pulse rounded-full bg-surface-strong" />
        </div>
      ))}
    </div>
  );
}

interface ApiErrorStateProps {
  message: string;
  onRetry?: () => void;
}

export function ApiErrorState({ message, onRetry }: ApiErrorStateProps) {
  return (
    <div
      role="alert"
      className="surface-card rounded-[26px] border border-danger/20 p-6 text-center sm:p-8"
    >
      <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-danger/10 text-danger">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-5 w-5"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="10" />
          <line x1="12" y1="8" x2="12" y2="12" />
          <line x1="12" y1="16" x2="12.01" y2="16" />
        </svg>
      </div>
      <h2 className="text-base font-bold text-foreground">
        Không thể tải dữ liệu
      </h2>
      <p className="mx-auto mt-1.5 max-w-md text-xs text-muted sm:text-sm">
        {message}
      </p>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="primary-action press-feedback mt-4 inline-flex h-10 items-center justify-center rounded-full px-5 text-xs font-semibold text-white sm:text-sm"
        >
          Thử tải lại
        </button>
      ) : null}
    </div>
  );
}

interface EmptyStateCardProps {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  actionHref?: string;
}

export function EmptyStateCard({
  title,
  description,
  actionLabel,
  onAction,
  actionHref,
}: EmptyStateCardProps) {
  return (
    <div className="surface-card rounded-[26px] px-6 py-10 text-center">
      <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand/10 text-brand">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-5 w-5"
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
      </div>
      <h2 className="text-base font-bold text-foreground">{title}</h2>
      <p className="mx-auto mt-1.5 max-w-md text-xs text-muted sm:text-sm">
        {description}
      </p>
      {actionLabel && onAction ? (
        <button
          type="button"
          onClick={onAction}
          className="primary-action press-feedback mt-4 inline-flex h-10 items-center justify-center rounded-full px-5 text-xs font-semibold text-white sm:text-sm"
        >
          {actionLabel}
        </button>
      ) : null}
      {actionLabel && !onAction && actionHref ? (
        <Link
          href={actionHref}
          className="primary-action press-feedback mt-4 inline-flex h-10 items-center justify-center rounded-full px-5 text-xs font-semibold text-white sm:text-sm"
        >
          {actionLabel}
        </Link>
      ) : null}
    </div>
  );
}
