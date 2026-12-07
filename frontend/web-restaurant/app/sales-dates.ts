/**
 * FILE: sales-dates.ts
 * VAI TRÒ: Cung cấp các hàm tiện ích xử lý ngày giờ theo múi giờ Việt Nam (Asia/Ho_Chi_Minh) và xuất dữ liệu ra file CSV.
 * LUỒNG NGHIỆP VỤ: Dùng chung cho bộ lọc ngày đơn hàng, báo cáo doanh thu (`report-period.ts`, `sales-orders.tsx`, `bill-receipt.tsx`).
 */

// Lấy ngày hiện tại theo múi giờ Việt Nam dưới định dạng YYYY-MM-DD
export const todayVN = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
// Cộng hoặc trừ số ngày từ một chuỗi ngày YYYY-MM-DD
export const shiftDay = (date: string, days: number) => new Date(Date.parse(date + 'T00:00:00Z') + days * 86400000).toISOString().slice(0,10);
// Tính khoảng thời gian (start, end) theo các mốc nhanh: hôm nay, hôm qua, 7 ngày gần nhất, đầu tháng đến nay
export function datePreset(preset: string) { const today = todayVN(); return { start: preset === 'yesterday' ? shiftDay(today,-1) : preset === 'week' ? shiftDay(today,-6) : preset === 'month' ? today.slice(0,7) + '-01' : today, end: preset === 'yesterday' ? shiftDay(today,-1) : today }; }
// Định dạng đầy đủ ngày và giờ theo chuẩn Việt Nam (dd/mm/yyyy hh:mm)
export const dateVN = (date: string) =>
  new Date(date).toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
// Chuyển chuỗi YYYY-MM-DD sang DD/MM/YYYY để hiển thị thống nhất
export const formatDayVN = (date: string) => {
  const parts = date.split('-');
  return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : date;
};
// Chuyển chuỗi ISO thời gian sang ngày YYYY-MM-DD theo múi giờ Việt Nam
export const dayVN = (date: string) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(date));
/**
 * Xuất bảng dữ liệu bán hàng ra file `.csv` có BOM UTF-8 (tránh lỗi font tiếng Việt trên Excel) và chống CSV injection.
 */
export function exportSalesCsv(name: string, headers: string[], rows: (string | number)[][]) {
 // Bước 1: Bọc từng ô trong dấu ngoặc kép và thêm dấu nháy đơn nếu bắt đầu bằng ký tự công thức Excel
 const cell = (v: string | number) => { let text = String(v); if (typeof v === 'string' && /^[=+@-]/.test(text)) text = "'" + text; return '"' + text.replaceAll('"','""') + '"'; };
 // Bước 2: Tạo Blob UTF-8 có BOM và kích hoạt tải xuống file trên trình duyệt
 const blob = new Blob(['\uFEFF' + [headers,...rows].map(row => row.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
 const url = URL.createObjectURL(blob), link = document.createElement('a'); link.href=url;link.download=name+'.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}

