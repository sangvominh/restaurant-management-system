'use client';

import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Download, Link2, Printer, X } from 'lucide-react';
import QRCode from 'qrcode';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import type { DiningTable } from './sales-api';

const QR_BASE_URL_KEY = 'rms_restaurant_qr_base_url_v1';
const QR_CUSTOM_MAP_KEY = 'rms_restaurant_qr_custom_urls_v1';

function readCustomUrls(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(QR_CUSTOM_MAP_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function getDefaultBaseUrl(): string {
  if (typeof process !== 'undefined' && process.env.NEXT_PUBLIC_CUSTOMER_WEB_URL) {
    return process.env.NEXT_PUBLIC_CUSTOMER_WEB_URL.replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined') {
    const stored = window.localStorage.getItem(QR_BASE_URL_KEY);
    if (stored) return stored.replace(/\/+$/, '');
    return `${window.location.protocol}//${window.location.hostname}:3003`;
  }
  return 'http://localhost:3003';
}

function buildTableQrUrl(baseUrl: string, tableCode: string): string {
  const cleanBase = baseUrl.trim().replace(/\/+$/, '') || 'http://localhost:3003';
  return `${cleanBase}/t/${encodeURIComponent(tableCode)}`;
}

export function TableQrModal({
  tables,
  initialTableId,
  onClose,
  embedded = false,
  singleTableOnly = false,
}: {
  tables: DiningTable[];
  initialTableId?: string;
  onClose: () => void;
  embedded?: boolean;
  singleTableOnly?: boolean;
}) {
  const activeTables = useMemo(
    () => tables.filter((t) => t.status === 'ACTIVE'),
    [tables],
  );
  const areas = useMemo(
    () => ['Tất cả', ...Array.from(new Set(activeTables.map((t) => t.area)))],
    [activeTables],
  );

  const [baseUrl, setBaseUrl] = useState<string>(getDefaultBaseUrl);
  const [customUrls, setCustomUrls] = useState<Record<string, string>>(readCustomUrls);
  const [editingQrTableId, setEditingQrTableId] = useState<string | null>(null);
  const [editingQrDraft, setEditingQrDraft] = useState('');
  const isLocalhostUrl = /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(baseUrl.trim());

  function getTableUrl(table: DiningTable): string {
    const custom = customUrls[table.id]?.trim();
    return custom || buildTableQrUrl(baseUrl, table.id);
  }

  function saveCustomUrl(tableId: string, nextUrl: string) {
    setCustomUrls((prev) => {
      const next = { ...prev };
      const cleaned = nextUrl.trim();
      if (cleaned) next[tableId] = cleaned;
      else delete next[tableId];
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(QR_CUSTOM_MAP_KEY, JSON.stringify(next));
      }
      return next;
    });
    setEditingQrTableId(null);
  }
  const [selectedArea, setSelectedArea] = useState<string>(() => {
    if (initialTableId) {
      const found = activeTables.find((t) => t.id === initialTableId);
      if (found) return found.area;
    }
    return 'Tất cả';
  });
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const visibleTables = useMemo(() => {
    const list =
      selectedArea === 'Tất cả'
        ? activeTables
        : activeTables.filter((t) => t.area === selectedArea);
    if (initialTableId) {
      return [...list].sort((a, b) =>
        a.id === initialTableId ? -1 : b.id === initialTableId ? 1 : a.name.localeCompare(b.name),
      );
    }
    return list;
  }, [activeTables, selectedArea, initialTableId]);

  useEffect(() => {
    if (typeof window !== 'undefined' && baseUrl.trim()) {
      window.localStorage.setItem(QR_BASE_URL_KEY, baseUrl.trim().replace(/\/+$/, ''));
    }
  }, [baseUrl]);

  useEffect(() => {
    let cancelled = false;
    async function generateAll() {
      const next: Record<string, string> = {};
      for (const table of visibleTables) {
        const url = getTableUrl(table);
        try {
          next[table.id] = await QRCode.toDataURL(url, {
            width: 320,
            margin: 2,
            color: { dark: '#111827', light: '#FFFFFF' },
          });
        } catch {
          // ignore single table failure
        }
      }
      if (!cancelled) setQrMap(next);
    }
    void generateAll();
    return () => {
      cancelled = true;
    };
  }, [visibleTables, baseUrl, customUrls]);

  async function copyLink(table: DiningTable) {
    const url = getTableUrl(table);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(table.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === table.id ? null : prev)), 1800);
    } catch {
      // ignore clipboard errors
    }
  }

  function downloadQr(table: DiningTable) {
    const dataUrl = qrMap[table.id];
    if (!dataUrl) return;
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `QR-${table.name.replace(/\s+/g, '-')}-${table.id.slice(-6)}.png`;
    link.click();
  }

  function printQrCards(targetTables: DiningTable[]) {
    const win = window.open('', '_blank', 'width=900,height=700');
    if (!win) return;
    const cardsHtml = targetTables
      .map((table) => {
        const img = qrMap[table.id] || '';
        const url = getTableUrl(table);
        return `
          <div class="qr-card">
            <div class="brand">bbqHouse · GỌI MÓN TẠI BÀN</div>
            <div class="table-name">${table.name}</div>
            <div class="table-meta">${table.area} · ID: ${table.id}</div>
            ${img ? `<img src="${img}" alt="QR ${table.name}" />` : ''}
            <div class="hint">Quét mã QR bằng camera điện thoại để xem thực đơn và gọi món</div>
            <div class="url">${url}</div>
          </div>
        `;
      })
      .join('');

    win.document.write(`<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>In mã QR cố định tại bàn</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; margin: 20px; color: #111827; }
    .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 20px; }
    .qr-card { border: 2px solid #e5e7eb; border-radius: 16px; padding: 20px; text-align: center; page-break-inside: avoid; }
    .brand { font-size: 12px; font-weight: 700; letter-spacing: 0.08em; color: #e53935; margin-bottom: 6px; }
    .table-name { font-size: 24px; font-weight: 800; margin-bottom: 4px; }
    .table-meta { font-size: 13px; color: #4b5563; margin-bottom: 12px; }
    .qr-card img { width: 200px; height: 200px; display: block; margin: 0 auto 12px; }
    .hint { font-size: 12px; color: #374151; margin-bottom: 6px; }
    .url { font-size: 10px; color: #6b7280; word-break: break-all; }
    @media print { body { margin: 8px; } }
  </style>
</head>
<body>
  <div class="grid">${cardsHtml}</div>
  <script>window.onload = () => { window.print(); };</script>
</body>
</html>`);
    win.document.close();
  }

  const content = (
    <div
      className={
        embedded
          ? 'tw:flex tw:flex-col tw:gap-4 tw:font-sans tw:text-foreground'
          : `tw:flex tw:w-full tw:flex-col tw:overflow-hidden tw:rounded-xl tw:border tw:border-solid tw:border-border tw:bg-card tw:font-sans tw:text-foreground tw:shadow-2xl ${singleTableOnly ? 'tw:max-w-md' : 'tw:max-h-[90vh] tw:max-w-5xl'}`
      }
    >
      {/* Header */}
      <div
        className={
          embedded
            ? 'tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-3'
            : 'tw:flex tw:items-start tw:justify-between tw:gap-3 tw:border-b tw:border-solid tw:border-border tw:px-5 tw:py-4'
        }
      >
        <div>
          <h2 className="tw:m-0 tw:text-base tw:font-semibold tw:tracking-tight tw:text-foreground">
            {singleTableOnly && visibleTables[0]
              ? `Mã QR · ${visibleTables[0].name}`
              : 'Quản lý mã QR bàn'}
          </h2>
          <p className="tw:m-0 tw:mt-1 tw:text-xs tw:text-muted-foreground">
            Khách quét mã sẽ tự mở thực đơn và nhận diện đúng bàn.
          </p>
        </div>
        <div className="tw:flex tw:items-center tw:gap-2">
          {!singleTableOnly && (
            <Button
              type="button"
              size="sm"
              disabled={!visibleTables.length}
              onClick={() => printQrCards(visibleTables)}
            >
              <Printer className="tw:size-3.5" aria-hidden="true" />
              In tất cả ({visibleTables.length})
            </Button>
          )}
          {!embedded && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="tw:size-8 tw:px-0"
              onClick={onClose}
              aria-label="Đóng"
            >
              <X className="tw:size-4" aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>

      {/* Filter & Base URL bar */}
      {!singleTableOnly && (
        <Card className={embedded ? 'tw:gap-0 tw:py-0' : 'tw:rounded-none tw:border-x-0 tw:border-t-0 tw:bg-muted/25 tw:py-0 tw:shadow-none'}>
          <CardContent className="tw:flex tw:flex-col tw:gap-2.5 tw:px-4 tw:py-3">
            <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-3">
              <label className="tw:m-0 tw:flex tw:min-w-64 tw:flex-1 tw:items-center tw:gap-2 tw:text-xs tw:font-medium tw:text-foreground">
                <span className="tw:whitespace-nowrap tw:text-muted-foreground">Địa chỉ Web khách</span>
                <Input
                  type="url"
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                  placeholder="http://192.168.1.10:3003"
                  className="tw:h-8 tw:flex-1 tw:bg-card tw:text-xs"
                />
              </label>
              <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-1.5">
                {areas.map((areaName) => (
                  <Button
                    key={areaName}
                    type="button"
                    size="sm"
                    variant={selectedArea === areaName ? 'default' : 'outline'}
                    className="tw:h-7 tw:px-2.5 tw:text-xs"
                    onClick={() => setSelectedArea(areaName)}
                  >
                    {areaName}
                  </Button>
                ))}
              </div>
            </div>
            {isLocalhostUrl && (
              <div className="tw:rounded-md tw:border tw:border-solid tw:border-[#f5a623]/40 tw:bg-[#ffefcf]/70 tw:px-3 tw:py-2 tw:text-xs tw:text-[#8a4b08]">
                <strong>Lưu ý khi quét bằng điện thoại:</strong> Địa chỉ đang là{' '}
                <code className="tw:font-mono">localhost</code> nên điện thoại không truy cập được. Hãy đổi sang IP Wi-Fi (VD: <code className="tw:font-mono">http://192.168.1.x:3003</code>) hoặc tên miền thật.
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* QR Grid */}
      <div
        className={
          singleTableOnly
            ? 'tw:p-5'
            : embedded
              ? 'tw:grid tw:grid-cols-1 tw:gap-4 tw:sm:grid-cols-2 tw:md:grid-cols-3 tw:lg:grid-cols-4'
              : 'tw:grid tw:grid-cols-1 tw:gap-4 tw:overflow-y-auto tw:p-5 tw:sm:grid-cols-2 tw:md:grid-cols-3'
        }
      >
        {(singleTableOnly && initialTableId
          ? activeTables.filter((t) => t.id === initialTableId)
          : visibleTables
        ).map((table) => {
          const url = getTableUrl(table);
          const isHighlighted = !singleTableOnly && table.id === initialTableId;
          const isEditingThis = editingQrTableId === table.id;
          return (
            <div
              key={table.id}
              className={`tw:flex tw:flex-col tw:items-center tw:rounded-xl tw:border tw:border-solid tw:bg-card tw:p-4 tw:text-center tw:transition-colors ${
                isHighlighted ? 'tw:border-foreground tw:ring-1 tw:ring-foreground' : 'tw:border-border'
              }`}
            >
              <div className="tw:text-sm tw:font-semibold tw:text-foreground">{table.name}</div>
              <div className="tw:mb-3 tw:mt-0.5 tw:text-xs tw:text-muted-foreground">
                {table.area} · <code className="tw:font-mono">{table.id.slice(-6)}</code>
              </div>

              {qrMap[table.id] ? (
                <div className="tw:rounded-lg tw:border tw:border-solid tw:border-border tw:bg-white tw:p-2">
                  <img
                    src={qrMap[table.id]}
                    alt={`QR ${table.name}`}
                    className={singleTableOnly ? 'tw:block tw:size-52' : 'tw:block tw:size-40'}
                  />
                </div>
              ) : (
                <div className="tw:flex tw:size-40 tw:items-center tw:justify-center tw:rounded-lg tw:bg-muted tw:text-xs tw:text-muted-foreground">
                  Đang tạo QR…
                </div>
              )}

              {isEditingThis ? (
                <div className="tw:mt-3 tw:flex tw:w-full tw:flex-col tw:gap-1.5">
                  <Input
                    type="url"
                    value={editingQrDraft}
                    onChange={(e) => setEditingQrDraft(e.target.value)}
                    placeholder={buildTableQrUrl(baseUrl, table.id)}
                    className="tw:h-7 tw:text-xs"
                  />
                  <div className="tw:flex tw:justify-center tw:gap-1.5">
                    <Button type="button" size="sm" className="tw:h-7 tw:px-2.5 tw:text-xs" onClick={() => saveCustomUrl(table.id, editingQrDraft)}>
                      Lưu
                    </Button>
                    <Button type="button" size="sm" variant="outline" className="tw:h-7 tw:px-2 tw:text-xs" onClick={() => saveCustomUrl(table.id, '')}>
                      Mặc định
                    </Button>
                    <Button type="button" size="sm" variant="ghost" className="tw:h-7 tw:px-2 tw:text-xs" onClick={() => setEditingQrTableId(null)}>
                      Hủy
                    </Button>
                  </div>
                </div>
              ) : (
                <div
                  className="tw:mb-3 tw:mt-2.5 tw:w-full tw:truncate tw:rounded tw:bg-muted/50 tw:px-2 tw:py-1 tw:font-mono tw:text-[11px] tw:text-muted-foreground"
                  title={url}
                >
                  {url}
                </div>
              )}

              <div className="tw:mt-auto tw:flex tw:w-full tw:flex-wrap tw:justify-center tw:gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="tw:h-7 tw:px-2 tw:text-xs"
                  onClick={() => {
                    setEditingQrTableId(table.id);
                    setEditingQrDraft(url);
                  }}
                >
                  <Link2 className="tw:size-3" aria-hidden="true" />
                  Đổi link
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="tw:h-7 tw:px-2 tw:text-xs"
                  onClick={() => void copyLink(table)}
                >
                  {copiedId === table.id ? (
                    <Check className="tw:size-3" aria-hidden="true" />
                  ) : (
                    <Copy className="tw:size-3" aria-hidden="true" />
                  )}
                  {copiedId === table.id ? 'Đã chép' : 'Chép'}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="tw:h-7 tw:px-2 tw:text-xs"
                  onClick={() => downloadQr(table)}
                >
                  <Download className="tw:size-3" aria-hidden="true" />
                  PNG
                </Button>
                <Button
                  type="button"
                  size="sm"
                  className="tw:h-7 tw:px-2.5 tw:text-xs"
                  onClick={() => printQrCards([table])}
                >
                  <Printer className="tw:size-3" aria-hidden="true" />
                  In
                </Button>
              </div>
            </div>
          );
        })}
        {!visibleTables.length && (
          <p className="tw:col-span-full tw:py-8 tw:text-center tw:text-sm tw:text-muted-foreground">
            Chưa có bàn đang hoạt động để tạo mã QR.
          </p>
        )}
      </div>
    </div>
  );

  if (embedded) return content;

  return (
    <div
      className="tw:fixed tw:inset-0 tw:z-[80] tw:flex tw:items-center tw:justify-center tw:bg-black/40 tw:p-4 tw:backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Mã QR cố định tại bàn"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {content}
    </div>
  );
}
