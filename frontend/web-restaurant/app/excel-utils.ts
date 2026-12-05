/**
 * FILE: excel-utils.ts
 * VAI TRÒ: Cung cấp hàm đọc và xuất file Excel (.xlsx) dùng thư viện SheetJS cho ứng dụng Nhà hàng.
 * LUỒNG NGHIỆP VỤ: Dùng khi xuất báo cáo doanh thu (`sales-report.tsx`), xuất hóa đơn/đơn hàng (`sales-orders.tsx`) hoặc nhập danh sách Excel.
 */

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
  // Bước 1: Ghép hàng tiêu đề (headers) với các dòng dữ liệu (rows) thành mảng 2 chiều (aoa) rồi dùng XLSX.utils.aoa_to_sheet tạo sheet Excel
  const aoa: ExcelCell[][] = [headers, ...rows];
  const worksheet = XLSX.utils.aoa_to_sheet(aoa);

  // Bước 2: Duyệt từng cột để tìm độ dài chuỗi lớn nhất và tự căn độ rộng cột (từ 12 đến 44 ký tự) giúp mở Excel không bị "###"
  worksheet['!cols'] = headers.map((header, colIdx) => {
    const maxCellLen = rows.reduce((max, row) => {
      // Nếu ô rỗng/null thì coi là chuỗi rỗng để tính độ dài an toàn
      const text = row[colIdx] == null ? '' : String(row[colIdx]);
      return Math.max(max, text.length);
    }, header.length);
    return { wch: Math.min(44, Math.max(12, maxCellLen + 3)) };
  });

  // Bước 3: Tạo workbook mới, gắn sheet (tên sheet Excel tối đa 31 ký tự), bổ sung đuôi .xlsx nếu thiếu rồi tải file xuống máy
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName.slice(0, 31));
  const cleanName = fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`;
  XLSX.writeFile(workbook, cleanName);
}

/**
 * Đọc file Excel (.xlsx / .xls / .csv) từ thẻ <input type="file"> thành mảng các đối tượng theo dòng tiêu đề đầu tiên.
 */
export async function readObjectsFromXlsx(file: File): Promise<Record<string, string>[]> {
  // Bước 1: Đọc dữ liệu nhị phân (ArrayBuffer) của file upload và parse workbook bằng thư viện SheetJS (xlsx)
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  // Nếu file Excel rỗng (không có sheet nào) thì trả về mảng rỗng
  if (!firstSheetName) {
    return [];
  }
  // Bước 2: Lấy sheet đầu tiên và chuyển từng dòng thành object key-value theo hàng tiêu đề đầu tiên (ô trống mặc định là '')
  const sheet = workbook.Sheets[firstSheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  // Bước 3: Chuẩn hóa toàn bộ tên cột và giá trị ô về chuỗi đã cắt khoảng trắng thừa hai đầu
  return rawRows.map((row) => {
    const normalized: Record<string, string> = {};
    for (const [key, value] of Object.entries(row)) {
      normalized[key.trim()] = value == null ? '' : String(value).trim();
    }
    return normalized;
  });
}
