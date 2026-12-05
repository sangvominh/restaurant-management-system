/**
 * FILE: sales.service.ts
 * VAI TRÒ: Xử lý toàn bộ nghiệp vụ bán hàng nhà hàng (sơ đồ khu vực/bàn, giá bán, thành viên, lập/sửa/xác nhận/đổi món/hủy/thu tiền hóa đơn, tìm kiếm phân trang server-side và trừ tồn cửa hàng FEFO).
 * LUỒNG NGHIỆP VỤ: Được gọi bởi SalesController; phối hợp với PromotionsService để tính giảm giá/voucher và productAvailability để kiểm tra/trừ lô FEFO.
 */
import { randomBytes, randomUUID, scryptSync } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { productAvailability, productsAvailabilityBatch } from '../inventory/product-availability.js';
import type { AdminUser } from '../admin/admin-auth.service.js';
import {
  PromotionsService,
  type DiscountLineInput,
} from '../promotions/promotions.service.js';

// saleInclude: cấu hình Prisma join đầy đủ chi tiết hóa đơn (bàn, nhân viên, khách, khuyến mãi, từng dòng món, lô xuất, đổi món, thanh toán)
const saleInclude = {
  table: true,
  createdBy: { select: { id: true, name: true, code: true } },
  customer: {
    select: {
      id: true,
      phone: true,
      name: true,
      city: true,
      address: true,
    },
  },
  promotion: {
    select: {
      id: true,
      code: true,
      name: true,
      category: true,
      discountType: true,
      discountValue: true,
      minOrderAmount: true,
      maxDiscountAmount: true,
      productId: true,
      usageLimit: true,
      usedCount: true,
      startAt: true,
      endAt: true,
      status: true,
    },
  },
  lines: {
    orderBy: { id: 'asc' as const },
    include: {
      lotMovements: {
        include: { lot: { select: { code: true, expiryDate: true } } },
      },
      changes: {
        include: { changedBy: { select: { name: true } } },
      },
      replenishments: {
        orderBy: { requestedAt: 'desc' as const },
        include: {
          productionOrder: {
            select: {
              id: true,
              status: true,
              dueAt: true,
              assignedTo: { select: { name: true, accountId: true } },
              assignedBy: { select: { name: true } },
              runs: {
                select: {
                  status: true,
                  actualQuantity: true,
                  acceptedQuantity: true,
                },
              },
            },
          },
        },
      },
      product: {
        select: {
          id: true,
          code: true,
          name: true,
          status: true,
          unit: { select: { id: true, name: true, symbol: true } },
        },
      },
    },
  },
  payment: true,
  exports: {
    include: {
      requestedBy: { select: { name: true } },
      reviewedBy: { select: { name: true } },
      lines: true,
    },
    orderBy: { requestedAt: 'desc' as const },
  },
} as const;

// saleSummaryInclude: cấu hình Prisma join rút gọn (không lấy lines/runs) giúp tải nhanh danh sách lịch sử hàng trăm nghìn hóa đơn
const saleSummaryInclude = {
  table: true,
  createdBy: { select: { id: true, name: true, code: true } },
  customer: {
    select: {
      id: true,
      phone: true,
      name: true,
      city: true,
      address: true,
    },
  },
  promotion: {
    select: {
      id: true,
      code: true,
      name: true,
      category: true,
      discountType: true,
      discountValue: true,
    },
  },
  payment: true,
} as const;

type LoadedSale = Prisma.SaleGetPayload<{ include: typeof saleInclude }>;
type SummarySale = Prisma.SaleGetPayload<{ include: typeof saleSummaryInclude }>;

function asObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new BadRequestException('Dữ liệu không hợp lệ');
  }
  return value as Record<string, unknown>;
}

function asUuid(value: unknown, label = 'ID'): string {
  if (
    typeof value !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value.trim(),
    )
  ) {
    throw new BadRequestException(`${label} không hợp lệ`);
  }
  return value.trim();
}

function asQuantity(value: unknown): Prisma.Decimal {
  if (
    !['string', 'number'].includes(typeof value) ||
    !/^\d{1,15}(\.\d{1,3})?$/.test(String(value))
  ) {
    throw new BadRequestException('Số lượng không hợp lệ');
  }
  const qty = new Prisma.Decimal(String(value));
  if (qty.lte(0)) {
    throw new BadRequestException('Số lượng phải dương');
  }
  return qty;
}

// Tính tổng tiền hàng chưa trừ giảm giá (subtotal) của các dòng món có số lượng > 0
function calcSubtotal(
  lines: { quantity: Prisma.Decimal; unitPrice: Prisma.Decimal }[],
): Prisma.Decimal {
  const positiveLines = lines.filter((line) => line.quantity.gt(0));
  if (positiveLines.length === 0) {
    return new Prisma.Decimal(0);
  }
  return Prisma.Decimal.sum(
    0,
    ...positiveLines.map((line) => line.quantity.mul(line.unitPrice)),
  ).toDecimalPlaces(2);
}

function hashDefaultPassword(rawPassword: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(rawPassword, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

// Chuẩn hóa dữ liệu hóa đơn trả về frontend (tính tạm tính, chiết khấu và tổng thực thu ròng)
function serializeSale(sale: LoadedSale | SummarySale) {
  const zero = new Prisma.Decimal(0);
  const lines = 'lines' in sale && Array.isArray(sale.lines) ? sale.lines : [];
  const lineSum = lines.length > 0 ? calcSubtotal(lines) : zero;
  const subtotal =
    sale.status === 'CANCELLED'
      ? zero
      : lineSum.gt(0)
        ? lineSum
        : new Prisma.Decimal(String(sale.subtotalAmount || 0)).toDecimalPlaces(2);

  const rawDiscount =
    sale.status === 'CANCELLED'
      ? zero
      : new Prisma.Decimal(String(sale.discountAmount || 0)).toDecimalPlaces(2);

  const discountAmount = Prisma.Decimal.min(subtotal, Prisma.Decimal.max(zero, rawDiscount));
  const netTotal = Prisma.Decimal.max(zero, subtotal.minus(discountAmount)).toDecimalPlaces(2);

  return {
    ...sale,
    lines,
    subtotal,
    subtotalAmount: subtotal,
    discountAmount,
    voucherCode: sale.voucherCode ?? sale.promotion?.code ?? null,
    total: netTotal,
  };
}

@Injectable()
export class SalesService {
  constructor(
    private readonly db: PrismaService,
    private readonly promotions: PromotionsService,
  ) {}

  /** Danh sách món ăn đang mở bán kèm lượng tồn khả dụng tại cửa hàng */
  async products() {
    // [QUERY-DB]: Giao dịch đọc danh sách sản phẩm đang bán kèm tính toán tồn FEFO tại cửa hàng
    return this.db.$transaction(
      async (tx) => {
        const products = await tx.product.findMany({
          where: { status: 'ACTIVE', sellingPrice: { gt: 0 } },
          include: { unit: true, category: true },
          orderBy: { code: 'asc' },
        });
        const availabilityMap = await productsAvailabilityBatch(
          tx,
          products.map((p) => p.id),
        );
        return products.map((p) => ({
          ...p,
          ...availabilityMap.get(p.id)!,
        }));
      },
      { isolationLevel: 'RepeatableRead', timeout: 15000 },
    );
  }

  /** Danh sách sản phẩm cho màn hình thiết lập giá bán */
  priceProducts() {
    // [QUERY-DB]: Tải danh sách sản phẩm kèm đơn vị tính và nhóm món để quản lý cập nhật giá bán
    return this.db.product.findMany({
      include: { unit: true, category: true },
      orderBy: { name: 'asc' },
    });
  }

  /** Danh sách khách hàng thành viên đang hoạt động (phục vụ tra cứu RAM & nút 3 chấm ...) */
  async listCustomers() {
    // [QUERY-DB]: Tải danh sách khách thành viên ACTIVE để lưu RAM phục vụ tìm kiếm tức thì
    return this.db.customer.findMany({
      where: { status: 'ACTIVE' },
      select: {
        id: true,
        phone: true,
        name: true,
        city: true,
        address: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  /** Tra cứu khách thành viên theo số điện thoại (khớp chính xác hoặc theo đầu số) */
  async lookupCustomer(phoneQuery?: string) {
    const cleaned = String(phoneQuery || '')
      .replaceAll(/[\s.-]/g, '')
      .trim();
    if (!cleaned) {
      return [];
    }

    // [QUERY-DB]: Tìm khách thành viên theo tiền tố số điện thoại
    const matches = await this.db.customer.findMany({
      where: {
        status: 'ACTIVE',
        phone: { startsWith: cleaned },
      },
      select: {
        id: true,
        phone: true,
        name: true,
        city: true,
        address: true,
      },
      take: 15,
      orderBy: { createdAt: 'desc' },
    });

    return matches.sort((a, b) => {
      const aExact = a.phone === cleaned ? 0 : 1;
      const bExact = b.phone === cleaned ? 0 : 1;
      return aExact - bExact;
    });
  }

  /** Tạo nhanh khách hàng thành viên ngay tại quầy thu ngân */
  async createCustomer(input: unknown) {
    // [REALTIME-SYNC]: Ghi xuống CSDL và đồng bộ lại dữ liệu mới nhất ngay lập tức
    const body = asObject(input);
    const phone = String(body.phone || '')
      .replaceAll(/[\s.-]/g, '')
      .trim();
    if (!/^[0-9]{9,15}$/.test(phone)) {
      throw new BadRequestException('Số điện thoại thành viên cần từ 9 đến 15 chữ số');
    }

    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || name.length > 100) {
      throw new BadRequestException('Họ tên khách thành viên cần từ 1 đến 100 ký tự');
    }

    const city = typeof body.city === 'string' ? body.city.trim().slice(0, 80) : '';
    const address = typeof body.address === 'string' ? body.address.trim().slice(0, 250) : '';

    // [QUERY-DB]: Tìm thành viên theo SĐT hoặc tạo mới nếu chưa tồn tại.
    return this.db.$transaction(async (tx) => {
      const select = { id: true, phone: true, name: true, city: true, address: true, status: true, createdAt: true } as const;
      let customer = await tx.customer.findUnique({ where: { phone }, select });
      if (!customer) {
        const password =
          typeof body.password === 'string' && body.password.trim().length >= 6 && body.password.length <= 128
            ? body.password.trim()
            : randomBytes(32).toString('hex');
        await tx.customer.createMany({
          data: { phone, name, city, address, passwordHash: hashDefaultPassword(password), status: 'ACTIVE' },
          skipDuplicates: true,
        });
        customer = await tx.customer.findUniqueOrThrow({ where: { phone }, select });
      }
      if (customer.status !== 'ACTIVE') {
        throw new ForbiddenException('Tài khoản thành viên này đang bị khóa');
      }
      return customer;
    });
  }

  /** Cập nhật giá bán món ăn */
  async setPrice(productId: string, input: unknown) {
    const body = asObject(input);
    if (
      !['string', 'number'].includes(typeof body.price) ||
      !/^\d{1,16}(\.\d{1,2})?$/.test(String(body.price)) ||
      new Prisma.Decimal(String(body.price)).lte(0)
    ) {
      throw new BadRequestException('Giá bán phải lớn hơn 0, tối đa 2 chữ số lẻ');
    }

    // [QUERY-DB]: Giao dịch khóa tư vấn và cập nhật giá bán mới cho sản phẩm
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(8112028)::text`;
      return tx.product.update({
        where: { id: asUuid(productId) },
        data: { sellingPrice: new Prisma.Decimal(String(body.price)) },
        select: { id: true, sellingPrice: true },
      });
    });
  }

  /**
   * Danh sách hóa đơn tối ưu cho dữ liệu lớn:
   * - ?status=OPEN: trả các đơn đang mở (DRAFT/CONFIRMED) kèm lines cho POS & Phục vụ.
   * - ?status=COMPLETED|CANCELLED|ALL&from=YYYY-MM-DD&to=YYYY-MM-DD&limit=500:
   *   chỉ truy vấn bản tóm tắt (không join sâu lines/exports/runs), tận dụng composite index PostgreSQL.
   */
  async list(query?: Record<string, string | undefined>) {
    const statusParam = String(query?.status || 'ALL').trim().toUpperCase();
    const includeLines = query?.includeLines === 'true' || statusParam === 'OPEN';
    const where: Prisma.SaleWhereInput = {};

    if (statusParam === 'OPEN') {
      where.status = { in: ['DRAFT', 'CONFIRMED'] };
    } else if (statusParam === 'COMPLETED' || statusParam === 'CANCELLED') {
      where.status = statusParam;
    }

    const fromRaw = query?.from?.trim();
    const toRaw = query?.to?.trim();
    if (fromRaw || toRaw) {
      const createdAt: Prisma.DateTimeFilter = {};
      if (fromRaw && /^\d{4}-\d{2}-\d{2}$/.test(fromRaw)) {
        createdAt.gte = new Date(`${fromRaw}T00:00:00.000+07:00`);
      }
      if (toRaw && /^\d{4}-\d{2}-\d{2}$/.test(toRaw)) {
        createdAt.lte = new Date(`${toRaw}T23:59:59.999+07:00`);
      }
      if (createdAt.gte || createdAt.lte) {
        where.createdAt = createdAt;
      }
    }

    const parsedLimit = Number(query?.limit);
    const take =
      statusParam === 'OPEN'
        ? undefined
        : Number.isFinite(parsedLimit) && parsedLimit > 0
          ? Math.min(2000, Math.trunc(parsedLimit))
          : 500;

    // [QUERY-DB]: Truy vấn danh sách hóa đơn (bản đầy đủ khi OPEN hoặc bản tóm tắt khi xem lịch sử)
    if (includeLines) {
      const rows = await this.db.sale.findMany({
        where,
        include: saleInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...(take ? { take } : {}),
      });
      return rows.map(serializeSale);
    }

    const rows = await this.db.sale.findMany({
      where,
      include: saleSummaryInclude,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      ...(take ? { take } : {}),
    });
    return rows.map(serializeSale);
  }

  /** Chi tiết đầy đủ 1 hóa đơn (bao gồm danh sách món, lịch sử chỉnh sửa món, thanh toán) */
  async findOne(id: string) {
    // [QUERY-DB]: Truy vấn chi tiết 1 hóa đơn theo ID
    const sale = await this.db.sale.findUnique({
      where: { id: asUuid(id, 'Hóa đơn') },
      include: saleInclude,
    });
    if (!sale) {
      throw new NotFoundException('Không tìm thấy hóa đơn');
    }
    return serializeSale(sale);
  }

  /**
   * Lọc & phân trang Hóa đơn trực tiếp dưới PostgreSQL (Server-side Filtering + Pagination):
   * - Chỉ trả đúng 1 trang (mặc định 20 dòng, ~15 KB) dù DB có hàng trăm nghìn hóa đơn.
   * - Hỗ trợ đầy đủ tìm kiếm nâng cao: tên món, mã đơn, SĐT/tên KH, voucher, > < >= <= =, OR Tỉnh/TP.
   */
  async listEmployeeOptions(query?: string, page?: string) {
    const pageSize = 6;
    const requestedPage = Number(page);
    const offset = Number.isSafeInteger(requestedPage) && requestedPage > 0 && requestedPage <= 100_000
      ? (requestedPage - 1) * pageSize
      : 0;
    const keyword = String(query ?? '').trim().slice(0, 100).normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/đ/g, 'd');
    const [result] = await this.db.$queryRaw<{
      items: { id: string; name: string; code: string }[];
      total: number;
    }[]>`
      WITH matches AS (
        SELECT id, name, code FROM "Employee"
        WHERE ${keyword} = ''
          OR strpos(replace(regexp_replace(normalize(lower(name), NFD) COLLATE "C", '[\u0300-\u036f]', '', 'g'), 'đ', 'd'), ${keyword}) > 0
          OR strpos(lower(code), ${keyword}) > 0
      )
      SELECT (SELECT count(*)::int FROM matches) AS total,
             coalesce(json_agg(page_items ORDER BY name, code), '[]'::json) AS items
      FROM (SELECT id, name, code FROM matches ORDER BY name, code OFFSET ${offset} LIMIT ${pageSize}) page_items
    `;
    return { ...result, pageSize };
  }

  async listPaged(query?: Record<string, string | undefined>) {
    const statusParam = String(query?.status || 'COMPLETED').trim().toUpperCase();
    const page = Math.max(1, Math.trunc(Number(query?.page) || 1));
    const pageSize = Math.min(100, Math.max(10, Math.trunc(Number(query?.pageSize) || 20)));
    const skip = (page - 1) * pageSize;

    // Bước 1: Khởi tạo mảng lọc (andFilters) theo trạng thái hóa đơn, khoảng ngày (múi giờ VN), hình thức (tại bàn / mang đi), bàn, nhân viên, thanh toán và Tỉnh/TP
    const where: Prisma.SaleWhereInput = {};
    const andFilters: Prisma.SaleWhereInput[] = [];

    if (statusParam === 'OPEN') {
      where.status = { in: ['DRAFT', 'CONFIRMED'] };
    } else if (statusParam === 'COMPLETED' || statusParam === 'CANCELLED') {
      where.status = statusParam;
    }

    const fromRaw = query?.from?.trim();
    const toRaw = query?.to?.trim();
    if (fromRaw || toRaw) {
      const createdAt: Prisma.DateTimeFilter = {};
      if (fromRaw && /^\d{4}-\d{2}-\d{2}$/.test(fromRaw)) {
        createdAt.gte = new Date(`${fromRaw}T00:00:00.000+07:00`);
      }
      if (toRaw && /^\d{4}-\d{2}-\d{2}$/.test(toRaw)) {
        createdAt.lte = new Date(`${toRaw}T23:59:59.999+07:00`);
      }
      if (createdAt.gte || createdAt.lte) {
        where.createdAt = createdAt;
      }
    }

    const kind = query?.kind?.trim().toUpperCase();
    if (kind === 'TABLE') where.tableId = { not: null };
    else if (kind === 'TAKEAWAY') where.tableId = null;

    const tableName = query?.table?.trim();
    if (tableName) {
      andFilters.push({ table: { name: tableName } });
    }

    const employeeId = query?.employeeId?.trim();
    if (employeeId && /^[0-9a-f-]{36}$/i.test(employeeId)) {
      where.createdById = employeeId;
    }

    const paymentMethod = query?.paymentMethod?.trim().toUpperCase();
    const amountRaw = query?.amount?.trim();
    const amountNum = amountRaw && amountRaw !== '' ? Number(amountRaw) : null;
    const op = query?.op?.trim() || '>=';

    const paymentFilter: Prisma.PaymentWhereInput = {};
    if (paymentMethod === 'CASH' || paymentMethod === 'TRANSFER') {
      paymentFilter.method = paymentMethod;
    }
    if (amountNum !== null && Number.isFinite(amountNum)) {
      const dec = new Prisma.Decimal(amountNum);
      const numCond: Prisma.DecimalFilter =
        op === '>'
          ? { gt: dec }
          : op === '<'
            ? { lt: dec }
            : op === '<='
              ? { lte: dec }
              : op === '='
                ? { equals: dec }
                : { gte: dec };
      if (statusParam === 'COMPLETED') {
        paymentFilter.amount = numCond;
      } else {
        andFilters.push({ subtotalAmount: numCond });
      }
    }
    if (Object.keys(paymentFilter).length > 0) {
      andFilters.push({ payment: { is: paymentFilter } });
    }

    const citiesRaw = query?.cities?.trim();
    if (citiesRaw) {
      const cityList = citiesRaw
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean);
      if (cityList.length > 0) {
        // Phép Hợp (OR) trên Tỉnh/TP: SQL IN ('TP.HCM', 'Hà Nội', ...)
        andFilters.push({ customer: { city: { in: cityList } } });
      }
    }

    // Bước 2: Nếu người dùng nhập từ khóa tìm kiếm q -> chuẩn hóa bỏ dấu tiếng Việt (NFD) rồi chạy SQL raw tìm khớp tên bàn/NV/KH/món ăn
    const q = query?.q?.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/đ/g, 'd');
    if (q) {
      // [QUERY-DB]: Chuẩn hóa tên bỏ dấu ngay trong PostgreSQL để tìm kiếm tiếng Việt không dấu chính xác trước khi phân trang
      const matches = await this.db.$queryRaw<{ field: 'table' | 'employee' | 'customer'; value: string }[]>`
        WITH names(field, value) AS (
          SELECT 'table', name FROM "DiningTable"
          UNION ALL SELECT 'employee', name FROM "Employee"
          UNION ALL SELECT 'customer', name FROM "Customer" GROUP BY name
        )
        SELECT field, value FROM names
        WHERE strpos(
          replace(regexp_replace(normalize(lower(value), NFD) COLLATE "C", '[\u0300-\u036f]', '', 'g'), 'đ', 'd'),
          ${q}
        ) > 0
      `;
      const values = (field: typeof matches[number]['field']) =>
        matches.filter(match => match.field === field).map(match => match.value);
      const literal = q.replace(/[%_\\]/g, '\\$&');
      andFilters.push({
        OR: [
          { code: { contains: literal, mode: 'insensitive' } },
          { voucherCode: { contains: literal, mode: 'insensitive' } },
          { table: { name: { in: values('table') } } },
          { createdBy: { name: { in: values('employee') } } },
          { customer: { name: { in: values('customer') } } },
          { customer: { phone: { contains: literal, mode: 'insensitive' } } },
          ...('mang di'.includes(q) ? [{ tableId: null }] : []),
        ],
      });
    }

    if (andFilters.length > 0) {
      where.AND = andFilters;
    }

    // Bước 3: Ánh xạ tiêu chí sắp xếp (mới nhất, cũ nhất, tổng tiền tăng/giảm, hoặc tên nhân viên tiếng Việt qua pageSalesByEmployeeName)
    const sort = query?.sort?.trim() || 'newest';
    const orderBy: Prisma.SaleOrderByWithRelationInput[] =
      sort === 'oldest'
        ? [{ createdAt: 'asc' }, { id: 'asc' }]
        : sort === 'amount_desc'
          ? [{ subtotalAmount: 'desc' }, { createdAt: 'desc' }]
          : sort === 'amount_asc'
            ? [{ subtotalAmount: 'asc' }, { createdAt: 'desc' }]
            : [{ createdAt: 'desc' }, { id: 'desc' }];

    // [QUERY-DB]: Truy vấn song song 1 trang hóa đơn, tổng số bản ghi và danh mục lọc (nhân viên, bàn)
    const [result, employees, tables] = await Promise.all([
      sort === 'employee_name_asc'
        ? this.pageSalesByEmployeeName(where, skip, pageSize)
        : Promise.all([
            this.db.sale.findMany({ where, include: saleSummaryInclude, orderBy, skip, take: pageSize }),
            this.db.sale.count({ where }),
          ]).then(([rows, total]) => ({ rows, total })),
      query?.includeEmployees === 'false' ? Promise.resolve([]) : this.db.employee.findMany({
        select: { id: true, name: true, code: true },
        orderBy: { name: 'asc' },
      }),
      this.db.diningTable.findMany({
        select: { name: true },
        orderBy: { name: 'asc' },
      }),
    ]);

    const { rows, total } = result;
    return {
      items: rows.map(serializeSale),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      filterOptions: {
        employees,
        tables: [...new Set(tables.map((t) => t.name))],
      },
    };
  }

  // Phân trang hóa đơn sắp xếp theo tên nhân viên tiếng Việt (gom nhóm theo tên trước rồi mới tải đúng trang cần lấy)
  private pageSalesByEmployeeName(where: Prisma.SaleWhereInput, skip: number, pageSize: number) {
    return this.db.$transaction(async tx => {
      // Xếp các nhóm tên trước, rồi chỉ tải hóa đơn thuộc trang cần hiển thị.
      const groups = await tx.sale.groupBy({ by: ['createdById'], where, _count: { _all: true } });
      const people = await tx.employee.findMany({
        where: { createdSales: { some: where } },
        select: { id: true, name: true },
      });
      const names = new Map(people.map(person => [person.id, person.name.trim()]));
      const buckets = new Map<string, { givenName: string; ids: string[]; count: number }>();
      for (const group of groups) {
        const name = names.get(group.createdById) ?? '';
        const bucket = buckets.get(name) ?? { givenName: name.split(/\s+/).at(-1) ?? '', ids: [], count: 0 };
        bucket.ids.push(group.createdById);
        bucket.count += group._count._all;
        buckets.set(name, bucket);
      }
      const ordered = [...buckets.entries()].sort(([aName, a], [bName, b]) =>
        Number(!aName) - Number(!bName)
        || a.givenName.localeCompare(b.givenName, 'vi')
        || aName.localeCompare(bName, 'vi'),
      );
      const total = groups.reduce((sum, group) => sum + group._count._all, 0);
      let offset = skip;
      let remaining = pageSize;
      const rows: SummarySale[] = [];
      for (const [, bucket] of ordered) {
        if (offset >= bucket.count) { offset -= bucket.count; continue; }
        const take = Math.min(bucket.count - offset, remaining);
        rows.push(...await tx.sale.findMany({
          where: { AND: [where, { createdById: { in: bucket.ids } }] },
          include: saleSummaryInclude,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip: offset,
          take,
        }));
        offset = 0;
        remaining -= take;
        if (!remaining) break;
      }
      return { rows, total };
    }, { isolationLevel: 'RepeatableRead' });
  }

  /**
   * Xác thực khách thành viên & tính lại tạm tính + giảm giá từ Promotion / Voucher
   */
  private async resolveMemberAndDiscount(
    tx: Prisma.TransactionClient,
    body: Record<string, unknown>,
    current: LoadedSale | null,
    activeLines: DiscountLineInput[],
    strictOnCurrentPromo = false,
  ) {
    // 1. Xác định khách hàng thành viên (tùy chọn)
    let customerId: string | null = current?.customerId ?? null;
    if (Object.hasOwn(body, 'customerId')) {
      if (body.customerId === null || body.customerId === '') {
        customerId = null;
      } else {
        const customer = await tx.customer.findUnique({
          where: { id: asUuid(body.customerId, 'Khách thành viên') },
        });
        if (!customer || customer.status !== 'ACTIVE') {
          throw new BadRequestException('Khách hàng thành viên không tồn tại hoặc đã khóa');
        }
        customerId = customer.id;
      }
    } else if (typeof body.customerPhone === 'string' && body.customerPhone.trim()) {
      const cleanedPhone = body.customerPhone.replaceAll(/[\s.-]/g, '').trim();
      const byPhone = await tx.customer.findUnique({ where: { phone: cleanedPhone } });
      if (byPhone && byPhone.status === 'ACTIVE') {
        customerId = byPhone.id;
      }
    }

    // 2. Tính tổng tiền hàng chưa giảm (subtotalAmount)
    const subtotalAmount = Prisma.Decimal.sum(
      0,
      ...activeLines
        .filter((line) => new Prisma.Decimal(String(line.quantity || 0)).gt(0))
        .map((line) =>
          new Prisma.Decimal(String(line.quantity)).mul(
            new Prisma.Decimal(String(line.unitPrice)),
          ),
        ),
    ).toDecimalPlaces(2);

    // 3. Xác định khuyến mãi / mã voucher áp dụng (tùy chọn)
    const hasPromoIdProp = Object.hasOwn(body, 'promotionId');
    const hasVoucherProp = Object.hasOwn(body, 'voucherCode');
    const explicitClear =
      (hasPromoIdProp && !body.promotionId && (!hasVoucherProp || !body.voucherCode)) ||
      (hasVoucherProp && !body.voucherCode && (!hasPromoIdProp || !body.promotionId));

    let promotion = null;
    let strictPromo = strictOnCurrentPromo;

    if (!explicitClear) {
      if (hasPromoIdProp && body.promotionId) {
        promotion = await tx.promotion.findUnique({
          where: { id: asUuid(body.promotionId, 'Khuyến mãi') },
        });
        if (!promotion) {
          throw new BadRequestException('Không tìm thấy chương trình khuyến mãi đã chọn');
        }
        strictPromo = true;
      } else if (hasVoucherProp && typeof body.voucherCode === 'string' && body.voucherCode.trim()) {
        const code = body.voucherCode.trim().toUpperCase();
        promotion = await tx.promotion.findUnique({ where: { code } });
        if (!promotion) {
          throw new BadRequestException(`Mã khuyến mãi / voucher "${code}" không tồn tại`);
        }
        strictPromo = true;
      } else if (current?.promotionId) {
        promotion = await tx.promotion.findUnique({
          where: { id: current.promotionId },
        });
      }
    }

    let discountAmount = new Prisma.Decimal(0);
    let promotionId: string | null = null;
    let voucherCode: string | null = null;

    if (promotion) {
      // Ràng buộc nghiệp vụ: Voucher chỉ dùng 1 lần cho mỗi tài khoản khách hàng
      if (promotion.category === 'VOUCHER' && customerId) {
        const pendingCustomerOrder = await tx.customerOrder.count({ where: {
          customerId, promotionId: promotion.id, status: 'PENDING',
        } });
        if (pendingCustomerOrder) throw new BadRequestException('Voucher đang được sử dụng trong đơn khách chờ duyệt');
        const alreadyUsedCount = await tx.sale.count({
          where: {
            customerId,
            promotionId: promotion.id,
            status: { not: 'CANCELLED' },
            ...(current ? { id: { not: current.id } } : {}),
          },
        });
        if (alreadyUsedCount > 0) {
          throw new BadRequestException(
            `Khách hàng này đã sử dụng mã voucher "${promotion.code}" rồi (mỗi tài khoản chỉ được dùng 1 lần)`,
          );
        }
      }
      const committed = current && !hasPromoIdProp && !hasVoucherProp
        ? await tx.customerOrder.findFirst({ where: { saleId: current.id, promotionId: promotion.id, status: 'APPROVED' }, include: { lines: true } }) : null;
      const committedSubtotal = committed ? Prisma.Decimal.sum(0, ...committed.lines.map(line => line.quantity.mul(line.unitPrice))).toDecimalPlaces(2) : null;
      discountAmount = committed && committedSubtotal?.eq(subtotalAmount) ? committed.discountAmount : this.promotions.calculateDiscount(
        promotion,
        activeLines,
        subtotalAmount,
        { strict: strictPromo },
      );
      promotionId = promotion.id;
      voucherCode = promotion.code;
    }

    return {
      customerId,
      promotion,
      promotionId,
      voucherCode,
      subtotalAmount,
      discountAmount,
    };
  }

  /** Tạo mới hoặc cập nhật hóa đơn (lưu nháp, xác nhận món, gắn thành viên & voucher) */
  async save(input: unknown, user: AdminUser, existingId?: string) {
    // [REALTIME-SYNC]: Ghi xuống CSDL và đồng bộ lại dữ liệu mới nhất ngay lập tức
    const body = asObject(input);
    if (body.confirm !== undefined && typeof body.confirm !== 'boolean') {
      throw new BadRequestException('Trạng thái xác nhận không hợp lệ');
    }
    if (!Array.isArray(body.lines) || body.lines.length > 100) {
      throw new BadRequestException('Tối đa 100 dòng mỗi lần sửa');
    }

    const requested = body.lines.map((raw) => {
      const line = asObject(raw);
      if (
        typeof line.note !== 'undefined' &&
        (typeof line.note !== 'string' || line.note.length > 500)
      ) {
        throw new BadRequestException('Ghi chú tối đa 500 ký tự');
      }
      return {
        id: line.id ? asUuid(line.id, 'Dòng món') : undefined,
        productId: asUuid(line.productId, 'Sản phẩm'),
        quantity: asQuantity(line.quantity),
        note: String(line.note || '').trim(),
      };
    });

    const requestedIds = requested.filter((l) => l.id).map((l) => l.id);
    if (new Set(requestedIds).size !== requestedIds.length) {
      throw new BadRequestException('Trùng dòng món');
    }

    // [QUERY-DB]: Giao dịch tạo/cập nhật hóa đơn, tính toán giảm giá khuyến mãi/voucher và xác nhận giữ tồn kho
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(8112028)::text`;

      const employee = await tx.employee.findUnique({ where: { accountId: user.id } });
      if (!employee || employee.status !== 'ACTIVE') {
        throw new ForbiddenException('Cần liên kết người sử dụng đang hoạt động');
      }

      const current = existingId
        ? await tx.sale.findUniqueOrThrow({
            where: { id: asUuid(existingId, 'Hóa đơn') },
            include: saleInclude,
          })
        : null;

      if (current && (!['DRAFT', 'CONFIRMED'].includes(current.status) || current.payment)) {
        throw new ConflictException('Đơn đã đóng');
      }
      if (current && body.version !== current.version) {
        throw new ConflictException('Đơn đã thay đổi. Đóng biểu mẫu và mở lại để cập nhật');
      }

      const tableId = current ? current.tableId : body.tableId ? asUuid(body.tableId, 'Bàn') : null;
      if (tableId) {
        const table = await tx.diningTable.findUniqueOrThrow({ where: { id: tableId } });
        if (!current && table.status !== 'ACTIVE') {
          throw new ConflictException('Bàn ngừng sử dụng');
        }
        const occupied = await tx.sale.findFirst({
          where: {
            tableId,
            status: { in: ['DRAFT', 'CONFIRMED'] },
            ...(existingId ? { id: { not: existingId } } : {}),
          },
        });
        if (occupied) {
          throw new ConflictException('Bàn đang có đơn phục vụ');
        }
      }

      if (!current && !requested.length) {
        throw new BadRequestException('Chọn ít nhất một món');
      }

      const products = await tx.product.findMany({
        where: { id: { in: requested.map((l) => l.productId) }, status: 'ACTIVE' },
      });

      const draftLines = requested.map((line) => {
        const previous = line.id ? current?.lines.find((x) => x.id === line.id) : undefined;
        if (
          line.id &&
          (!previous || previous.sentAt || previous.productId !== line.productId)
        ) {
          throw new ConflictException('Không được sửa món đã gửi hoặc thay tham chiếu dòng món');
        }
        const product = products.find((p) => p.id === line.productId);
        if (!product || product.sellingPrice.lte(0)) {
          throw new BadRequestException(
            'Món ngừng bán hoặc chưa được quản lý thiết lập giá bán',
          );
        }
        return {
          ...line,
          productName: previous?.productName ?? product.name,
          unitPrice: previous?.unitPrice ?? product.sellingPrice,
        };
      });

      const sentLines = current?.lines.filter((l) => l.sentAt) || [];
      if (
        sentLines.length + draftLines.length === 0 ||
        sentLines.length + draftLines.length > 300
      ) {
        throw new BadRequestException('Đơn cần 1–300 dòng món');
      }

      const combinedLines = [...sentLines, ...draftLines];
      if (calcSubtotal(combinedLines).gt('9999999999999999.99')) {
        throw new BadRequestException('Tổng tiền vượt giới hạn');
      }

      const pricing = await this.resolveMemberAndDiscount(
        tx,
        body,
        current,
        combinedLines,
        false,
      );

      if (current) {
        await tx.saleLine.deleteMany({
          where: {
            saleId: current.id,
            sentAt: null,
            id: { notIn: draftLines.flatMap((l) => (l.id ? [l.id] : [])) },
          },
        });

        for (const line of draftLines) {
          const { id, ...fields } = line;
          if (id) {
            await tx.saleLine.update({ where: { id }, data: fields });
          } else {
            await tx.saleLine.create({ data: { ...fields, saleId: current.id } });
          }
        }

        const updated = await tx.sale.update({
          where: { id: current.id },
          data: {
            customerId: pricing.customerId,
            promotionId: pricing.promotionId,
            voucherCode: pricing.voucherCode,
            subtotalAmount: pricing.subtotalAmount,
            discountAmount: pricing.discountAmount,
            version: { increment: 1 },
          },
          include: saleInclude,
        });

        return serializeSale(
          body.confirm ? await this.confirmLines(tx, updated, employee.id) : updated,
        );
      }

      const created = await tx.sale.create({
        data: {
          code: 'DB-' + randomUUID().replaceAll('-', '').slice(0, 16).toUpperCase(),
          tableId,
          createdById: employee.id,
          customerId: pricing.customerId,
          promotionId: pricing.promotionId,
          voucherCode: pricing.voucherCode,
          subtotalAmount: pricing.subtotalAmount,
          discountAmount: pricing.discountAmount,
          lines: {
            create: draftLines.map(({ id: _id, ...fields }) => fields),
          },
        },
        include: saleInclude,
      });

      return serializeSale(
        body.confirm ? await this.confirmLines(tx, created, employee.id) : created,
      );
    });
  }

  /** Điều chỉnh giảm / đổi món đã gửi bếp và tự động tính lại tạm tính & giảm giá */
  async changeLine(saleId: string, input: unknown, user: AdminUser) {
    // [REALTIME-SYNC]: Ghi xuống CSDL và đồng bộ lại dữ liệu mới nhất ngay lập tức
    const body = asObject(input);
    const lineId = asUuid(body.lineId, 'Dòng món');
    const amount = asQuantity(body.quantity);

    if (
      typeof body.reason !== 'string' ||
      !body.reason.trim() ||
      body.reason.length > 500
    ) {
      throw new BadRequestException('Cần lý do thay đổi, tối đa 500 ký tự');
    }
    const reason = body.reason.trim();

    // [QUERY-DB]: Giao dịch ghi lịch sử đổi/giảm món, giải phóng tồn giữ và tính lại giảm giá đơn
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(8112028)::text`;

      const employee = await tx.employee.findUnique({ where: { accountId: user.id } });
      if (!employee || employee.status !== 'ACTIVE') {
        throw new ForbiddenException('Cần liên kết người sử dụng đang hoạt động');
      }

      const sale = await tx.sale.findUniqueOrThrow({
        where: { id: asUuid(saleId, 'Hóa đơn') },
        include: saleInclude,
      });
      if (sale.status !== 'CONFIRMED' || sale.payment || sale.version !== body.version) {
        throw new ConflictException('Đơn đã đóng hoặc đã thay đổi; mở lại để cập nhật');
      }

      const line = sale.lines.find((l) => l.id === lineId);
      if (!line?.sentAt) {
        throw new BadRequestException('Chỉ đổi/hủy món đã gửi');
      }

      const exported = Prisma.Decimal.sum(
        0,
        ...sale.exports
          .filter((e) => e.status === 'APPROVED')
          .flatMap((e) =>
            e.lines
              .filter((l) => l.saleLineId === lineId)
              .map((l) => l.exportedQuantity || 0),
          ),
      );
      if (amount.gt(line.quantity.minus(exported))) {
        throw new ConflictException('Số lượng giảm vượt lượng món còn trên đơn');
      }
      if (
        line.replenishments.some(
          (r) =>
            r.status === 'LINKED' &&
            r.productionOrder &&
            !['COMPLETED', 'CANCELLED'].includes(r.productionOrder.status),
        )
      ) {
        throw new ConflictException('Có lệnh bổ sung đang chạy; xử lý lệnh trước');
      }
      if (
        sale.exports.some(
          (e) => e.status === 'PENDING' && e.lines.some((l) => l.saleLineId === lineId),
        )
      ) {
        throw new ConflictException('Xử lý phiếu xuất chờ duyệt trước khi đổi/hủy');
      }

      let replacementLineId: string | null = null;
      if (body.productId) {
        const product = await tx.product.findUniqueOrThrow({
          where: { id: asUuid(body.productId, 'Món thay thế') },
        });
        if (product.status !== 'ACTIVE' || product.sellingPrice.lte(0)) {
          throw new BadRequestException('Món thay thế ngừng bán hoặc chưa thiết lập giá');
        }
        const replacementAmount = asQuantity(body.replacementQuantity);
        const projectedSubtotal = calcSubtotal(sale.lines)
          .minus(line.unitPrice.mul(amount))
          .plus(product.sellingPrice.mul(replacementAmount));
        if (projectedSubtotal.gt('9999999999999999.99')) {
          throw new BadRequestException('Tổng tiền vượt giới hạn');
        }

        const nextBatch = Math.max(0, ...sale.lines.map((l) => l.batch || 0)) + 1;
        const replacement = await tx.saleLine.create({
          data: {
            saleId: sale.id,
            productId: product.id,
            productName: product.name,
            unitPrice: product.sellingPrice,
            quantity: replacementAmount,
            sentAt: new Date(),
            sentById: employee.id,
            batch: nextBatch,
            note: 'Đổi món: ' + reason,
          },
        });
        replacementLineId = replacement.id;
      }

      await tx.saleLineChange.create({
        data: {
          saleLineId: lineId,
          previousQuantity: line.quantity,
          quantity: amount,
          reason,
          changedById: employee.id,
          replacementLineId,
        },
      });
      await tx.saleLine.update({
        where: { id: lineId },
        data: { quantity: line.quantity.minus(amount) },
      });
      await tx.replenishmentRequest.updateMany({
        where: { saleLineId: lineId, status: 'PENDING' },
        data: { status: 'CANCELLED', note: 'Thay đổi món: ' + reason },
      });

      if (replacementLineId) {
        const replacement = await tx.saleLine.findUniqueOrThrow({
          where: { id: replacementLineId },
        });
        const availability = await productAvailability(tx, replacement.productId);
        const allocation = availability.allocations.find((a) => a.lineId === replacement.id);
        if (!allocation || allocation.missing.gt(0)) {
          throw new ConflictException(
            'Cửa hàng không đủ món thay thế; chọn giảm số lượng hoặc món khác',
          );
        }
      }

      const freshLines = await tx.saleLine.findMany({ where: { saleId: sale.id } });
      const pricing = await this.resolveMemberAndDiscount(
        tx,
        {},
        sale,
        freshLines,
        false,
      );

      const updatedSale = await tx.sale.update({
        where: { id: sale.id },
        data: {
          subtotalAmount: pricing.subtotalAmount,
          discountAmount: pricing.discountAmount,
          version: { increment: 1 },
        },
        include: saleInclude,
      });

      return serializeSale(updatedSale);
    });
  }

  /** Danh sách khu vực bàn ăn */
  async areas() {
    // [QUERY-DB]: Tải danh sách khu vực phục vụ
    return this.db.diningArea.findMany({ orderBy: { name: 'asc' } });
  }

  /** Tạo hoặc sửa khu vực bàn ăn */
  async saveArea(input: unknown, oldName?: string) {
    const body = asObject(input);
    if (typeof body.name !== 'string' || !body.name.trim() || body.name.length > 60) {
      throw new BadRequestException('Tên khu vực cần 1–60 ký tự');
    }
    if (body.color != null && typeof body.color !== 'string') {
      throw new BadRequestException('Màu khu vực không hợp lệ');
    }
    const name = body.name.trim();
    const columns = Number(body.columns ?? 8);
    const rows = Number(body.rows ?? 4);
    const color = body.color ?? '#42688b';

    if (
      !Number.isInteger(columns) ||
      columns < 2 ||
      columns > 16 ||
      !Number.isInteger(rows) ||
      rows < 2 ||
      rows > 100 ||
      !/^#[0-9a-f]{6}$/i.test(color)
    ) {
      throw new BadRequestException('Sơ đồ cần 2–16 cột, 2–100 hàng và mã màu hợp lệ');
    }

    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(8112028)::text`;
      if (name !== oldName && (await tx.diningArea.findUnique({ where: { name } }))) {
        throw new ConflictException('Tên khu vực đã tồn tại');
      }
      if (
        oldName &&
        (await tx.diningTable.findFirst({
          where: { area: oldName, OR: [{ x: { gte: columns } }, { y: { gte: rows } }] },
        }))
      ) {
        throw new ConflictException(
          'Có bàn nằm ngoài kích thước mới. Di chuyển bàn trước khi thu nhỏ',
        );
      }
      return oldName
        ? tx.diningArea.update({
            where: { name: oldName },
            data: { name, columns, rows, color },
          })
        : tx.diningArea.create({
            data: { name, columns, rows, color },
          });
    });
  }

  /** Xóa khu vực chưa có bàn */
  async deleteArea(name: string) {
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(8112028)::text`;
      if (await tx.diningTable.count({ where: { area: name } })) {
        throw new ConflictException('Chuyển hoặc xóa các bàn trước khi xóa khu vực');
      }
      return tx.diningArea.delete({ where: { name } });
    });
  }

  /** Xóa bàn chưa từng phát sinh đơn bán */
  async deleteTable(id: string) {
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(8112028)::text`;
      if (await tx.sale.count({ where: { tableId: asUuid(id) } })) {
        throw new ConflictException('Bàn đã có lịch sử đơn; hãy ngừng sử dụng thay vì xóa');
      }
      return tx.diningTable.delete({ where: { id } });
    });
  }

  /** Danh sách toàn bộ bàn ăn */
  async tables() {
    // [QUERY-DB]: Tải sơ đồ bàn phục vụ theo khu vực
    return this.db.diningTable.findMany({
      orderBy: [{ area: 'asc' }, { name: 'asc' }],
    });
  }

  /** Tạo mới hoặc cập nhật bàn phục vụ */
  async saveTable(input: unknown, tableId?: string) {
    const body = asObject(input);
    if (
      typeof body.name !== 'string' ||
      !body.name.trim() ||
      body.name.length > 60 ||
      typeof body.area !== 'string' ||
      body.area.length > 60 ||
      !['ACTIVE', 'INACTIVE'].includes(String(body.status))
    ) {
      throw new BadRequestException('Tên/khu vực tối đa 60 ký tự; trạng thái không hợp lệ');
    }

    const name = body.name.trim();
    const area = body.area.trim() || 'Chung';
    const status = String(body.status);

    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(8112028)::text`;
      if (
        tableId &&
        body.status === 'INACTIVE' &&
        (await tx.sale.findFirst({
          where: { tableId: asUuid(tableId), status: { in: ['DRAFT', 'CONFIRMED'] } },
        }))
      ) {
        throw new ConflictException('Bàn đang phục vụ, không thể ngừng sử dụng');
      }
      if (
        await tx.diningTable.findFirst({
          where: { name, ...(tableId ? { id: { not: asUuid(tableId) } } : {}) },
        })
      ) {
        throw new ConflictException('Tên bàn đã tồn tại');
      }

      const floor = await tx.diningArea.findUnique({ where: { name: area } });
      if (!floor) {
        throw new BadRequestException('Chọn khu vực có sẵn');
      }

      const existing = tableId
        ? await tx.diningTable.findUniqueOrThrow({ where: { id: tableId } })
        : null;
      const others = await tx.diningTable.findMany({
        where: { area, ...(tableId ? { id: { not: tableId } } : {}) },
      });

      let x =
        body.x === undefined
          ? existing?.area === area
            ? existing.x
            : undefined
          : Number(body.x);
      let y =
        body.y === undefined
          ? existing?.area === area
            ? existing.y
            : undefined
          : Number(body.y);

      if (x === undefined || y === undefined) {
        let pos = 0;
        while (
          others.some(
            (t) => t.x === pos % floor.columns && t.y === Math.floor(pos / floor.columns),
          )
        ) {
          pos++;
        }
        x = pos % floor.columns;
        y = Math.floor(pos / floor.columns);
      }

      if (
        !Number.isInteger(x) ||
        !Number.isInteger(y) ||
        x < 0 ||
        x >= floor.columns ||
        y < 0 ||
        y >= floor.rows
      ) {
        throw new BadRequestException('Vị trí ngoài sơ đồ');
      }
      if (others.some((t) => t.x === x && t.y === y)) {
        throw new ConflictException('Vị trí đã có bàn');
      }

      const data = { name, area, status, x, y };
      return tableId
        ? tx.diningTable.update({ where: { id: asUuid(tableId) }, data })
        : tx.diningTable.create({ data });
    });
  }

  /** Xác nhận các dòng món nháp và kiểm tra tồn FEFO cửa hàng */
  private async confirmLines(
    tx: Prisma.TransactionClient,
    sale: LoadedSale,
    employeeId: string,
  ): Promise<LoadedSale> {
    if (!['DRAFT', 'CONFIRMED'].includes(sale.status) || sale.payment) {
      throw new ConflictException('Đơn đã đóng');
    }
    if (sale.exports.some((e) => ['PENDING', 'APPROVED'].includes(e.status))) {
      throw new ConflictException(
        'Đơn đang dùng chứng từ xuất bán cũ; dùng đơn mới cho luồng cửa hàng',
      );
    }

    const draft = sale.lines.filter((l) => !l.sentAt);
    if (!draft.length) {
      return sale;
    }
    if (draft.some((l) => l.product.status !== 'ACTIVE')) {
      throw new ConflictException('Có món đã ngừng bán; bỏ món này khỏi phần đang chọn');
    }

    const nextBatch = Math.max(0, ...sale.lines.map((l) => l.batch || 0)) + 1;
    await tx.saleLine.updateMany({
      where: { saleId: sale.id, sentAt: null },
      data: { sentAt: new Date(), batch: nextBatch, sentById: employeeId },
    });
    await tx.sale.update({
      where: { id: sale.id },
      data: { status: 'CONFIRMED' },
    });

    for (const productId of new Set(draft.map((l) => l.productId))) {
      const availability = await productAvailability(tx, productId);
      const insufficient = draft.some((line) => {
        if (line.productId !== productId) return false;
        const alloc = availability.allocations.find((a) => a.lineId === line.id);
        return !alloc || alloc.missing.gt(0);
      });
      if (insufficient) {
        const productName = draft.find((l) => l.productId === productId)!.productName;
        throw new ConflictException(
          'Cửa hàng không đủ ' +
            productName +
            '. Đơn chưa được thay đổi; giảm số lượng hoặc chọn món khác',
        );
      }
    }

    return tx.sale.update({
      where: { id: sale.id },
      data: { version: { increment: 1 } },
      include: saleInclude,
    });
  }

  /** Gửi xác nhận các dòng món nháp của hóa đơn */
  async send(saleId: string, input: unknown, user: AdminUser) {
    // [REALTIME-SYNC]: Ghi xuống CSDL và đồng bộ lại dữ liệu mới nhất ngay lập tức
    const body = asObject(input);

    // [QUERY-DB]: Giao dịch xác nhận dòng món nháp, cập nhật khách/khuyến mãi và kiểm tra tồn
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(8112028)::text`;

      const sale = await tx.sale.findUniqueOrThrow({
        where: { id: asUuid(saleId, 'Hóa đơn') },
        include: saleInclude,
      });
      if (body.version !== sale.version) {
        throw new ConflictException('Đơn đã thay đổi; tải lại trước khi xác nhận món');
      }

      const employee = await tx.employee.findUnique({ where: { accountId: user.id } });
      if (!employee || employee.status !== 'ACTIVE') {
        throw new ForbiddenException('Cần liên kết người sử dụng đang hoạt động');
      }

      const pricing = await this.resolveMemberAndDiscount(
        tx,
        body,
        sale,
        sale.lines,
        false,
      );

      const updatedMeta = await tx.sale.update({
        where: { id: sale.id },
        data: {
          customerId: pricing.customerId,
          promotionId: pricing.promotionId,
          voucherCode: pricing.voucherCode,
          subtotalAmount: pricing.subtotalAmount,
          discountAmount: pricing.discountAmount,
        },
        include: saleInclude,
      });

      return serializeSale(await this.confirmLines(tx, updatedMeta, employee.id));
    });
  }

  /** Hủy đơn hoặc thu tiền đóng đơn (trừ tồn FEFO, thu số tiền ròng sau giảm giá và cộng usedCount) */
  async action(saleId: string, action: 'cancel' | 'pay', input: unknown, user: AdminUser) {
    // [REALTIME-SYNC]: Ghi xuống CSDL và đồng bộ lại dữ liệu mới nhất ngay lập tức
    // [QUERY-DB]: Giao dịch thanh toán hoặc hủy đơn, ghi nhận Payment ròng và tăng Promotion.usedCount
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(8112028)::text`;

      const sale = await tx.sale.findUniqueOrThrow({
        where: { id: asUuid(saleId, 'Hóa đơn') },
        include: saleInclude,
      });
      const employee = await tx.employee.findUnique({ where: { accountId: user.id } });
      if (!employee || employee.status !== 'ACTIVE') {
        throw new ForbiddenException('Cần liên kết người sử dụng đang hoạt động');
      }

      // Nhánh 1: Hủy đơn (action === 'cancel') — ghi nhận lịch sử giảm về 0 cho mọi dòng món, hủy yêu cầu bổ sung và chuyển trạng thái CANCELLED
      if (action === 'cancel') {
        const body = asObject(input);
        if (
          typeof body.reason !== 'string' ||
          !body.reason.trim() ||
          body.reason.length > 500 ||
          body.version !== sale.version
        ) {
          throw new ConflictException('Cần lý do hủy và phiên bản đơn hiện tại');
        }
        const reason = body.reason.trim();

        if (
          sale.lines.some((l) =>
            l.replenishments.some(
              (r) =>
                r.status === 'LINKED' &&
                r.productionOrder &&
                !['CANCELLED', 'COMPLETED'].includes(r.productionOrder.status),
            ),
          )
        ) {
          throw new ConflictException(
            'Cần xử lý yêu cầu/lệnh bổ sung đang chạy trước khi hủy đơn',
          );
        }
        if (
          !['DRAFT', 'CONFIRMED'].includes(sale.status) ||
          sale.payment ||
          sale.exports.some((e) => ['PENDING', 'APPROVED'].includes(e.status))
        ) {
          throw new ConflictException(
            'Chỉ hủy đơn chưa thanh toán và không có phiếu xuất chờ duyệt/đã xuất',
          );
        }

        await tx.replenishmentRequest.updateMany({
          where: { saleLine: { saleId: sale.id }, status: 'PENDING' },
          data: { status: 'CANCELLED', note: 'Hủy đơn: ' + reason },
        });

        for (const line of sale.lines.filter((l) => l.quantity.gt(0))) {
          await tx.saleLineChange.create({
            data: {
              saleLineId: line.id,
              previousQuantity: line.quantity,
              quantity: line.quantity,
              reason,
              changedById: employee.id,
            },
          });
          await tx.saleLine.update({
            where: { id: line.id },
            data: { quantity: 0 },
          });
        }

        const cancelled = await tx.sale.update({
          where: { id: sale.id },
          data: {
            status: 'CANCELLED',
            subtotalAmount: 0,
            discountAmount: 0,
            closedAt: new Date(),
            closedById: employee.id,
            version: { increment: 1 },
          },
          include: saleInclude,
        });
        return serializeSale(cancelled);
      }

      // Nhánh 2: Thu tiền thanh toán (action === 'pay') — xác thực tồn FEFO, khóa dòng Promotion (FOR UPDATE), trừ sổ kho cửa hàng/lô, tăng usedCount và tạo Payment PAID
      const body = asObject(input);
      if (!['CASH', 'TRANSFER'].includes(String(body.method))) {
        throw new BadRequestException('Chọn tiền mặt hoặc chuyển khoản');
      }
      if (sale.status !== 'CONFIRMED' || sale.payment) {
        throw new ConflictException('Đơn phải đã xác nhận và chưa thanh toán');
      }
      if (sale.lines.some((l) => !l.sentAt)) {
        throw new ConflictException('Còn món chưa xác nhận, cần xử lý trước thanh toán');
      }
      if (body.version !== sale.version) {
        throw new ConflictException('Hóa đơn đã thay đổi, kiểm tra lại trước khi thu tiền');
      }
      if (calcSubtotal(sale.lines).lte(0)) {
        throw new BadRequestException('Đơn không còn món tính tiền; hãy đóng đơn không tính tiền');
      }
      if (sale.exports.some((e) => e.status === 'PENDING')) {
        throw new ConflictException('Xử lý phiếu xuất cũ đang chờ trước khi đóng đơn');
      }
      if (sale.exports.some((e) => e.status === 'APPROVED')) {
        throw new ConflictException(
          'Đơn thuộc luồng xuất bán cũ. Không chuyển sang tồn cửa hàng tự động; dùng đơn mới để kiểm thử luồng mới',
        );
      }

      // Bước 2.1: Gọi productAvailability (từ product-availability.ts) cho từng món để xác nhận tồn cửa hàng FEFO đủ cho toàn bộ dòng đơn
      const byProduct = new Map<string, Awaited<ReturnType<typeof productAvailability>>>();
      for (const productId of new Set(sale.lines.map((l) => l.productId))) {
        const availability = await productAvailability(tx, productId);
        byProduct.set(productId, availability);
        const shortage = sale.lines.some((line) => {
          if (line.productId !== productId || !line.quantity.gt(0)) return false;
          const alloc = availability.allocations.find((a) => a.lineId === line.id);
          return !alloc || alloc.missing.gt(0);
        });
        if (shortage) {
          throw new ConflictException(
            'Tồn cửa hàng không đủ cho đơn; đối chiếu trước khi thanh toán',
          );
        }
      }

      // Bước 2.2: Khóa bản ghi khuyến mãi (SELECT ... FOR UPDATE) và gọi resolveMemberAndDiscount tính lại số tiền thực thu ròng (netAmount)
      if (sale.promotionId) {
        await tx.$queryRaw`SELECT "id" FROM "Promotion" WHERE "id" = ${sale.promotionId}::uuid FOR UPDATE`;
      }
      const pricing = await this.resolveMemberAndDiscount(
        tx,
        {},
        sale,
        sale.lines,
        true,
      );
      const netAmount = Prisma.Decimal.max(
        0,
        pricing.subtotalAmount.minus(pricing.discountAmount),
      ).toDecimalPlaces(2);
      if (!netAmount.eq(serializeSale(sale).total)) {
        throw new ConflictException('Số tiền thanh toán đã thay đổi. Kiểm tra mã khuyến mãi và lưu lại đơn trước khi thu tiền.');
      }

      // Bước 2.3: Ghi sổ trừ tồn cửa hàng (StoreMovement loại SALE) và trừ từng lô theo phân bổ FEFO (ProductLotMovement tại STORE)
      for (const line of sale.lines.filter((l) => l.quantity.gt(0))) {
        await tx.storeMovement.create({
          data: {
            productId: line.productId,
            quantity: line.quantity,
            movementType: 'SALE',
            saleLineId: line.id,
          },
        });
        const allocation = byProduct
          .get(line.productId)!
          .allocations.find((a) => a.lineId === line.id)!;
        await tx.productLotMovement.createMany({
          data: allocation.lots.map((lot) => ({
            lotId: lot.lotId,
            location: 'STORE',
            quantity: lot.quantity.negated(),
            saleLineId: line.id,
          })),
        });
      }

      // Bước 2.4: Tăng số lượt đã sử dụng (usedCount) của khuyến mãi/voucher (nếu có), tạo bản ghi Payment PAID và đóng hóa đơn sang COMPLETED
      if (pricing.promotionId) {
        await tx.promotion.update({
          where: { id: pricing.promotionId },
          data: { usedCount: { increment: 1 } },
        });
      }

      await tx.payment.create({
        data: {
          saleId: sale.id,
          amount: netAmount,
          receivedById: employee.id,
          method: String(body.method),
          status: 'PAID',
          paidAt: new Date(),
        },
      });

      const paidSale = await tx.sale.update({
        where: { id: sale.id },
        data: {
          status: 'COMPLETED',
          customerId: pricing.customerId,
          promotionId: pricing.promotionId,
          voucherCode: pricing.voucherCode,
          subtotalAmount: pricing.subtotalAmount,
          discountAmount: pricing.discountAmount,
          closedAt: new Date(),
          closedById: employee.id,
          version: { increment: 1 },
        },
        include: saleInclude,
      });

      return serializeSale(paidSale);
    });
  }
}
