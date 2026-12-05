/**
 * FILE: status-ui.tsx
 * VAI TRÒ: Ánh xạ mã trạng thái nghiệp vụ (phiếu nhập, lệnh chế biến, cấp/hoàn NVL, hao hụt, xuất kho, BOM...) sang nhãn tiếng Việt và màu badge.
 * LUỒNG NGHIỆP VỤ: Dùng chung ở mọi màn hình hiển thị trạng thái chứng từ trong web-warehouse.
 */
import { Badge } from "@/components/ui/badge";
export type StatusArea = 'receipt' | 'order' | 'issue' | 'run' | 'return' | 'waste' | 'export' | 'catalog' | 'bom';
const entries: Record<StatusArea, Record<string, [string, string]>> = {
  receipt: { DRAFT: ['Nháp · chưa nhập kho', 'draft'], POSTED: ['Đã nhập kho', 'done'] },
  order: { NEW: ['Chờ nhân viên nhận', 'pending'], RECEIVED: ['Đã nhận · chờ chế biến', 'info'], IN_PROGRESS: ['Đã ghi nhận sản lượng', 'info'], COMPLETED: ['Đã đóng lệnh', 'done'], CANCELLED: ['Đã hủy', 'muted'] },
  issue: { PENDING: ['Chờ kho cấp', 'pending'], APPROVED: ['Đã cấp nguyên liệu', 'done'], REJECTED: ['Đã từ chối cấp', 'rejected'] },
  run: { PENDING: ['Chờ nghiệm thu', 'pending'], INSPECTED: ['Đã nghiệm thu', 'done'] },
  return: { PENDING: ['Chờ duyệt hoàn', 'pending'], APPROVED: ['Đã hoàn về kho', 'done'], REJECTED: ['Đã từ chối hoàn', 'rejected'] },
  waste: { PENDING: ['Chờ duyệt hao hụt', 'pending'], APPROVED: ['Đã ghi nhận hao hụt', 'done'], REJECTED: ['Đã từ chối hao hụt', 'rejected'] },
  export: { PENDING: ['Chờ kho duyệt xuất', 'pending'], APPROVED: ['Đã xuất khỏi kho', 'done'], REJECTED: ['Đã từ chối xuất', 'rejected'] },
  catalog: { ACTIVE: ['Đang sử dụng', 'done'], INACTIVE: ['Ngừng sử dụng', 'muted'] },
  bom: { DRAFT: ['Nháp · chưa áp dụng', 'draft'], CURRENT: ['Đang dùng cho lệnh mới', 'done'], SCHEDULED: ['Chưa đến ngày hiệu lực', 'pending'], HISTORY: ['Phiên bản trước', 'muted'] },
};
/** Tra cứu nhãn tiếng Việt và tông màu tương ứng với mã trạng thái trong từng phân hệ. */
export function statusInfo(area: StatusArea, code: string) { const [label, tone] = entries[area][code] || [code, 'muted']; return { label, tone }; }
const tones: Record<string, string> = {
  draft: 'tw:bg-muted tw:text-muted-foreground',
  muted: 'tw:bg-muted tw:text-muted-foreground',
  done: 'tw:bg-emerald-50 tw:text-emerald-800',
  info: 'tw:bg-blue-50 tw:text-blue-800',
  pending: 'tw:bg-warning-background tw:text-warning-foreground',
  rejected: 'tw:bg-red-50 tw:text-red-800',
};

/** Badge hiển thị trạng thái nghiệp vụ có chấm tròn màu đồng bộ theo tông trạng thái. */
export function StatusBadge({ area, code }: { area: StatusArea; code: string }) {
  const { label, tone } = statusInfo(area, code);
  return (
    <Badge variant="secondary" className={tones[tone]}>
      <span className="tw:size-1.5 tw:rounded-full tw:bg-current" aria-hidden="true" />
      {label}
    </Badge>
  );
}
