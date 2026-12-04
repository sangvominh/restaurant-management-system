import * as XLSX from 'xlsx';

/**
 * Tiện ích Đọc & Ghi file Excel (.xlsx) dùng chung cho web-restaurant.
 * Dùng thư viện chuẩn SheetJS (xlsx) — gọn nhẹ, tương thích Microsoft Excel & Google Sheets.
 */

export type ExcelCell = string | number | boolean | null | undefined;

/**
 * Xuất mảng dữ liệu ra file Excel (.xlsx) với tiêu đề cột tiếng Việt.
 */
export function exportRowsToXlsx(
  fileName: string,
  sheetName: string,
  headers: string[],
  rows: ExcelCell[][],
): void {
  const aoa: ExcelCell[][] = [headers, ...rows];
  const worksheet = XLSX.utils.aoa_to_sheet(aoa);

  // Tự động căn độ rộng cột vừa nội dung để mở trong Excel không bị "###"
  worksheet['!cols'] = headers.map((header, colIdx) => {
    const maxCellLen = rows.reduce((max, row) => {
      const text = row[colIdx] == null ? '' : String(row[colIdx]);
      return Math.max(max, text.length);
    }, header.length);
    return { wch: Math.min(44, Math.max(12, maxCellLen + 3)) };
  });

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName.slice(0, 31));
  const cleanName = fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`;
  XLSX.writeFile(workbook, cleanName);
}

/**
 * Đọc file Excel (.xlsx / .xls / .csv) từ thẻ <input type="file"> thành mảng các đối tượng theo dòng tiêu đề đầu tiên.
 */
export async function readObjectsFromXlsx(file: File): Promise<Record<string, string>[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    return [];
  }
  const sheet = workbook.Sheets[firstSheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  return rawRows.map((row) => {
    const normalized: Record<string, string> = {};
    for (const [key, value] of Object.entries(row)) {
      normalized[key.trim()] = value == null ? '' : String(value).trim();
    }
    return normalized;
  });
}
