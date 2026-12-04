"use client";

import { useState } from "react";
import { bbqFallbackPhoto } from "@/lib/bbq-photo";
import { API_BASE_URL } from "@/lib/api";
import { resolveProductImageUrl } from "@/lib/format";

interface ProductImageProps {
  imageUrl: string | null | undefined;
  alt: string;
  categoryName?: string;
  className?: string;
  dimmed?: boolean;
}

export function ProductImage({
  imageUrl,
  alt,
  categoryName,
  className = "",
  dimmed = false,
}: ProductImageProps) {
  const apiSrc = resolveProductImageUrl(imageUrl, API_BASE_URL);
  const [failedSrcs, setFailedSrcs] = useState<string[]>([]);

  const candidateSrc =
    apiSrc && !failedSrcs.includes(apiSrc)
      ? apiSrc
      : bbqFallbackPhoto(alt, categoryName);

  return (
    <div
      className={`relative overflow-hidden bg-surface-soft select-none ${className}`}
    >
      {candidateSrc ? (
        // Dùng img tiêu chuẩn để hỗ trợ URL ảnh động từ cửa hàng
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={candidateSrc}
          alt={alt}
          loading="lazy"
          onError={() =>
            setFailedSrcs((prev) =>
              prev.includes(candidateSrc) ? prev : [...prev, candidateSrc],
            )
          }
          className={`h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03] ${
            dimmed ? "opacity-50 grayscale" : ""
          }`}
        />
      ) : (
        <div
          className={`flex h-full w-full items-center justify-center bg-surface-soft text-brand-active ${
            dimmed ? "opacity-50 grayscale" : ""
          }`}
          aria-label={alt}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-6 w-6"
            aria-hidden="true"
          >
            <path d="M12 3c1.5 2.4 3 4.2 3 6.5a3 3 0 1 1-6 0C9 7.2 10.5 5.4 12 3Z" />
            <path d="M5 14h14" />
            <path d="M6.5 14a5.5 5.5 0 0 0 11 0" />
            <path d="M9 19.5 7.5 21" />
            <path d="M15 19.5 16.5 21" />
          </svg>
        </div>
      )}
    </div>
  );
}
