/**
 * FILE: admin-excel.ts
 * VAI TRÒ: Tập hợp các hàm tiện ích định dạng tiền tệ VNĐ và xử lý xuất/nhập file Excel (.xlsx) cho Bảng lương và Khách hàng thành viên.
 * LUỒNG NGHIỆP VỤ: Xuất bảng lương (trong `payroll-manager.tsx`), tải mẫu/nhập/xuất khách hàng thành viên (trong `customers-manager.tsx`, `customer-editor.tsx`).
 */
import * as XLSX from 'xlsx';
import type {
  CustomerAdminDto,
  CustomerImportRow,
  PayrollSheetDto,
} from './admin-api';

/** Định dạng số tiền VND gọn gàng */
export function formatVnd(amount: number): string {
  // Làm tròn số nguyên (mặc định 0 nếu falsy), chèn dấu phân cách hàng nghìn theo chuẩn Việt Nam và gắn ký hiệu ₫
  return `${Math.round(amount || 0).toLocaleString('vi-VN')} ₫`;
}

/** Xuất bảng lương tháng ra file Excel (.xlsx) chuẩn kế toán */
export function exportPayrollToExcel(sheet: PayrollSheetDto): void {
  // Bước 1: Định dạng chuỗi kỳ lương (MM/YYYY) và nhãn trạng thái từ object `sheet` truyền vào
  const periodLabel = `${String(sheet.month).padStart(2, '0')}/${sheet.year}`;
  const statusLabel = sheet.status === 'FINALIZED' ? 'Đã chốt' : 'Bản nháp';

  // Dựng 4 dòng đầu của file Excel: tiêu đề lớn, thông tin kỳ lương/người lập, dòng trống và hàng tên cột
  const headerRows: (string | number)[][] = [
    ['NHÀ HÀNG MRP — BẢNG THANH TOÁN TIỀN LƯƠNG NHÂN VIÊN'],
    [
      `Mã bảng lương: ${sheet.code}`,
      '',
      `Kỳ lương: Tháng ${periodLabel}`,
      '',
      `Trạng thái: ${statusLabel}`,
      '',
      `Người lập: ${sheet.createdBy.name}`,
    ],
    [],
    [
      'STT',
      'Mã NV',
      'Họ và tên',
      'Số điện thoại',
      'Ngày công',
      'Lương cơ bản (VNĐ)',
      'Phụ cấp (VNĐ)',
      'Thưởng doanh số 2% (VNĐ)',
      'Khấu trừ (VNĐ)',
      'Thực lĩnh (VNĐ)',
      'Ghi chú',
    ],
  ];

  // Chuyển từng dòng nhân viên trong `sheet.lines` thành 1 hàng dữ liệu tương ứng 11 cột
  const dataRows: (string | number)[][] = sheet.lines.map((line, index) => [
    index + 1,
    line.employee.code,
    line.employee.name,
    line.employee.phone || '',
    line.workDays,
    line.baseSalary,
    line.allowance,
    line.salesBonus,
    line.deduction,
    line.netSalary,
    line.note || '',
  ]);

  // Bước 2: Tính dòng tổng cộng quỹ lương cho từng cột số tiền
  const totalBase = sheet.lines.reduce((s, l) => s + l.baseSalary, 0);
  const totalAllowance = sheet.lines.reduce((s, l) => s + l.allowance, 0);
  const totalBonus = sheet.lines.reduce((s, l) => s + l.salesBonus, 0);
  const totalDeduction = sheet.lines.reduce((s, l) => s + l.deduction, 0);
  const totalNet = sheet.lines.reduce((s, l) => s + l.netSalary, 0);

  const footerRows: (string | number)[][] = [
    [
      '',
      '',
      'TỔNG CỘNG QUỸ LƯƠNG',
      '',
      '',
      totalBase,
      totalAllowance,
      totalBonus,
      totalDeduction,
      totalNet,
      sheet.note || '',
    ],
  ];

  // Bước 3: Dùng thư viện `xlsx` (`aoa_to_sheet`) chuyển mảng 2 chiều thành trang tính và đặt độ rộng 11 cột
  const worksheet = XLSX.utils.aoa_to_sheet([
    ...headerRows,
    ...dataRows,
    ...footerRows,
  ]);

  worksheet['!cols'] = [
    { wch: 6 },
    { wch: 12 },
    { wch: 24 },
    { wch: 15 },
    { wch: 11 },
    { wch: 18 },
    { wch: 15 },
    { wch: 22 },
    { wch: 15 },
    { wch: 18 },
    { wch: 24 },
  ];

  // Tạo workbook mới, gắn sheet theo mã kỳ lương `sheet.code` rồi tải file .xlsx về máy
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheet.code);
  XLSX.writeFile(workbook, `Bang_Luong_${sheet.code}.xlsx`);
}

/** Tải file Excel mẫu (.xlsx) để nhập danh sách khách hàng thành viên */
export function downloadCustomerExcelTemplate(): void {
  // Bước 1: Tạo 3 dòng khách hàng mẫu minh họa đúng tên cột tiếng Việt mà `parseCustomerExcelFile()` đọc được
  const sampleRows = [
    {
      'Số điện thoại': '0901234567',
      'Họ và tên': 'Nguyễn Văn Minh',
      'Tỉnh/Thành phố': 'TP.HCM',
      'Địa chỉ': '120 Nguyễn Huệ, Quận 1',
      'Trạng thái': 'ACTIVE',
    },
    {
      'Số điện thoại': '0912345678',
      'Họ và tên': 'Trần Thị Thu Hà',
      'Tỉnh/Thành phố': 'Hà Nội',
      'Địa chỉ': '45 Tràng Tiền, Hoàn Kiếm',
      'Trạng thái': 'ACTIVE',
    },
    {
      'Số điện thoại': '0987654321',
      'Họ và tên': 'Lê Hoàng Nam',
      'Tỉnh/Thành phố': 'Đà Nẵng',
      'Địa chỉ': '88 Bạch Đằng, Hải Châu',
      'Trạng thái': 'ACTIVE',
    },
  ];

  // Bước 2: Dùng `XLSX.utils.json_to_sheet` dựng sheet từ mảng object, đặt độ rộng cột và tải file mẫu
  const worksheet = XLSX.utils.json_to_sheet(sampleRows);
  worksheet['!cols'] = [
    { wch: 16 },
    { wch: 24 },
    { wch: 18 },
    { wch: 32 },
    { wch: 14 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Mau_Khach_Hang');
  XLSX.writeFile(workbook, 'Mau_Nhap_Khach_Hang_Thanh_Vien.xlsx');
}

/** Xuất danh sách khách hàng (đang hiển thị / đã lọc) ra file Excel (.xlsx) */
export function exportCustomersToExcel(
  customers: CustomerAdminDto[],
  filterNote = 'Toàn bộ khách hàng',
): void {
  // Bước 1: Dựng dòng tiêu đề, ghi chú điều kiện lọc (`filterNote`) và tiêu đề 9 cột
  const headerRows: (string | number)[][] = [
    ['DANH SÁCH KHÁCH HÀNG THÀNH VIÊN — NHÀ HÀNG MRP'],
    [`Điều kiện lọc: ${filterNote}`, '', `Tổng số: ${customers.length} khách`],
    [],
    [
      'STT',
      'Số điện thoại',
      'Họ và tên',
      'Tỉnh/Thành phố',
      'Địa chỉ',
      'Số đơn đặt',
      'Số hóa đơn',
      'Tổng chi tiêu (VNĐ)',
      'Trạng thái',
    ],
  ];

  // Bước 2: Ánh xạ mảng `customers` đang hiển thị sang từng hàng dữ liệu (kèm số đơn, số hóa đơn và tổng chi tiêu)
  const bodyRows: (string | number)[][] = customers.map((c, idx) => [
    idx + 1,
    c.phone,
    c.name,
    c.city,
    c.address || '',
    c._count.orders,
    c._count.sales,
    c.totalSpent,
    c.status === 'ACTIVE' ? 'Hoạt động' : 'Đã khóa',
  ]);

  // Bước 3: Chuyển mảng 2 chiều thành worksheet, đặt độ rộng cột và kích hoạt tải file .xlsx
  // Bước 3: Tạo sheet bằng `XLSX.utils.aoa_to_sheet`, cấu hình độ rộng cột và tải file `Danh_Sach_Khach_Thanh_Vien.xlsx`
  const worksheet = XLSX.utils.aoa_to_sheet([...headerRows, ...bodyRows]);
  worksheet['!cols'] = [
    { wch: 6 },
    { wch: 16 },
    { wch: 24 },
    { wch: 18 },
    { wch: 32 },
    { wch: 12 },
    { wch: 12 },
    { wch: 20 },
    { wch: 14 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Khach_Thanh_Vien');
  XLSX.writeFile(workbook, 'Danh_Sach_Khach_Thanh_Vien.xlsx');
}

/** Đọc file Excel (.xlsx) từ máy người dùng và chuẩn hóa thành mảng CustomerImportRow */
export async function parseCustomerExcelFile(
  file: File,
): Promise<CustomerImportRow[]> {
  // Bước 1: Đọc dữ liệu nhị phân file .xlsx và kiểm tra sheet đầu tiên
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error('File Excel không có trang tính (sheet) nào');
  }

  // Bước 2: Tự phát hiện nếu file là bản xuất từ hệ thống (có 3 dòng tiêu đề đầu) để bỏ qua đúng dòng
  const sheet = workbook.Sheets[firstSheetName];
  const headerRows = XLSX.utils.sheet_to_json<string[]>(sheet, {
    header: 1,
    raw: false,
    defval: '',
  });
  const firstRow = XLSX.utils.decode_range(sheet['!ref'] || 'A1').s.r;
  const exported = String(headerRows[0]?.[0] ?? '').startsWith('DANH SÁCH KHÁCH HÀNG THÀNH VIÊN');
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: '',
    range: firstRow + (exported ? 3 : 0),
    raw: true,
  });

  if (rawRows.length === 0) {
    throw new Error('File Excel không có dữ liệu khách hàng');
  }

  // Hàm phụ tìm giá trị cột theo nhiều tên tiêu đề đồng nghĩa (có dấu/không dấu/tiếng Anh), tự bù số 0 đầu cho SĐT dạng số
  function pickField(row: Record<string, unknown>, aliases: string[]): string {
    for (const [key, val] of Object.entries(row)) {
      const normalizedKey = key.trim().toLocaleLowerCase('vi');
      if (aliases.includes(normalizedKey)) {
        // Excel thường làm mất số 0 đầu của SĐT 10 số khi lưu kiểu số -> tự động ghép lại tiền tố '0'
        if (aliases.includes('phone') && typeof val === 'number' && /^[1-9]\d{8}$/.test(String(val))) {
          return `0${val}`;
        }
        return String(val ?? '').trim();
      }
    }
    return '';
  }

  // Bước 3: Duyệt từng dòng trong `rawRows`, trích xuất 5 trường chuẩn và bỏ qua dòng trống/dòng tiêu đề lặp
  const results: CustomerImportRow[] = [];

  for (const row of rawRows) {
    const phone = pickField(row, [
      'số điện thoại',
      'so dien thoai',
      'điện thoại',
      'sdt',
      'sđt',
      'phone',
    ]);
    const name = pickField(row, [
      'họ và tên',
      'ho va ten',
      'họ tên',
      'tên khách hàng',
      'name',
    ]);
    const city = pickField(row, [
      'tỉnh/thành phố',
      'tỉnh / thành phố',
      'tỉnh thành',
      'thành phố',
      'tỉnh',
      'city',
    ]);
    const address = pickField(row, ['địa chỉ', 'dia chi', 'address']);
    const status = pickField(row, ['trạng thái', 'trang thai', 'status']);

    // Bỏ qua dòng trống hoàn toàn hoặc dòng tiêu đề phụ khi người dùng nhập lại file vừa xuất
    if (!phone && !name) {
      continue;
    }
    if (phone.toLocaleLowerCase('vi') === 'số điện thoại') {
      continue;
    }

    results.push({
      phone,
      name,
      city,
      address,
      status: status || undefined,
    });
  }

  if (results.length === 0) {
    throw new Error(
      'Không đọc được cột "Số điện thoại" và "Họ và tên". Vui lòng tải file mẫu Excel để xem đúng tên cột.',
    );
  }

  return results;
}
