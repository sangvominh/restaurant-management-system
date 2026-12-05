/**
 * FILE: receipt-model.ts
 * VAI TRÒ: Định nghĩa mô hình dữ liệu phiếu nhập kho (NVL và thành phẩm mua sẵn), bộ chuyển đổi API, tính tổng tiền và gộp dòng hàng trùng.
 * LUỒNG NGHIỆP VỤ: Dùng chung cho `receipt-workspace.tsx`, `receipt-editor.tsx`, `receipt-detail.tsx` và xuất Excel `warehouse-excel.ts`.
 */
import type { CatalogItem } from './catalog-api';
import type { ExportReceiptSummary } from './warehouse-excel';
import { addQuantities, samePrice, type ExcelCatalogItem } from './warehouse-values';

export type ReceiptKind = 'material' | 'product';

export interface DraftLine {
  id?: string;
  itemId: string;
  lotCode: string;
  autoLot?: boolean;
  quantity: string;
  unitPrice: string;
  manufacturedAt: string;
  expiryDate: string;
}

interface ReceiptLine extends DraftLine {
  id: string;
  item: CatalogItem;
}

interface ReceiptHeader {
  id: string;
  code: string;
  status: string;
  note: string | null;
  supplierId: string;
  supplier: CatalogItem;
  receivedAt: string;
  createdBy: { name: string; accountId?: string | null };
  postedAt?: string | null;
  postedBy?: { name: string } | null;
}

export interface Receipt extends ReceiptHeader {
  lines: ReceiptLine[];
}

type ApiReceipt = ReceiptHeader & {
  lines: Array<{
    id: string;
    quantity: string;
    unitPrice: string;
    lot?: { code: string; expiryDate: string | null; material: CatalogItem };
    product?: CatalogItem;
    lotCode?: string;
    manufacturedAt?: string;
    expiryDate?: string;
  }>;
};

export interface ApiReferences {
  materials?: CatalogItem[];
  products?: CatalogItem[];
  suppliers: CatalogItem[];
}

/** Các hàm định dạng số lượng, tiền tệ VNĐ, ngày giờ Việt Nam và nhãn trạng thái phiếu nhập. */
export const num = (value: string | number) => Number(value).toLocaleString('vi-VN', { maximumFractionDigits: 3 });
export const money = (value: string | number) => `${Number(value).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} ₫`;
export const dateTime = (value: string) => new Date(value).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
export const statusLabel = (status: string) => status === 'POSTED' ? 'Đã nhập kho' : 'Nháp';

/** Chuẩn hóa dữ liệu phiếu nhập từ API (cả 2 dạng NVL và thành phẩm) về cấu trúc `Receipt` thống nhất cho UI. */
export function adaptReceipt(receipt: ApiReceipt): Receipt {
  // Giữ nguyên thông tin đầu phiếu (receipt) và ánh xạ từng dòng hàng về cùng cấu trúc dù API trả dạng NVL (line.lot.material) hay thành phẩm (line.product)
  return {
    ...receipt,
    lines: receipt.lines.map(line => {
      // Nếu là phiếu NVL thì lấy mặt hàng từ line.lot.material; ngược lại lấy trực tiếp từ line.product
      const item = line.lot?.material ?? line.product!;
      return {
        id: line.id,
        item,
        itemId: item.id,
        // Ưu tiên mã lô trong object lot (phiếu NVL), nếu không có thì lấy lotCode phẳng (phiếu thành phẩm)
        lotCode: line.lot?.code ?? line.lotCode ?? '',
        // Cắt 10 ký tự đầu (YYYY-MM-DD) để khớp chuẩn thẻ <input type="date">
        expiryDate: (line.lot?.expiryDate ?? line.expiryDate ?? '').slice(0, 10),
        manufacturedAt: line.manufacturedAt?.slice(0, 10) ?? '',
        quantity: line.quantity,
        unitPrice: line.unitPrice,
      };
    }),
  };
}

/** Tính tổng giá trị (VNĐ) của một danh sách dòng phiếu nhập. */
export function receiptTotal(lines: DraftLine[]) {
  // Duyệt mảng dòng hàng lines, nhân (số lượng × đơn giá) rồi cộng dồn vào biến total
  return lines.reduce((total, line) => total + Number(line.quantity) * Number(line.unitPrice), 0);
}

/** Chuyển đối tượng phiếu nhập sang cấu trúc phẳng `ExportReceiptSummary` để xuất ra file Excel. */
export function receiptExport(receipt: Receipt): ExportReceiptSummary {
  // Đóng gói thông tin đầu phiếu và từng dòng hàng sang kiểu ExportReceiptSummary (từ warehouse-excel.ts) để hàm xuất Excel ghi thẳng ra sheet
  return {
    code: receipt.code,
    supplierCode: receipt.supplier.code,
    supplierName: receipt.supplier.name,
    createdByName: receipt.createdBy.name,
    // Gọi dateTime (cùng file) để đổi ISO thành ngày giờ Việt Nam
    receivedAt: dateTime(receipt.receivedAt),
    // Gọi statusLabel (cùng file) để đổi mã POSTED/DRAFT thành nhãn tiếng Việt
    statusLabel: statusLabel(receipt.status),
    note: receipt.note,
    lines: receipt.lines.map(line => ({
      lotCode: line.lotCode,
      itemCode: line.item.code ?? '',
      itemName: line.item.name,
      unitSymbol: line.item.unit?.symbol ?? '',
      manufacturedAt: line.manufacturedAt,
      expiryDate: line.expiryDate,
      quantity: Number(line.quantity),
      unitPrice: Number(line.unitPrice),
    })),
  };
}

/** Xây dựng danh mục mặt hàng kèm giá nhập gần nhất (từ các phiếu đã ghi sổ POSTED) để gợi ý đơn giá khi lập phiếu mới. */
export function receiptCatalog(items: CatalogItem[], receipts: Receipt[]): ExcelCatalogItem[] {
  // Bước 1: Quét các phiếu đã ghi sổ để lấy đơn giá gần nhất của từng mặt hàng
  const prices = new Map<string, string>();
  for (const receipt of receipts) {
    // Bỏ qua phiếu nháp (DRAFT), chỉ lấy giá tham khảo từ phiếu đã ghi sổ nhập kho (POSTED)
    if (receipt.status !== 'POSTED') continue;
    for (const line of receipt.lines) {
      // Vì danh sách receipts sắp mới nhất trước nên chỉ lưu lần gặp đầu tiên của mỗi mặt hàng
      if (!prices.has(line.itemId)) prices.set(line.itemId, line.unitPrice);
    }
  }
  // Bước 2: Gắn đơn giá mặc định vào từng mục danh mục
  return items.map(item => ({
    id: item.id,
    code: item.code,
    name: item.name,
    unitSymbol: item.unit?.symbol,
    defaultPrice: prices.get(item.id),
  }));
}

/** Gộp các dòng hàng mới vào danh sách dòng hiện có: cộng dồn số lượng nếu trùng mặt hàng + lô/HSD + đơn giá, báo lỗi nếu lệch giá/ngày hoặc quá 100 dòng. */
export function mergeDraftLines(original: DraftLine[], added: DraftLine[]): DraftLine[] {
  // Bước 1: Tạo khóa gộp theo (mặt hàng + mã lô hoặc hạn sử dụng)
  const key = (line: DraftLine) => JSON.stringify([
    line.itemId,
    line.lotCode.trim() ? 'lot' : 'expiry',
    line.lotCode.trim().toUpperCase() || line.expiryDate,
  ]);
  const rows = new Map<string, DraftLine>();
  // Bước 2: Duyệt lần lượt các dòng, kiểm tra khớp đơn giá/NSX/HSD trước khi cộng dồn số lượng bằng BigInt
  for (const line of [...original, ...added]) {
    const lineKey = key(line);
    const previous = rows.get(lineKey);
    // Nếu chưa có dòng nào cùng khóa (itemId + lot/HSD) thì đưa dòng mới vào Map
    if (!previous) {
      rows.set(lineKey, { ...line, lotCode: line.lotCode.trim() });
      continue;
    }
    // Gọi samePrice (từ warehouse-values.ts) để so sánh chính xác 2 đơn giá bằng BigInt; nếu lệch giá hoặc lệch NSX/HSD thì chặn gộp và báo lỗi
    if (!samePrice(previous.unitPrice, line.unitPrice)
      || previous.expiryDate !== line.expiryDate
      || previous.manufacturedAt !== line.manufacturedAt) {
      throw new Error(`Dòng trùng ${line.lotCode || 'lô tự cấp'} có ngày hoặc đơn giá khác nhau. Kiểm tra lại trước khi cộng số lượng.`);
    }
    // Gọi addQuantities (từ warehouse-values.ts) để cộng chính xác 2 chuỗi số lượng (tránh sai số dấu phẩy động)
    previous.quantity = addQuantities(previous.quantity, line.quantity);
  }
  // Bước 3: Kiểm tra giới hạn tối đa 100 dòng/phiếu và trả về mảng kết quả
  if (rows.size > 100) throw new Error('Mỗi phiếu tối đa 100 dòng hàng.');
  return [...rows.values()];
}
