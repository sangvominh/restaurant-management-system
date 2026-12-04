export interface ExcelCatalogItem {
  id: string;
  code?: string;
  name: string;
  unitSymbol?: string;
  defaultPrice?: string;
}

// Chuẩn hóa chuỗi tiếng Việt bỏ dấu để tìm kiếm & đối khớp tên cột / mã hàng linh hoạt
export function normalizeVi(value: string): string {
  return (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

// Lấy ngày hiện tại theo múi giờ Việt Nam (YYYY-MM-DD)
export function vietnamTodayIso(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

// Cộng thêm số ngày vào mốc YYYY-MM-DD để gợi ý hạn sử dụng hợp lệ
export function plusDaysIso(baseIso: string, days: number): string {
  const date = new Date(`${baseIso}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

// Gợi ý mã lô chuẩn LO-YYYYMMDD (tự động đánh hậu tố nếu lô ngày hôm đó đã ghi ở phiếu khác)
export function suggestLotCode(used: Iterable<string>, itemCode: string): string {
  const prefix = `LO-${itemCode}-${vietnamTodayIso().replaceAll('-', '')}-`;
  const taken = new Set(Array.from(used, code => code.toUpperCase()));
  let sequence = 1;
  while (taken.has((prefix + String(sequence).padStart(2, '0')).toUpperCase())) sequence++;
  return prefix + String(sequence).padStart(2, '0');
}

function scaledNumber(value: string, scale: number): bigint {
  if (!/^\d+(?:\.\d+)?$/.test(value)) throw new Error('Kiểm tra lại số lượng hoặc đơn giá của dòng hàng.');
  const [whole, fractional = ''] = value.split('.');
  if (fractional.length > scale) throw new Error('Số lượng hoặc đơn giá có quá nhiều chữ số thập phân.');
  return BigInt(`${whole}${fractional.padEnd(scale, '0')}`);
}

function formatScaledQuantity(value: bigint): string {
  const sum = value.toString().padStart(4, '0');
  if (sum.length > 18) throw new Error('Số lượng cộng dồn vượt giới hạn cho phép.');
  const fractional = sum.slice(-3).replace(/0+$/, '');
  return fractional ? `${sum.slice(0, -3)}.${fractional}` : sum.slice(0, -3);
}

export function addQuantities(first: string, second: string): string {
  return formatScaledQuantity(scaledNumber(first, 3) + scaledNumber(second, 3));
}

export function samePrice(first: string, second: string): boolean {
  return scaledNumber(first, 2) === scaledNumber(second, 2);
}

export function stepQuantityValue(current: string, delta: number): string {
  try {
    const value = scaledNumber(current || '0', 3) + BigInt(delta * 1000);
    return formatScaledQuantity(value > BigInt(0) ? value : BigInt(1));
  } catch {
    return current;
  }
}
