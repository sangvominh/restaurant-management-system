/**
 * FILE: report-snapshot.service.ts
 * VAI TRÒ: Điều phối việc tính toán báo cáo theo thời gian thực và chống trùng lặp các request chạy đồng thời (in-flight dedup).
 * LUỒNG NGHIỆP VỤ: Dùng chung bởi AdminReportService, WarehouseReportService và SalesReportService.
 */
import { Injectable } from '@nestjs/common';

export interface SnapshotMeta {
  fromSnapshot: boolean;
  generatedAt: string;
  createdBy: string | null;
  cooldownSeconds: number;
  nextRefreshAt: string;
}

@Injectable()
export class ReportSnapshotService {
  private readonly inFlight = new Map<string, Promise<unknown>>();

  /**
   * Luôn tính toán báo cáo trực tiếp từ dữ liệu mới nhất (real-time),
   * KHÔNG lưu bảng snapshot JSON dư thừa xuống PostgreSQL để đảm bảo chuẩn 3NF
   * và số liệu cập nhật ngay lập tức khi có hóa đơn / phiếu nhập / bảng lương mới.
   * Chỉ gộp các request trùng nhau đang chạy song song trong bộ nhớ (in-flight dedup).
   */
  async getOrCompute<T extends Record<string, unknown>>(opts: {
    reportType: string;
    filterKey: string;
    forceRefresh?: boolean;
    createdBy?: string | null;
    cooldownSeconds?: number;
    compute: () => Promise<T>;
  }): Promise<T & { _snapshot: SnapshotMeta }> {
    const { reportType, filterKey, createdBy = null } = opts;
    // Bước 1: Tạo khóa nhận diện duy nhất cho loại báo cáo + bộ lọc hiện tại
    const dedupKey = `${reportType}::${filterKey}`;
    let pending = this.inFlight.get(dedupKey) as Promise<T & { _snapshot: SnapshotMeta }> | undefined;
    // Bước 2: Nếu chưa có request giống hệt đang chạy thì thực thi hàm compute() và đính kèm metadata thời gian
    if (!pending) {
      pending = (async () => {
        const raw = await opts.compute();
        const now = new Date();
        return {
          ...raw,
          _snapshot: {
            fromSnapshot: false,
            generatedAt: now.toISOString(),
            createdBy,
            cooldownSeconds: 0,
            nextRefreshAt: now.toISOString(),
          },
        };
      })().finally(() => {
        this.inFlight.delete(dedupKey);
      });
      this.inFlight.set(dedupKey, pending);
    }

    return pending;
  }
}
