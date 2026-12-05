/**
 * FILE: promotions.service.ts
 * VAI TRÒ: Xử lý toàn bộ nghiệp vụ khuyến mãi & voucher (CRUD, tính giảm giá ORDER/PRODUCT/VOUCHER, nhập Excel hàng loạt và phát hành lô voucher).
 * LUỒNG NGHIỆP VỤ: Được gọi bởi PromotionsController, SalesService và CustomerService; thao tác trên bảng promotion trong PostgreSQL.
 */
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { Prisma } from '../generated/prisma/client.js';

// Các hằng số danh mục hợp lệ: UUID_REGEX (kiểm tra UUID), PROMO_CATEGORIES (3 loại KM), DISCOUNT_TYPES (% hoặc tiền mặt), PROMO_STATUSES
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PROMO_CATEGORIES = ['ORDER', 'PRODUCT', 'VOUCHER'] as const;
const DISCOUNT_TYPES = ['PERCENT', 'FIXED'] as const;
const PROMO_STATUSES = ['ACTIVE', 'INACTIVE'] as const;

// promotionInclude: cấu hình Prisma join sẵn sản phẩm áp dụng, tổng số hóa đơn đã dùng (_count) và 12 hóa đơn gần nhất
export const promotionInclude = {
  product: {
    select: {
      id: true,
      code: true,
      name: true,
      sellingPrice: true,
      unit: { select: { symbol: true } },
    },
  },
  _count: {
    select: { sales: true },
  },
  sales: {
    take: 12,
    orderBy: { createdAt: 'desc' as const },
    select: {
      id: true,
      code: true,
      status: true,
      createdAt: true,
      subtotalAmount: true,
      discountAmount: true,
      customer: {
        select: { id: true, name: true, phone: true, city: true },
      },
    },
  },
} as const;

export interface DiscountLineInput {
  productId: string;
  quantity: Prisma.Decimal | number | string;
  unitPrice: Prisma.Decimal | number | string;
}

export interface PromotionCalcTarget {
  code: string;
  name: string;
  category: string;
  discountType: string;
  discountValue: Prisma.Decimal | number | string;
  minOrderAmount: Prisma.Decimal | number | string;
  maxDiscountAmount: Prisma.Decimal | number | string | null;
  productId: string | null;
  usageLimit: number | null;
  usedCount: number;
  startAt: Date | string;
  endAt: Date | string;
  status: string;
}

function asObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new BadRequestException('Dữ liệu khuyến mãi không hợp lệ');
  }
  return value as Record<string, unknown>;
}

function asUuid(value: unknown, label = 'ID'): string {
  if (typeof value !== 'string' || !UUID_REGEX.test(value.trim())) {
    throw new BadRequestException(`${label} không hợp lệ`);
  }
  return value.trim();
}

function asCode(value: unknown): string {
  if (typeof value !== 'string') {
    throw new BadRequestException('Mã khuyến mãi không hợp lệ');
  }
  const normalized = value.trim().toUpperCase().replace(/\s+/g, '-');
  if (!/^[A-Z0-9_-]{2,40}$/.test(normalized)) {
    throw new BadRequestException(
      'Mã khuyến mãi/voucher cần 2–40 ký tự (chữ in hoa, số, gạch ngang hoặc gạch dưới)',
    );
  }
  return normalized;
}

function asNonNegativeDecimal(value: unknown, label: string): Prisma.Decimal {
  if (value === undefined || value === null || value === '') {
    return new Prisma.Decimal(0);
  }
  const raw = String(value).replace(/,/g, '').trim();
  if (!/^\d{1,15}(\.\d{1,2})?$/.test(raw)) {
    throw new BadRequestException(`${label} không hợp lệ (tối đa 2 chữ số thập phân)`);
  }
  return new Prisma.Decimal(raw);
}

function asNullablePositiveDecimal(value: unknown, label: string): Prisma.Decimal | null {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  const dec = asNonNegativeDecimal(value, label);
  if (dec.lte(0)) {
    return null;
  }
  return dec;
}

function asNullableLimit(value: unknown): number | null {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 1_000_000) {
    throw new BadRequestException('Giới hạn lượt sử dụng phải là số nguyên dương (1 – 1.000.000)');
  }
  return parsed;
}

function asDateValue(value: unknown, label: string, fallback?: Date): Date {
  if ((value === undefined || value === null || value === '') && fallback) {
    return fallback;
  }
  if (typeof value !== 'string' && !(value instanceof Date)) {
    throw new BadRequestException(`${label} không hợp lệ`);
  }
  const raw = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(raw.getTime())) {
    throw new BadRequestException(`${label} không đúng định dạng ngày`);
  }
  return raw;
}

/**
 * Hàm dùng chung tính số tiền giảm giá cho cả 3 loại khuyến mãi:
 * - ORDER: Giảm theo tổng tiền hóa đơn (phần trăm có trần maxDiscountAmount hoặc số tiền cố định).
 * - PRODUCT: Giảm trên các dòng món khớp productId.
 * - VOUCHER: Kiểm tra hiệu lực, thời hạn, usageLimit, minOrderAmount và tính mức giảm.
 */
export function computePromotionDiscount(
  promotion: PromotionCalcTarget,
  lines: DiscountLineInput[],
  subtotal: Prisma.Decimal,
  options?: { now?: Date; strict?: boolean; skipUsageLimit?: boolean },
): Prisma.Decimal {
  const now = options?.now ?? new Date();
  const strict = options?.strict ?? false;
  const zero = new Prisma.Decimal(0);

  // Bước 1: Kiểm tra trạng thái ACTIVE, khung thời gian hiệu lực, giới hạn lượt dùng (usageLimit) và đơn tối thiểu (minOrderAmount)
  if (subtotal.lte(0)) {
    return zero;
  }

  if (promotion.status !== 'ACTIVE') {
    if (strict) {
      throw new BadRequestException(`Mã khuyến mãi ${promotion.code} hiện đang ngừng áp dụng`);
    }
    return zero;
  }

  const startAt = new Date(promotion.startAt);
  const endAt = new Date(promotion.endAt);
  if (now < startAt || now > endAt) {
    if (strict) {
      throw new BadRequestException(
        `Mã khuyến mãi ${promotion.code} nằm ngoài thời gian hiệu lực áp dụng`,
      );
    }
    return zero;
  }

  if (
    !options?.skipUsageLimit &&
    promotion.usageLimit !== null &&
    promotion.usedCount >= promotion.usageLimit
  ) {
    if (strict) {
      throw new BadRequestException(`Mã ${promotion.code} đã hết lượt sử dụng`);
    }
    return zero;
  }

  const minOrder = new Prisma.Decimal(String(promotion.minOrderAmount || 0));
  if (subtotal.lt(minOrder)) {
    if (strict) {
      throw new BadRequestException(
        `Đơn hàng chưa đạt mức tối thiểu ${minOrder.toFixed(0)} ₫ để áp dụng mã ${promotion.code}`,
      );
    }
    return zero;
  }

  const discountVal = new Prisma.Decimal(String(promotion.discountValue || 0));
  const maxCap =
    promotion.maxDiscountAmount !== null && promotion.maxDiscountAmount !== undefined
      ? new Prisma.Decimal(String(promotion.maxDiscountAmount))
      : null;

  // Bước 2: Tính số tiền giảm thô (rawDiscount) theo 2 nhánh: PRODUCT (chỉ tính trên món khớp) vs ORDER/VOUCHER (tính trên toàn đơn)
  let rawDiscount = zero;

  // Nhánh 1: Khuyến mãi theo sản phẩm (PRODUCT) — lọc đúng các dòng món khớp productId và áp dụng % hoặc trừ thẳng theo số lượng
  if (promotion.category === 'PRODUCT') {
    if (!promotion.productId) {
      return zero;
    }
    const matchingLines = lines.filter(
      (line) =>
        line.productId === promotion.productId &&
        new Prisma.Decimal(String(line.quantity || 0)).gt(0),
    );
    if (matchingLines.length === 0) {
      if (strict) {
        throw new BadRequestException(
          `Đơn hàng chưa có sản phẩm thuộc chương trình khuyến mãi ${promotion.code}`,
        );
      }
      return zero;
    }

    const matchedSubtotal = Prisma.Decimal.sum(
      0,
      ...matchingLines.map((line) =>
        new Prisma.Decimal(String(line.quantity)).mul(new Prisma.Decimal(String(line.unitPrice))),
      ),
    );
    const matchedQty = Prisma.Decimal.sum(
      0,
      ...matchingLines.map((line) => new Prisma.Decimal(String(line.quantity))),
    );

    if (promotion.discountType === 'PERCENT') {
      rawDiscount = matchedSubtotal.mul(discountVal).div(100);
    } else {
      rawDiscount = matchedQty.mul(discountVal);
    }

    if (maxCap && maxCap.gt(0) && rawDiscount.gt(maxCap)) {
      rawDiscount = maxCap;
    }
    if (rawDiscount.gt(matchedSubtotal)) {
      rawDiscount = matchedSubtotal;
    }
  } else {
    // Áp dụng cho ORDER (theo mức hóa đơn) và VOUCHER (mã giảm giá)
    if (promotion.discountType === 'PERCENT') {
      rawDiscount = subtotal.mul(discountVal).div(100);
    } else {
      rawDiscount = discountVal;
    }

    if (maxCap && maxCap.gt(0) && rawDiscount.gt(maxCap)) {
      rawDiscount = maxCap;
    }
  }

  // Bước 3: Chặn mức giảm không vượt quá tạm tính (subtotal) và làm tròn 2 chữ số thập phân
  if (rawDiscount.gt(subtotal)) {
    rawDiscount = subtotal;
  }
  if (rawDiscount.lt(0)) {
    return zero;
  }
  return rawDiscount.toDecimalPlaces(2);
}

@Injectable()
export class PromotionsService {
  constructor(private readonly db: PrismaService) {}

  /** Tính mức giảm giá cho đơn hàng từ đối tượng Promotion */
  calculateDiscount(
    promotion: PromotionCalcTarget,
    lines: DiscountLineInput[],
    subtotal: Prisma.Decimal,
    options?: { now?: Date; strict?: boolean; skipUsageLimit?: boolean },
  ): Prisma.Decimal {
    return computePromotionDiscount(promotion, lines, subtotal, options);
  }

  /** Danh sách toàn bộ chương trình khuyến mãi & voucher kèm thống kê hóa đơn đã áp dụng */
  async list() {
    // [QUERY-DB]: Tải danh sách khuyến mãi kèm sản phẩm mục tiêu, số lượt dùng và các hóa đơn gần nhất cho Subform
    const promotions = await this.db.promotion.findMany({
      include: promotionInclude,
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
    });

    return promotions.map((promo) => ({
      ...promo,
      sales: promo.sales.map((sale) => {
        const sub = new Prisma.Decimal(String(sale.subtotalAmount || 0));
        const disc = new Prisma.Decimal(String(sale.discountAmount || 0));
        return {
          ...sale,
          total: Prisma.Decimal.max(0, sub.minus(disc)).toDecimalPlaces(2),
        };
      }),
    }));
  }

  /** Tải các chương trình còn hiệu lực để POS/Khách tra cứu; lọc ẩn voucher khách đã dùng */
  async listAvailable(customerId?: string, includeUsage = false, saleId?: string) {
    const currentSaleId = includeUsage && saleId ? asUuid(saleId, 'Hóa đơn') : undefined;
    const now = new Date();
    // [QUERY-DB]: Tải các chương trình còn hiệu lực để POS tra cứu trên danh sách đã tải.
    const promotions = await this.db.promotion.findMany({
      where: { status: 'ACTIVE', startAt: { lte: now }, endAt: { gte: now } },
      orderBy: { code: 'asc' },
    });

    // Bước 2: Nếu có truyền customerId (khách thành viên) -> truy vấn các mã VOUCHER mà khách này đã dùng trên đơn chưa hủy
    const usedVouchers = new Map<string, string>();
    if (customerId && UUID_REGEX.test(customerId.trim())) {
      // [QUERY-DB]: Tìm các đơn bán chưa hủy của khách đã áp dụng VOUCHER (loại trừ hóa đơn hiện tại đang mở sửa)
      const usedSales = await this.db.sale.findMany({
        where: {
          customerId: customerId.trim(),
          promotion: { is: { category: 'VOUCHER' } },
          status: { not: 'CANCELLED' },
          ...(currentSaleId ? {
            NOT: { id: currentSaleId, status: { in: ['DRAFT', 'CONFIRMED'] } },
          } : {}),
        },
        select: { promotion: { select: { id: true, code: true } } },
      });
      for (const { promotion } of usedSales) {
        if (promotion) usedVouchers.set(promotion.id, promotion.code);
      }
    }

    // Bước 3: Lọc trên RAM giữ lại các khuyến mãi chưa hết lượt (usedCount < usageLimit) và chưa bị khách dùng
    const available = promotions.filter(
      (promotion) =>
        (promotion.usageLimit === null || promotion.usedCount < promotion.usageLimit) &&
        !usedVouchers.has(promotion.id),
    );
    return includeUsage
      ? { promotions: available, usedVoucherCodes: [...usedVouchers.values()] }
      : available;
  }

  // Phân tích và kiểm tra hợp lệ toàn bộ trường đầu vào của chương trình khuyến mãi/voucher
  private parseInput(input: unknown, fallbackDates = false) {
    const body = asObject(input);
    const code = asCode(body.code);
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || name.length > 150) {
      throw new BadRequestException('Tên chương trình khuyến mãi cần từ 1 đến 150 ký tự');
    }

    const categoryRaw = String(body.category || 'ORDER').trim().toUpperCase();
    if (!PROMO_CATEGORIES.includes(categoryRaw as (typeof PROMO_CATEGORIES)[number])) {
      throw new BadRequestException('Phân loại khuyến mãi phải là ORDER, PRODUCT hoặc VOUCHER');
    }

    const discountTypeRaw = String(body.discountType || 'PERCENT').trim().toUpperCase();
    if (!DISCOUNT_TYPES.includes(discountTypeRaw as (typeof DISCOUNT_TYPES)[number])) {
      throw new BadRequestException('Kiểu giảm giá phải là PERCENT (%) hoặc FIXED (VNĐ)');
    }

    const discountValue = asNonNegativeDecimal(body.discountValue, 'Giá trị giảm');
    if (discountValue.lte(0)) {
      throw new BadRequestException('Giá trị giảm phải lớn hơn 0');
    }
    if (discountTypeRaw === 'PERCENT' && discountValue.gt(100)) {
      throw new BadRequestException('Phần trăm giảm giá không được vượt quá 100%');
    }

    const minOrderAmount = asNonNegativeDecimal(body.minOrderAmount, 'Đơn tối thiểu');
    const maxDiscountAmount = asNullablePositiveDecimal(body.maxDiscountAmount, 'Giảm tối đa');
    const usageLimit = asNullableLimit(body.usageLimit);

    const now = new Date();
    const nextYear = new Date(now.getTime() + 365 * 86_400_000);
    const startAt = asDateValue(body.startAt, 'Ngày bắt đầu', fallbackDates ? now : undefined);
    const endAt = asDateValue(body.endAt, 'Ngày kết thúc', fallbackDates ? nextYear : undefined);
    if (startAt > endAt) {
      throw new BadRequestException('Thời gian bắt đầu phải trước hoặc bằng thời gian kết thúc');
    }

    const statusRaw = String(body.status || 'ACTIVE').trim().toUpperCase();
    if (!PROMO_STATUSES.includes(statusRaw as (typeof PROMO_STATUSES)[number])) {
      throw new BadRequestException('Trạng thái khuyến mãi không hợp lệ');
    }

    const description =
      typeof body.description === 'string' ? body.description.trim().slice(0, 500) : '';

    const productIdRaw =
      typeof body.productId === 'string' && body.productId.trim() ? body.productId.trim() : null;
    const productCodeRaw =
      typeof body.productCode === 'string' && body.productCode.trim()
        ? body.productCode.trim().toUpperCase()
        : null;

    return {
      code,
      name,
      category: categoryRaw,
      discountType: discountTypeRaw,
      discountValue,
      minOrderAmount,
      maxDiscountAmount,
      productIdRaw,
      productCodeRaw,
      usageLimit,
      startAt,
      endAt,
      status: statusRaw,
      description,
    };
  }

  /** Tạo mới chương trình khuyến mãi / voucher */
  async create(input: unknown) {
    // [REALTIME-SYNC]: Ghi xuống CSDL và đồng bộ lại dữ liệu mới nhất ngay lập tức
    const parsed = this.parseInput(input);

    // [QUERY-DB]: Giao dịch kiểm tra trùng mã, xác thực sản phẩm mục tiêu và tạo mới bản ghi Promotion
    return this.db.$transaction(async (tx) => {
      const duplicate = await tx.promotion.findUnique({ where: { code: parsed.code } });
      if (duplicate) {
        throw new ConflictException(`Mã khuyến mãi ${parsed.code} đã tồn tại`);
      }

      let productId: string | null = null;
      if (parsed.category === 'PRODUCT') {
        if (!parsed.productIdRaw) {
          throw new BadRequestException('Khuyến mãi theo sản phẩm cần chọn món áp dụng');
        }
        const product = await tx.product.findUnique({
          where: { id: asUuid(parsed.productIdRaw, 'Sản phẩm áp dụng') },
        });
        if (!product) {
          throw new NotFoundException('Không tìm thấy sản phẩm áp dụng');
        }
        productId = product.id;
      }

      return tx.promotion.create({
        data: {
          code: parsed.code,
          name: parsed.name,
          category: parsed.category,
          discountType: parsed.discountType,
          discountValue: parsed.discountValue,
          minOrderAmount: parsed.minOrderAmount,
          maxDiscountAmount: parsed.maxDiscountAmount,
          productId,
          usageLimit: parsed.usageLimit,
          startAt: parsed.startAt,
          endAt: parsed.endAt,
          status: parsed.status,
          description: parsed.description,
        },
        include: promotionInclude,
      });
    });
  }

  /** Cập nhật chương trình khuyến mãi / voucher */
  async update(id: string, input: unknown) {
    // [REALTIME-SYNC]: Ghi xuống CSDL và đồng bộ lại dữ liệu mới nhất ngay lập tức
    const promoId = asUuid(id, 'Khuyến mãi');
    const parsed = this.parseInput(input);

    // [QUERY-DB]: Giao dịch kiểm tra tồn tại, kiểm tra mã duy nhất và cập nhật Promotion
    return this.db.$transaction(async (tx) => {
      const existing = await tx.promotion.findUnique({ where: { id: promoId } });
      if (!existing) {
        throw new NotFoundException('Không tìm thấy chương trình khuyến mãi');
      }

      if (parsed.code !== existing.code) {
        const duplicate = await tx.promotion.findUnique({ where: { code: parsed.code } });
        if (duplicate) {
          throw new ConflictException(`Mã khuyến mãi ${parsed.code} đã được sử dụng`);
        }
      }

      let productId: string | null = null;
      if (parsed.category === 'PRODUCT') {
        if (!parsed.productIdRaw) {
          throw new BadRequestException('Khuyến mãi theo sản phẩm cần chọn món áp dụng');
        }
        const product = await tx.product.findUnique({
          where: { id: asUuid(parsed.productIdRaw, 'Sản phẩm áp dụng') },
        });
        if (!product) {
          throw new NotFoundException('Không tìm thấy sản phẩm áp dụng');
        }
        productId = product.id;
      }

      return tx.promotion.update({
        where: { id: promoId },
        data: {
          code: parsed.code,
          name: parsed.name,
          category: parsed.category,
          discountType: parsed.discountType,
          discountValue: parsed.discountValue,
          minOrderAmount: parsed.minOrderAmount,
          maxDiscountAmount: parsed.maxDiscountAmount,
          productId,
          usageLimit: parsed.usageLimit,
          startAt: parsed.startAt,
          endAt: parsed.endAt,
          status: parsed.status,
          description: parsed.description,
        },
        include: promotionInclude,
      });
    });
  }

  /** Xóa chương trình khuyến mãi chưa phát sinh hóa đơn */
  async remove(id: string) {
    // [REALTIME-SYNC]: Ghi xuống CSDL và đồng bộ lại dữ liệu mới nhất ngay lập tức
    const promoId = asUuid(id, 'Khuyến mãi');

    // [QUERY-DB]: Kiểm tra ràng buộc hóa đơn trước khi xóa bản ghi Promotion khỏi CSDL
    return this.db.$transaction(async (tx) => {
      const existing = await tx.promotion.findUnique({
        where: { id: promoId },
        include: { _count: { select: { sales: true } } },
      });
      if (!existing) {
        throw new NotFoundException('Không tìm thấy chương trình khuyến mãi');
      }
      if (existing._count.sales > 0) {
        throw new ConflictException(
          'Khuyến mãi này đã có lịch sử hóa đơn áp dụng; hãy chuyển trạng thái sang Ngừng áp dụng thay vì xóa',
        );
      }
      await tx.promotion.delete({ where: { id: promoId } });
      return { deleted: true, id: promoId };
    });
  }

  /** Nhập hàng loạt chương trình khuyến mãi / voucher từ file Excel (.xlsx) */
  async bulkImport(input: unknown) {
    // [REALTIME-SYNC]: Ghi xuống CSDL và đồng bộ lại dữ liệu mới nhất ngay lập tức
    const body = asObject(input);
    if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 500) {
      throw new BadRequestException('Danh sách nhập Excel cần từ 1 đến 500 dòng');
    }

    const parsedRows = body.items.map((row, idx) => {
      try {
        return this.parseInput(row, true);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Dữ liệu lỗi';
        throw new BadRequestException(`Dòng Excel thứ ${idx + 2}: ${msg}`);
      }
    });

    // [QUERY-DB]: Giao dịch nhập hàng loạt (upsert theo mã code) toàn bộ khuyến mãi/voucher từ Excel
    return this.db.$transaction(async (tx) => {
      const products = await tx.product.findMany({
        select: { id: true, code: true },
      });
      const productByCode = new Map(products.map((p) => [p.code.toUpperCase(), p.id]));
      const productById = new Set(products.map((p) => p.id));

      let createdCount = 0;
      let updatedCount = 0;

      for (let i = 0; i < parsedRows.length; i++) {
        const item = parsedRows[i];
        let productId: string | null = null;

        if (item.category === 'PRODUCT') {
          if (item.productIdRaw && productById.has(item.productIdRaw)) {
            productId = item.productIdRaw;
          } else if (item.productCodeRaw && productByCode.has(item.productCodeRaw)) {
            productId = productByCode.get(item.productCodeRaw)!;
          } else {
            throw new BadRequestException(
              `Dòng Excel thứ ${i + 2} (${item.code}): Không tìm thấy mã sản phẩm áp dụng`,
            );
          }
        }

        const existing = await tx.promotion.findUnique({ where: { code: item.code } });
        const payload = {
          name: item.name,
          category: item.category,
          discountType: item.discountType,
          discountValue: item.discountValue,
          minOrderAmount: item.minOrderAmount,
          maxDiscountAmount: item.maxDiscountAmount,
          productId,
          usageLimit: item.usageLimit,
          startAt: item.startAt,
          endAt: item.endAt,
          status: item.status,
          description: item.description,
        };

        if (existing) {
          await tx.promotion.update({
            where: { id: existing.id },
            data: payload,
          });
          updatedCount++;
        } else {
          await tx.promotion.create({
            data: { code: item.code, ...payload },
          });
          createdCount++;
        }
      }

      const items = await tx.promotion.findMany({
        include: promotionInclude,
        orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      });

      return {
        created: createdCount,
        updated: updatedCount,
        total: createdCount + updatedCount,
        items,
      };
    });
  }

  /** Phát hành tự động lô N mã Voucher độc lập (VD: 100 mã PREFIX-001..100, mỗi mã dùng 1 lần) */
  async batchGenerate(input: unknown) {
    const body = asObject(input);
    const rawPrefix = typeof body.prefix === 'string' ? body.prefix.trim().toUpperCase() : '';
    const prefix = rawPrefix.replace(/[^A-Z0-9_-]/g, '');
    if (!prefix || prefix.length > 20) {
      throw new BadRequestException('Tiền tố mã voucher cần từ 1 đến 20 ký tự (chữ in hoa, số, -, _)');
    }

    const count = Number(body.count);
    if (!Number.isInteger(count) || count < 1 || count > 200) {
      throw new BadRequestException('Số lượng voucher phát hành mỗi đợt phải từ 1 đến 200 mã');
    }

    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || name.length > 150) {
      throw new BadRequestException('Tên đợt phát hành voucher cần từ 1 đến 150 ký tự');
    }

    const discountTypeRaw = String(body.discountType || 'PERCENT').trim().toUpperCase();
    if (!DISCOUNT_TYPES.includes(discountTypeRaw as (typeof DISCOUNT_TYPES)[number])) {
      throw new BadRequestException('Kiểu giảm giá phải là PERCENT (%) hoặc FIXED (VNĐ)');
    }
    const discountValue = asNonNegativeDecimal(body.discountValue, 'Giá trị giảm');
    if (discountValue.lte(0)) {
      throw new BadRequestException('Giá trị giảm phải lớn hơn 0');
    }
    if (discountTypeRaw === 'PERCENT' && discountValue.gt(100)) {
      throw new BadRequestException('Phần trăm giảm giá không được vượt quá 100%');
    }

    const minOrderAmount = asNonNegativeDecimal(body.minOrderAmount ?? 0, 'Đơn tối thiểu');
    const maxDiscountAmount =
      body.maxDiscountAmount === undefined || body.maxDiscountAmount === null || body.maxDiscountAmount === ''
        ? null
        : asNonNegativeDecimal(body.maxDiscountAmount, 'Giảm tối đa');
    const usageLimit =
      body.usageLimit === undefined || body.usageLimit === null || body.usageLimit === ''
        ? 1
        : Math.max(1, Math.trunc(Number(body.usageLimit)));

    const now = new Date();
    const startAt = body.startAt ? new Date(String(body.startAt)) : now;
    const endAt = body.endAt ? new Date(String(body.endAt)) : new Date(now.getTime() + 30 * 86400_000);
    if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime()) || endAt <= startAt) {
      throw new BadRequestException('Thời gian kết thúc phải sau thời gian bắt đầu');
    }

    // Bước 1: Tạo danh sách N mã voucher đánh số liên tiếp (VD: TET-001, TET-002, ...)
    const padWidth = Math.max(3, String(count).length);
    const codes: string[] = [];
    for (let i = 1; i <= count; i++) {
      codes.push(`${prefix}-${String(i).padStart(padWidth, '0')}`);
    }

    // Bước 2: Mở transaction kiểm tra không có mã nào bị trùng rồi insert hàng loạt bằng createMany
    // [QUERY-DB]: Kiểm tra trùng mã và tạo hàng loạt bản ghi voucher trong 1 transaction
    return this.db.$transaction(async (tx) => {
      const existing = await tx.promotion.findMany({
        where: { code: { in: codes } },
        select: { code: true },
      });
      if (existing.length > 0) {
        throw new BadRequestException(
          `Một số mã đã tồn tại (ví dụ: ${existing[0].code}). Vui lòng chọn tiền tố khác.`,
        );
      }

      await tx.promotion.createMany({
        data: codes.map((code, idx) => ({
          code,
          name: `${name} (#${String(idx + 1).padStart(padWidth, '0')})`,
          category: 'VOUCHER',
          discountType: discountTypeRaw,
          discountValue,
          minOrderAmount,
          maxDiscountAmount,
          usageLimit,
          startAt,
          endAt,
          status: 'ACTIVE',
          description: `Phát hành tự động đợt ${prefix} (${count} mã)`,
        })),
      });

      return {
        created: codes.length,
        prefix,
        sampleCodes: codes.slice(0, 5),
      };
    });
  }
}
