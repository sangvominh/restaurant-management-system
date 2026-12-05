/**
 * FILE: promotions.controller.ts
 * VAI TRÒ: Định nghĩa API quản lý chương trình khuyến mãi & mã voucher (/api/restaurant/promotions) và tra cứu ưu đãi khả dụng cho POS.
 * LUỒNG NGHIỆP VỤ: Bảo vệ bằng CatalogGuard + kiểm tra quyền; điều phối sang PromotionsService.
 */
import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import type { AdminUser } from '../admin/admin-auth.service.js';
import { CatalogGuard } from '../catalog/catalog.guard.js';
import { PromotionsService } from './promotions.service.js';

type AuthedRequest = Request & { catalogUser: AdminUser; catalogToken: string };

const VIEW_RIGHTS = ['promotion:manage', 'sale:create', 'sale:view', 'product:price'];
const MANAGE_RIGHTS = ['promotion:manage', 'product:price'];

function ensureAllowed(req: AuthedRequest, allowedCodes: string[]) {
  const perms = req.catalogUser.permissions;
  if (!perms.includes('*') && !allowedCodes.some((code) => perms.includes(code))) {
    throw new ForbiddenException('Tài khoản chưa được cấp quyền thao tác khuyến mãi');
  }
}

@Controller('api/restaurant/promotions')
@UseGuards(CatalogGuard)
export class PromotionsController {
  constructor(private readonly service: PromotionsService) {}

  // GET /api/restaurant/promotions: Danh sách tất cả chương trình khuyến mãi/voucher kèm thống kê hóa đơn đã áp dụng
  @Get()
  list(@Req() req: AuthedRequest) {
    ensureAllowed(req, MANAGE_RIGHTS);
    return this.service.list();
  }

  // GET /api/restaurant/promotions/available: Danh sách ưu đãi đang còn hiệu lực cho POS/Khách (lọc ẩn voucher khách đã dùng)
  @Get('available')
  available(
    @Query('customerId') customerId: string | undefined,
    @Query('includeUsage') includeUsage: string | undefined,
    @Query('saleId') saleId: string | undefined,
    @Req() req: AuthedRequest,
  ) {
    ensureAllowed(req, VIEW_RIGHTS);
    return this.service.listAvailable(customerId, includeUsage === '1', saleId);
  }

  // POST /api/restaurant/promotions: Tạo mới một chương trình khuyến mãi hoặc mã voucher
  @Post()
  create(@Body() body: unknown, @Req() req: AuthedRequest) {
    ensureAllowed(req, MANAGE_RIGHTS);
    return this.service.create(body);
  }

  // POST /api/restaurant/promotions/batch-generate: Phát hành tự động hàng loạt mã voucher đánh số liên tiếp
  @Post('batch-generate')
  batchGenerate(@Body() body: unknown, @Req() req: AuthedRequest) {
    ensureAllowed(req, MANAGE_RIGHTS);
    return this.service.batchGenerate(body);
  }

  // POST /api/restaurant/promotions/bulk: Nhập hàng loạt khuyến mãi/voucher từ file Excel
  @Post('bulk')
  bulkImport(@Body() body: unknown, @Req() req: AuthedRequest) {
    ensureAllowed(req, MANAGE_RIGHTS);
    return this.service.bulkImport(body);
  }

  // PUT /api/restaurant/promotions/:id: Cập nhật thông tin chương trình khuyến mãi/voucher
  @Put(':id')
  update(@Param('id') id: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    ensureAllowed(req, MANAGE_RIGHTS);
    return this.service.update(id, body);
  }

  // DELETE /api/restaurant/promotions/:id: Xóa khuyến mãi chưa phát sinh hóa đơn
  @Delete(':id')
  remove(@Param('id') id: string, @Req() req: AuthedRequest) {
    ensureAllowed(req, MANAGE_RIGHTS);
    return this.service.remove(id);
  }
}
