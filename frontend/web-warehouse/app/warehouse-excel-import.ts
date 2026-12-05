/**
 * FILE: warehouse-excel-import.ts
 * VAI TRÒ: Đọc và kiểm tra tính hợp lệ của file Excel (.xlsx) phiếu nhập kho: đối khớp danh mục trên RAM, chuẩn hóa ngày/số, tự sinh mã lô và cộng dồn dòng trùng.
 * LUỒNG NGHIỆP VỤ: Được gọi từ `receipt-editor.tsx` khi người dùng tải lên file Excel nhập hàng; sử dụng tiện ích từ `warehouse-values.ts`.
 */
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

/** Chuyển giá trị ô ngày trong Excel (Date, serial number, YYYY-MM-DD hoặc DD/MM/YYYY) sang chuỗi ISO `YYYY-MM-DD`. */
function toIsoDate(raw: unknown): string {
  if (!raw) return '';
  // Nhánh 1: Ô Excel đã được SheetJS parse thành đối tượng Date
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return raw.toISOString().slice(0, 10);
  }
  // Nhánh 2: Ô Excel lưu dạng số serial ngày (ví dụ 45321) -> dùng XLSX.SSF.parse_date_code tách năm/tháng/ngày
  if (typeof raw === 'number') {
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${String(parsed.y).padStart(4, '0')}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
    }
  }
  const str = String(raw).trim();
  // Nhánh 3: Chuỗi sẵn dạng ISO YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    return str.slice(0, 10);
  }
  // Nhánh 4: Chuỗi dạng ngày Việt Nam DD/MM/YYYY hoặc DD-MM-YYYY -> đảo lại thành YYYY-MM-DD
  const dmy = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  return '';
}

/** Kiểm tra chuỗi ngày ISO vừa parse có phải ngày lịch hợp lệ thực sự hay không (loại bỏ ngày như 31/02). */
function acceptedDate(raw: unknown): string {
  // Gọi toIsoDate (cùng file), sau đó dựng lại Date UTC và so ngược với chuỗi ban đầu để chặn ngày không tồn tại
  const iso = toIsoDate(raw);
  if (!iso) return '';
  const date = new Date(`${iso}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === iso ? iso : '';
}

/** Tìm giá trị ô theo danh sách tên cột tiếng Việt/tiếng Anh đồng nghĩa (so khớp bỏ dấu không phân biệt hoa thường). */
function pickCell(row: Record<string, unknown>, aliases: string[]): unknown {
  // Gọi normalizeVi (từ warehouse-values.ts) để bỏ dấu tiếng Việt cho cả danh sách tên cột gợi ý lẫn tên cột thực tế trong file Excel
  const normalizedTargets = aliases.map(normalizeVi);
  for (const [key, val] of Object.entries(row)) {
    const normKey = normalizeVi(key);
    if (normalizedTargets.includes(normKey)) {
      return val;
    }
  }
  return '';
}

/** Chuẩn hóa chuỗi số từ Excel (hỗ trợ cả dấu phẩy/chấm kiểu VN và US) về chuỗi số thập phân hợp lệ theo bậc scale. */
function cleanNumberString(raw: unknown, scale: number): string {
  let value = String(raw ?? '').trim();
  if (!value) return '';
  if (typeof raw === 'number') {
    // Nếu là số nguyên/thập phân gốc từ Excel: định dạng không dấu phẩy ngăn cách hàng nghìn và kiểm tra không bị làm tròn lệch
    value = raw.toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: scale });
    if (Math.abs(raw - Number(value)) > 1e-9) return '';
  } else if (/^\d{1,3}(?:\.\d{3})+,\d+$/.test(value)) {
    // Kiểu Việt Nam (VD: 1.250.000,50) -> bỏ dấu chấm hàng nghìn, đổi phẩy thành chấm thập phân
    value = value.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(?:,\d{3})+\.\d+$/.test(value)) {
    // Kiểu Mỹ (VD: 1,250,000.50) -> bỏ dấu phẩy hàng nghìn
    value = value.replace(/,/g, '');
  } else if (new RegExp(`^\\d+,\\d{1,${scale}}$`).test(value)) {
    // Số thập phân dùng dấu phẩy đơn giản (VD: 2,5) -> đổi thành 2.5
    value = value.replace(',', '.');
  } else if (/^\d{1,3}(?:,\d{3})+$/.test(value) || /^\d{1,3}(?:\.\d{3}){2,}$/.test(value)) {
    // Số nguyên có dấu ngăn cách hàng nghìn (VD: 100,000 hoặc 1.000.000) -> bỏ hết dấu ngăn cách
    value = value.replace(/[,.]/g, '');
  }
  // Kiểm tra cuối cùng đảm bảo đúng giới hạn độ dài DECIMAL(18, scale) của DB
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
  // Bước 1: Đọc workbook từ ArrayBuffer và chuyển sheet đầu tiên thành mảng dòng JSON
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

  // Gọi vietnamTodayIso (từ warehouse-values.ts) lấy mốc hôm nay; taken giữ toàn bộ mã lô đã dùng (phiếu khác + dòng nháp đang mở); suggestions nhớ mã lô tự sinh theo cặp (itemId, expiryDate)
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

    // Bước 2: Đối khớp mã/tên mặt hàng với danh mục hiện có trên RAM (bỏ qua nếu không khớp duy nhất)
    // [REUSE-LIST-SEARCH]: Tra cứu khớp danh mục ngay trên mảng catalogItems trong RAM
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

    // Bước 3: Tự cấp mã lô nếu để trống (gọi suggestLotCode từ warehouse-values.ts) và cộng dồn số lượng các dòng trùng mặt hàng + lô/HSD trong file
    const group = JSON.stringify([matched.id, expiryDate]);
    const lotCode = rawLot || suggestions.get(group) || suggestLotCode(taken, matched.code || matched.id);
    if (!rawLot) suggestions.set(group, lotCode);
    taken.add(lotCode);
    const key = JSON.stringify([matched.id, lotCode ? 'lot' : 'expiry', lotCode.toUpperCase() || expiryDate]);
    const existing = mergedMap.get(key);
    if (existing) {
      // Nếu trong cùng file Excel có 2 dòng trùng khóa nhưng khác đơn giá (kiểm tra bằng samePrice từ warehouse-values.ts) hoặc khác ngày thì báo lỗi ngay
      if (!samePrice(existing.unitPrice, priceStr) || existing.expiryDate !== expiryDate || existing.manufacturedAt !== manufacturedAt) {
        throw new Error(`Dòng ${idx + 2} có cùng mã hàng và mã lô với một dòng trước nhưng ngày hoặc đơn giá khác nhau.`);
      }
      // Cộng dồn số lượng chính xác bằng addQuantities (từ warehouse-values.ts)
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
