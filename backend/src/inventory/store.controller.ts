/**
 * FILE: store.controller.ts
 * VAI TRÒ: Định nghĩa API quản lý tồn cửa hàng (quầy bán), lịch sử phiếu chuyển từ kho và phiếu hoàn trả/hao hụt thành phẩm tại cửa hàng.
 * LUỒNG NGHIỆP VỤ: Dùng chung cho cả cổng Kho (/api/warehouse/store) và cổng Nhà hàng (/api/restaurant/store); gọi StoreService.
 */
import { Body, Controller, ForbiddenException, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import type { AdminUser } from '../admin/admin-auth.service.js';
import { CatalogGuard } from '../catalog/catalog.guard.js';
import { StoreService } from './store.service.js';
type R = Request & { catalogUser: AdminUser };
@Controller(['api/warehouse/store', 'api/restaurant/store'])
@UseGuards(CatalogGuard)
export class StoreController {
  constructor(private readonly service: StoreService) {}
  private allow(r: R, ...codes: string[]) { if (!r.catalogUser.permissions.includes('*') && !codes.some(c => r.catalogUser.permissions.includes(c))) throw new ForbiddenException('Chưa có quyền chức năng này'); }
  // GET .../dispatches: Xem danh sách phiếu chuyển thành phẩm từ kho sang cửa hàng
  @Get('dispatches') dispatches(@Req() r: R) { this.allow(r, 'store:manage'); return this.service.list(); }
  // GET .../stock: Xem tồn kho và tồn cửa hàng theo từng thành phẩm kèm chi tiết lô
  @Get('stock') stock(@Req() r: R) { this.allow(r, 'inventory:view', 'sale:view', 'store:manage', 'report:stock'); return this.service.stock(); }
  // GET .../adjustments: Danh sách phiếu đề nghị hoàn về kho hoặc báo hao hụt tại cửa hàng
  @Get('adjustments') list(@Req() r: R) { this.allow(r, 'store:manage', 'export:approve'); return this.service.adjustments(); }
  // POST .../adjustments: Lập đề nghị hoàn hàng về kho hoặc báo hao hụt tại cửa hàng
  @Post('adjustments') create(@Body() b: unknown, @Req() r: R) { this.allow(r, 'store:manage'); return this.service.adjust(b, r.catalogUser); }
  // POST .../adjustments/:id/:action: Thủ kho duyệt (approve) hoặc từ chối (reject) phiếu hoàn/hao hụt của cửa hàng
  @Post('adjustments/:id/:action') review(@Param('id') id: string, @Param('action') action: string, @Req() r: R) { this.allow(r, 'export:approve'); if (!['approve', 'reject'].includes(action)) throw new ForbiddenException('Thao tác không hợp lệ'); return this.service.reviewAdjustment(id, action === 'approve', r.catalogUser); }
}
