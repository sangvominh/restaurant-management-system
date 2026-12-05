/**
 * FILE: catalog.controller.ts
 * VAI TRÒ: Định nghĩa API đăng nhập cổng Kho/Bán hàng (/api/warehouse/auth) và CRUD danh mục dùng chung (/api/warehouse/catalog).
 * LUỒNG NGHIỆP VỤ: Quản lý 5 nhóm danh mục (đơn vị tính, phân loại, nguyên liệu, nhà cung cấp, thành phẩm); gọi AdminAuthService và CatalogService.
 */
import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Req, UseGuards, ForbiddenException } from '@nestjs/common';
import type { Request } from 'express';
import { AdminAuthService, type AdminUser } from '../admin/admin-auth.service.js';
import { CatalogGuard } from './catalog.guard.js';
import { CatalogService, kind, type CatalogKind } from './catalog.service.js';
type CatalogRequest = Request & { catalogUser: AdminUser; catalogToken: string };
// Bảng ánh xạ các mã quyền được phép xem từng loại danh mục
const readRights: Record<CatalogKind, string[]> = {
  units: ['catalog:manage', 'inventory:view', 'product:manage', 'production:perform'],
  categories: ['catalog:manage', 'inventory:view', 'product:manage', 'production:perform'],
  materials: ['catalog:manage', 'inventory:view', 'production:perform'],
  suppliers: ['catalog:manage', 'receipt:create'],
  products: ['catalog:manage', 'inventory:view', 'product:manage', 'production:perform', 'sale:view'],
};
// Controller xác thực tài khoản nhân viên trên cổng vận hành Kho & Nhà hàng
@Controller('api/warehouse/auth')
export class WarehouseAuthController {
  constructor(private readonly auth: AdminAuthService) {}
  // POST /api/warehouse/auth/login: Đăng nhập nhân viên (không yêu cầu quyền quản trị hệ thống)
  @Post('login') @HttpCode(200) login(@Body() b: unknown) { return this.auth.login(b, false); }
  // GET /api/warehouse/auth/me: Lấy thông tin nhân viên và danh sách quyền hiện tại
  @Get('me') @UseGuards(CatalogGuard) me(@Req() req: CatalogRequest) { return req.catalogUser; }
  // POST /api/warehouse/auth/logout: Đăng xuất và hủy token hiện tại
  @Post('logout') @HttpCode(200) @UseGuards(CatalogGuard) logout(@Req() req: CatalogRequest) { return this.auth.logout(req.catalogToken); }
}
// Controller CRUD danh mục nền tảng (units, categories, materials, suppliers, products)
@Controller('api/warehouse/catalog')
@UseGuards(CatalogGuard)
export class CatalogController {
  constructor(private readonly service: CatalogService) {}
  // Kiểm tra nhân viên có quyền toàn phần (*) hoặc ít nhất 1 quyền trong danh sách cho phép
  private allow(user: AdminUser, codes: string[]) {
    if (!user.permissions.includes('*') && !codes.some(code => user.permissions.includes(code))) throw new ForbiddenException('Bạn chưa được cấp quyền chức năng này');
  }
  // GET /api/warehouse/catalog/:type: Lấy danh sách danh mục kèm cờ canEdit/canDelete
  @Get(':type') list(@Param('type') value: string, @Req() req: CatalogRequest) {
    const type = kind(value); this.allow(req.catalogUser, readRights[type]); return this.service.presentation(type);
  }
  // POST /api/warehouse/catalog/:type: Tạo mới bản ghi danh mục
  @Post(':type') create(@Param('type') value: string, @Body() b: unknown, @Req() req: CatalogRequest) {
    const type = kind(value); this.allow(req.catalogUser, type === 'products' ? ['catalog:manage', 'product:manage'] : ['catalog:manage']); return this.service.save(type, b);
  }
  // PUT /api/warehouse/catalog/:type/:id: Cập nhật bản ghi danh mục theo ID
  @Put(':type/:id') update(@Param('type') value: string, @Param('id') id: string, @Body() b: unknown, @Req() req: CatalogRequest) {
    const type = kind(value); this.allow(req.catalogUser, type === 'products' ? ['catalog:manage', 'product:manage'] : ['catalog:manage']); return this.service.save(type, b, id);
  }
  // DELETE /api/warehouse/catalog/:type/:id: Xóa bản ghi danh mục nếu chưa phát sinh ràng buộc
  @Delete(':type/:id') remove(@Param('type') value: string, @Param('id') id: string, @Req() req: CatalogRequest) {
    const type = kind(value); this.allow(req.catalogUser, type === 'products' ? ['catalog:manage', 'product:manage'] : ['catalog:manage']); return this.service.remove(type, id);
  }
}
