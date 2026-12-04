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

export const num = (value: string | number) => Number(value).toLocaleString('vi-VN', { maximumFractionDigits: 3 });
export const money = (value: string | number) => `${Number(value).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} ₫`;
export const dateTime = (value: string) => new Date(value).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
export const statusLabel = (status: string) => status === 'POSTED' ? 'Đã nhập kho' : 'Nháp';

export function adaptReceipt(receipt: ApiReceipt): Receipt {
  return {
    ...receipt,
    lines: receipt.lines.map(line => {
      const item = line.lot?.material ?? line.product!;
      return {
        id: line.id,
        item,
        itemId: item.id,
        lotCode: line.lot?.code ?? line.lotCode ?? '',
        expiryDate: (line.lot?.expiryDate ?? line.expiryDate ?? '').slice(0, 10),
        manufacturedAt: line.manufacturedAt?.slice(0, 10) ?? '',
        quantity: line.quantity,
        unitPrice: line.unitPrice,
      };
    }),
  };
}

export function receiptTotal(lines: DraftLine[]) {
  return lines.reduce((total, line) => total + Number(line.quantity) * Number(line.unitPrice), 0);
}

export function receiptExport(receipt: Receipt): ExportReceiptSummary {
  return {
    code: receipt.code,
    supplierCode: receipt.supplier.code,
    supplierName: receipt.supplier.name,
    createdByName: receipt.createdBy.name,
    receivedAt: dateTime(receipt.receivedAt),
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

export function receiptCatalog(items: CatalogItem[], receipts: Receipt[]): ExcelCatalogItem[] {
  const prices = new Map<string, string>();
  for (const receipt of receipts) {
    if (receipt.status !== 'POSTED') continue;
    for (const line of receipt.lines) {
      if (!prices.has(line.itemId)) prices.set(line.itemId, line.unitPrice);
    }
  }
  return items.map(item => ({
    id: item.id,
    code: item.code,
    name: item.name,
    unitSymbol: item.unit?.symbol,
    defaultPrice: prices.get(item.id),
  }));
}

export function mergeDraftLines(original: DraftLine[], added: DraftLine[]): DraftLine[] {
  const key = (line: DraftLine) => JSON.stringify([
    line.itemId,
    line.lotCode.trim() ? 'lot' : 'expiry',
    line.lotCode.trim().toUpperCase() || line.expiryDate,
  ]);
  const rows = new Map<string, DraftLine>();
  for (const line of [...original, ...added]) {
    const lineKey = key(line);
    const previous = rows.get(lineKey);
    if (!previous) {
      rows.set(lineKey, { ...line, lotCode: line.lotCode.trim() });
      continue;
    }
    if (!samePrice(previous.unitPrice, line.unitPrice)
      || previous.expiryDate !== line.expiryDate
      || previous.manufacturedAt !== line.manufacturedAt) {
      throw new Error(`Dòng trùng ${line.lotCode || 'lô tự cấp'} có ngày hoặc đơn giá khác nhau. Kiểm tra lại trước khi cộng số lượng.`);
    }
    previous.quantity = addQuantities(previous.quantity, line.quantity);
  }
  if (rows.size > 100) throw new Error('Mỗi phiếu tối đa 100 dòng hàng.');
  return [...rows.values()];
}
