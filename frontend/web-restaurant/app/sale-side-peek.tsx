'use client';
/**
 * FILE: sale-side-peek.tsx
 * VAI TRÒ: Ngăn xem nhanh chi tiết hóa đơn (Subform Side Peek) hiển thị danh sách món, khách hàng, thanh toán, lịch sử chỉnh sửa và nút In bill 80mm.
 * LUỒNG NGHIỆP VỤ: Mở ở cột phải của `sales-orders.tsx`; tự động gọi `GET sales/:id` (có cache RAM) khi danh sách phân trang chỉ trả dữ liệu tóm tắt;
 *   gọi `printSaleReceipt` từ `bill-receipt.tsx` hoặc mở `SaleEditor` nếu đơn còn đang phục vụ.
 */

import { useEffect, useState } from 'react';
import { Printer, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { detailClass, hintClass } from './sales-workspace-ui';
import { printSaleReceipt } from './bill-receipt';
import { api, can, fmt, money, statuses, type Sale, type User } from './sales-api';
import { dateVN } from './sales-dates';

// Bộ đệm RAM lưu chi tiết các hóa đơn lịch sử đã tải để bấm qua lại giữa các dòng không phải gọi lại API
const detailCache = new Map<string, Sale>();

/** Màu trạng thái chuẩn theo DESIGN-vercel.md (Geist tokens) */
export function saleStatusBadgeClass(status: string) {
  switch (status) {
    case 'COMPLETED':
      return 'tw:border-[#50e3c2] tw:bg-[#aaffec]/45 tw:text-[#171717]';
    case 'CONFIRMED':
      return 'tw:border-[#0070f3]/35 tw:bg-[#d3e5ff]/60 tw:text-[#0761d1]';
    case 'DRAFT':
      return 'tw:border-[#f5a623]/45 tw:bg-[#ffefcf] tw:text-[#ab570a]';
    case 'CANCELLED':
      return 'tw:border-[#ee0000]/30 tw:bg-[#ee0000]/8 tw:text-[#c50000]';
    default:
      return 'tw:bg-card tw:text-foreground';
  }
}

interface SaleSidePeekProps {
  sale: Sale;
  user: User;
  onClose: () => void;
  onOpenEditor: (sale: Sale) => void;
}

/**
 * Subform chi tiết hóa đơn dạng Side Peek (giống Notion):
 * Mở ở nửa phải màn hình mà không khóa danh sách hóa đơn bên trái,
 * tích hợp nút In bill trực tiếp trên header.
 */
export default function SaleSidePeek({
  sale: summarySale,
  user,
  onClose,
  onOpenEditor,
}: SaleSidePeekProps) {
  // printError = thông báo lỗi nếu trình duyệt chặn popup in bill; loadedDetail = bản ghi đầy đủ có danh sách món (lines)
  const [printError, setPrintError] = useState('');
  const [loadedDetail, setLoadedDetail] = useState<Sale | null>(
    () => (summarySale.lines.length > 0 ? summarySale : detailCache.get(summarySale.id) ?? null),
  );
  // Chỉ bật trạng thái đang tải nếu bản ghi tóm tắt chưa có lines, không phải đơn nháp và chưa có trong detailCache
  const [loadingDetail, setLoadingDetail] = useState(
    () => summarySale.lines.length === 0 && summarySale.status !== 'DRAFT' && !detailCache.has(summarySale.id),
  );

  // Bước 1: Effect kiểm tra bản ghi summarySale — nếu chưa có lines thì ưu tiên lấy từ detailCache, chưa có nữa mới gọi api() từ sales-api.ts
  useEffect(() => {
    // Nhánh 1: Dữ liệu truyền vào đã đủ danh sách món hoặc là đơn nháp rỗng -> dùng trực tiếp
    if (summarySale.lines.length > 0 || summarySale.status === 'DRAFT') {
      setLoadedDetail(summarySale);
      setLoadingDetail(false);
      return;
    }
    // Nhánh 2: Đã từng tải đơn này trước đó -> lấy ngay từ detailCache trong RAM
    const cached = detailCache.get(summarySale.id);
    if (cached) {
      setLoadedDetail(cached);
      setLoadingDetail(false);
      return;
    }
    // Nhánh 3: Gọi api('sales/:id') từ sales-api.ts để lấy đầy đủ lines và lịch sử điều chỉnh món, sau đó lưu cache
    let active = true;
    setLoadingDetail(true);
    api<Sale>(`sales/${summarySale.id}`)
      .then((full) => {
        detailCache.set(summarySale.id, full);
        if (active) setLoadedDetail(full);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingDetail(false);
      });
    return () => {
      active = false;
    };
  }, [summarySale]);

  // Ưu tiên dùng bản chi tiết đầy đủ (loadedDetail); tính quyền sửa đơn bằng can() từ sales-api.ts
  const sale = loadedDetail ?? summarySale;

  const isOpenOrder = ['DRAFT', 'CONFIRMED'].includes(sale.status);
  const canEdit = isOpenOrder && can(user, 'sale:create');
  // Lọc các dòng món có số lượng > 0, đếm số món nháp chưa gửi bếp và tổng số lần điều chỉnh món
  const activeLines = sale.lines.filter((l) => Number(l.quantity) > 0);
  const draftLinesCount = sale.lines.filter((l) => !l.sentAt).length;
  const totalChanges = sale.lines.reduce((sum, l) => sum + (l.changes?.length || 0), 0);

  return (
    <aside
      aria-label={`Chi tiết hóa đơn ${sale.code}`}
      className="tw:fixed tw:inset-y-3 tw:right-3 tw:z-[44] tw:flex tw:w-[min(520px,calc(100vw-1.5rem))] tw:min-w-0 tw:flex-col tw:border-0 tw:bg-transparent tw:p-0 tw:min-[1121px]:sticky tw:min-[1121px]:top-20 tw:min-[1121px]:right-auto tw:min-[1121px]:bottom-auto tw:min-[1121px]:z-auto tw:min-[1121px]:w-full"
    >
      <Card className="tw:min-h-0 tw:min-w-0 tw:flex-1 tw:gap-0 tw:overflow-hidden tw:py-0 tw:shadow-floating tw:tabular-nums tw:min-[1121px]:max-h-[calc(100dvh-6.5rem)] tw:min-[1121px]:shadow-none">
          <CardHeader className="tw:flex tw:items-start tw:justify-between tw:gap-3 tw:px-5 tw:py-4">
            <div className="tw:min-w-0 tw:space-y-1">
              <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-2">
                <CardTitle className="tw:font-mono tw:text-base tw:wrap-anywhere tw:tabular-nums">{sale.code}</CardTitle>
                <Badge variant="outline" className={`tw:rounded-md ${saleStatusBadgeClass(sale.status)}`}>{statuses[sale.status] || sale.status}</Badge>
              </div>
              <small className={detailClass}>
                {sale.table ? `Tại bàn · ${sale.table.name} (${sale.table.area})` : 'Mang đi'} · Mở lúc {dateVN(sale.createdAt)}
              </small>
            </div>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="tw:size-8 tw:shrink-0 tw:px-0"
              onClick={onClose}
              aria-label="Đóng chi tiết hóa đơn"
              title="Đóng (Esc)"
            >
              <X className="tw:size-4" aria-hidden="true" />
            </Button>
          </CardHeader>

          {printError && (
            <p className="tw:mx-5 tw:mb-2 tw:rounded-md tw:bg-[#ee0000]/8 tw:px-3 tw:py-1.5 tw:text-xs tw:text-[#c50000]" role="alert">
              {printError}
            </p>
          )}

          <Separator />
          <div className="tw:min-h-0 tw:flex-1 tw:overflow-y-auto">
            <CardContent className="tw:flex tw:min-w-0 tw:flex-col tw:gap-4 tw:p-5">
              {draftLinesCount > 0 && isOpenOrder && (
                <p className="tw:m-0 tw:rounded-md tw:bg-warning-background tw:px-3 tw:py-2 tw:text-xs tw:text-warning-foreground tw:tabular-nums">
                  Đơn còn {draftLinesCount} dòng món nháp chưa xác nhận gửi bếp.
                </p>
              )}

              {/* 1. Danh sách món trong hóa đơn */}
              <div className="tw:min-w-0 tw:space-y-2">
                <h4 className="tw:m-0 tw:text-label-sm tw:tabular-nums">Danh sách món ({activeLines.length})</h4>
                {activeLines.length === 0 ? (
                  <p className={hintClass}>
                    {loadingDetail ? 'Đang tải danh sách món…' : 'Hóa đơn chưa có món nào.'}
                  </p>
                ) : (
                  <div className="tw:rounded-md tw:border tw:border-solid tw:border-border">
                    <Table className="tw:tabular-nums">
                      <TableHeader className="tw:bg-muted/40 tw:[&_th]:bg-muted/40">
                        <TableRow>
                          <TableHead>Món</TableHead>
                          <TableHead className="tw:text-right">SL</TableHead>
                          <TableHead className="tw:text-right">Đơn giá</TableHead>
                          <TableHead className="tw:text-right">Thành tiền</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {activeLines.map((line) => (
                          <TableRow key={line.id}>
                            <TableCell className="tw:whitespace-normal">
                              <strong className="tw:font-medium">{line.productName}</strong>
                              {!line.sentAt && <small className="tw:mt-1 tw:block tw:text-xs tw:text-warning-foreground">Nháp chưa gửi</small>}
                              {line.note && <small className={detailClass}>Ghi chú: {line.note}</small>}
                            </TableCell>
                            <TableCell className="tw:text-right tw:tabular-nums">
                              {fmt(line.quantity)} {line.product.unit.symbol}
                            </TableCell>
                            <TableCell className="tw:text-right tw:tabular-nums">{money(line.unitPrice)}</TableCell>
                            <TableCell className="tw:text-right tw:tabular-nums">
                              <strong>
                                {money(Number(line.quantity) * Number(line.unitPrice))}
                              </strong>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </div>

              {/* 2. Tổng kết tiền — đặt ngay dưới danh sách món theo đúng thói quen đọc hóa đơn */}
              <dl className="tw:m-0 tw:space-y-2 tw:rounded-md tw:border tw:border-solid tw:border-border tw:bg-muted/25 tw:px-4 tw:py-3 tw:text-sm tw:tabular-nums tw:[&>div]:flex tw:[&>div]:justify-between tw:[&>div]:gap-3 tw:[&_dd]:m-0 tw:[&_dd]:shrink-0">
                <div className="tw:text-muted-foreground"><dt>Tiền hàng</dt><dd className="tw:text-foreground">{money(sale.subtotalAmount)}</dd></div>
                <div className="tw:text-muted-foreground">
                  <dt>{sale.voucherCode ? `Khuyến mãi · ${sale.voucherCode}` : 'Giảm giá'}</dt>
                  <dd className={Number(sale.discountAmount) > 0 ? 'tw:text-foreground' : ''}>{Number(sale.discountAmount) > 0 ? '−' : ''}{money(sale.discountAmount)}</dd>
                </div>
                <div className="tw:border-t tw:border-solid tw:border-border tw:pt-2 tw:text-base tw:font-semibold">
                  <dt>Tổng thanh toán</dt><dd>{money(sale.total)}</dd>
                </div>
              </dl>

              {/* 3. Thông tin khách hàng, nhân viên & thanh toán (gom 1 nơi, không lặp ở header) */}
              <dl className="tw:m-0 tw:grid tw:grid-cols-2 tw:gap-3 tw:rounded-md tw:bg-muted/30 tw:p-3.5 tw:text-xs tw:tabular-nums tw:[&_dd]:m-0 tw:[&_dd]:mt-1 tw:[&_dd]:font-medium tw:[&_dt]:text-muted-foreground">
                <div>
                  <dt>Khách hàng</dt>
                  <dd>{sale.customer ? `${sale.customer.name} · ${sale.customer.phone}` : 'Khách lẻ'}</dd>
                </div>
                <div>
                  <dt>Nhân viên lập</dt>
                  <dd>{sale.createdBy.name}</dd>
                </div>
                {sale.payment ? (
                  <>
                    <div>
                      <dt>Thanh toán lúc</dt>
                      <dd>{dateVN(sale.payment.paidAt)}</dd>
                    </div>
                    <div>
                      <dt>Phương thức</dt>
                      <dd>
                        {sale.payment.method === 'CASH' ? 'Tiền mặt' : 'Chuyển khoản'}
                      </dd>
                    </div>
                  </>
                ) : sale.closedAt ? (
                  <div>
                    <dt>Đóng / hủy lúc</dt>
                    <dd>{dateVN(sale.closedAt)}</dd>
                  </div>
                ) : (
                  <div>
                    <dt>Trạng thái thanh toán</dt>
                    <dd>Chưa thanh toán</dd>
                  </div>
                )}
              </dl>

              {/* 4. Lịch sử chỉnh sửa món */}
              {totalChanges > 0 && (
                <details className="tw:rounded-md tw:border tw:border-solid tw:border-border tw:p-3 tw:text-sm tw:tabular-nums">
                  <summary className="tw:cursor-pointer tw:text-label-sm">Lịch sử điều chỉnh món ({totalChanges})</summary>
                  <ul className="tw:mb-0 tw:mt-2 tw:space-y-2 tw:pl-5">
                    {sale.lines.flatMap((line) =>
                      line.changes.map((c) => (
                        <li key={c.id}>
                          <strong>{line.productName}</strong>: {fmt(c.previousQuantity)} →{' '}
                          {fmt(c.quantity)} {line.product.unit.symbol}
                          <small className={detailClass}>
                            {c.changedBy.name} · {dateVN(c.changedAt)}
                            {c.reason ? ` · ${c.reason}` : ''}
                          </small>
                        </li>
                      )),
                    )}
                  </ul>
                </details>
              )}
            </CardContent>
          </div>

          {/* Footer cố định với hành động chính nổi bật */}
          <Separator />
          <div className="tw:flex tw:items-center tw:justify-end tw:gap-2 tw:bg-card tw:px-5 tw:py-3">
            {canEdit && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => onOpenEditor(sale)}
                title="Mở toàn màn hình để thêm món / thanh toán"
              >
                Chỉnh sửa đơn
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              disabled={loadingDetail}
              onClick={() => setPrintError(printSaleReceipt(sale) || '')}
              title="In / Lưu PDF hóa đơn 80mm"
            >
              <Printer className="tw:size-3.5" aria-hidden="true" />
              In bill
            </Button>
          </div>
        </Card>
      </aside>
  );
}
