import * as XLSX from 'xlsx';
import { addQuantities, normalizeVi, samePrice, suggestLotCode, vietnamTodayIso, type ExcelCatalogItem } from './warehouse-values';

export interface ParsedExcelLine {
  itemId: string;
  itemCode: string;
  autoLot?: boolean;
  itemName: string;
  unitSymbol: string;
  lotCode: string;
  quantity: string;
  unitPrice: string;
  manufacturedAt: string;
  expiryDate: string;
}

function toIsoDate(raw: unknown): string {
  if (!raw) return '';
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return raw.toISOString().slice(0, 10);
  }
  if (typeof raw === 'number') {
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${String(parsed.y).padStart(4, '0')}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
    }
  }
  const str = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    return str.slice(0, 10);
  }
  const dmy = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  return '';
}

function acceptedDate(raw: unknown): string {
  const iso = toIsoDate(raw);
  if (!iso) return '';
  const date = new Date(`${iso}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === iso ? iso : '';
}

function pickCell(row: Record<string, unknown>, aliases: string[]): unknown {
  const normalizedTargets = aliases.map(normalizeVi);
  for (const [key, val] of Object.entries(row)) {
    const normKey = normalizeVi(key);
    if (normalizedTargets.includes(normKey)) {
      return val;
    }
  }
  return '';
}

function cleanNumberString(raw: unknown, scale: number): string {
  let value = String(raw ?? '').trim();
  if (!value) return '';
  if (typeof raw === 'number') {
    value = raw.toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: scale });
    if (Math.abs(raw - Number(value)) > 1e-9) return '';
  } else if (/^\d{1,3}(?:\.\d{3})+,\d+$/.test(value)) {
    value = value.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(?:,\d{3})+\.\d+$/.test(value)) {
    value = value.replace(/,/g, '');
  } else if (new RegExp(`^\\d+,\\d{1,${scale}}$`).test(value)) {
    value = value.replace(',', '.');
  } else if (/^\d{1,3}(?:,\d{3})+$/.test(value) || /^\d{1,3}(?:\.\d{3}){2,}$/.test(value)) {
    value = value.replace(/[,.]/g, '');
  }
  return new RegExp(`^\\d{1,${18 - scale}}(?:\\.\\d{1,${scale}})?$`).test(value) ? value : '';
}

// Đọc file Excel (.xlsx), đối khớp danh mục trên RAM và cộng dồn nếu trong file có dòng trùng
export async function parseReceiptExcelFile(
  file: File,
  kind: 'material' | 'product',
  catalogItems: ExcelCatalogItem[],
  usedLotCodes?: Iterable<string>,
  draft: ReadonlyArray<Pick<ParsedExcelLine, 'itemId' | 'lotCode' | 'expiryDate' | 'autoLot'>> = [],
): Promise<{ lines: ParsedExcelLine[]; mergedInFile: number; skippedRows: string[] }> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: true });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error('File Excel không có trang tính dữ liệu nào.');
  }

  const sheet = workbook.Sheets[firstSheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  if (!rawRows.length) {
    throw new Error('File Excel đang trống, vui lòng điền ít nhất 1 dòng hàng.');
  }

  const today = vietnamTodayIso();
  const taken = new Set(usedLotCodes);
  const suggestions = new Map<string, string>();
  for (const line of draft) {
    taken.add(line.lotCode);
    if (line.autoLot) suggestions.set(JSON.stringify([line.itemId, line.expiryDate]), line.lotCode);
  }

  // [REALTIME-SYNC]: Tự động cộng dồn số lượng ngay khi đọc file Excel có các dòng trùng (itemId + lotCode)
  const mergedMap = new Map<string, ParsedExcelLine>();
  let mergedInFile = 0;
  const skippedRows: string[] = [];

  rawRows.forEach((row, idx) => {
    const rawCode = String(
      pickCell(row, ['Mã hàng', 'Mã NVL', 'Mã TP', 'Mã nguyên liệu', 'Mã thành phẩm', 'Code', 'SKU', 'Mã']),
    ).trim();
    const rawName = String(
      pickCell(row, ['Tên hàng', 'Tên NVL', 'Tên TP', 'Nguyên vật liệu', 'Thành phẩm', 'Tên hàng hóa', 'Name']),
    ).trim();

    if (!rawCode && !rawName) return;

    const normCode = normalizeVi(rawCode);
    const normName = normalizeVi(rawName);
    const candidates = normCode
      ? catalogItems.filter(item => item.code && normalizeVi(item.code) === normCode)
      : catalogItems.filter(item => normalizeVi(item.name) === normName);
    const matched = candidates.length === 1 ? candidates[0] : undefined;

    if (!matched) {
      skippedRows.push(`Dòng ${idx + 2} (${rawCode || rawName})`);
      return;
    }

    const qtyStr = cleanNumberString(pickCell(row, ['Số lượng', 'SL', 'Quantity', 'Qty']), 3);
    if (!qtyStr || Number(qtyStr) <= 0) {
      skippedRows.push(`Dòng ${idx + 2} (${matched.name}: SL không hợp lệ)`);
      return;
    }

    const rawPrice = pickCell(row, ['Đơn giá', 'Giá nhập', 'Đơn giá nhập', 'UnitPrice', 'Price', 'Giá']);
    const priceStr = cleanNumberString(String(rawPrice ?? '').trim() ? rawPrice : matched.defaultPrice, 2);
    if (!priceStr) {
      skippedRows.push(`Dòng ${idx + 2} (${matched.name}: đơn giá không hợp lệ)`);
      return;
    }

    const rawLot = String(pickCell(row, ['Mã lô', 'Số lô', 'Lô', 'Lot', 'LotCode'])).trim();
    if (rawLot.length > 80) {
      skippedRows.push(`Dòng ${idx + 2} (${matched.name}: mã lô dài hơn 80 ký tự)`);
      return;
    }

    const receivedManufactured = kind === 'product' ? pickCell(row, ['Ngày sản xuất', 'NSX', 'ManufacturedAt']) : '';
    const receivedExpiry = pickCell(row, ['Hạn sử dụng', 'HSD', 'Ngày hết hạn', 'ExpiryDate']);
    const manufacturedIso = acceptedDate(receivedManufactured);
    const expiryIso = acceptedDate(receivedExpiry);
    const manufacturedAt = manufacturedIso;
    const expiryDate = expiryIso;
    if ((receivedManufactured && !manufacturedIso) || (receivedExpiry && !expiryIso)
      || (kind === 'product' && (!manufacturedAt || !expiryDate || manufacturedAt > today || expiryDate < today || expiryDate < manufacturedAt))) {
      skippedRows.push(`Dòng ${idx + 2} (${matched.name}: NSX/HSD không hợp lệ)`);
      return;
    }

    const group = JSON.stringify([matched.id, expiryDate]);
    const lotCode = rawLot || suggestions.get(group) || suggestLotCode(taken, matched.code || matched.id);
    if (!rawLot) suggestions.set(group, lotCode);
    taken.add(lotCode);
    const key = JSON.stringify([matched.id, lotCode ? 'lot' : 'expiry', lotCode.toUpperCase() || expiryDate]);
    const existing = mergedMap.get(key);
    if (existing) {
      if (!samePrice(existing.unitPrice, priceStr) || existing.expiryDate !== expiryDate || existing.manufacturedAt !== manufacturedAt) {
        throw new Error(`Dòng ${idx + 2} có cùng mã hàng và mã lô với một dòng trước nhưng ngày hoặc đơn giá khác nhau.`);
      }
      existing.quantity = addQuantities(existing.quantity, qtyStr);
      mergedInFile += 1;
    } else {
      mergedMap.set(key, {
        itemId: matched.id,
        itemCode: matched.code || '',
        itemName: matched.name,
        unitSymbol: matched.unitSymbol || '',
        lotCode,
        autoLot: !rawLot,
        quantity: qtyStr,
        unitPrice: priceStr,
        manufacturedAt,
        expiryDate,
      });
    }
  });

  const lines = [...mergedMap.values()];
  if (!lines.length) {
    throw new Error(
      skippedRows.length
        ? `Không khớp được mặt hàng nào trong danh mục: ${skippedRows.slice(0, 3).join(', ')}`
        : 'Không tìm thấy dòng dữ liệu hợp lệ trong file Excel.',
    );
  }

  return { lines, mergedInFile, skippedRows };
}
