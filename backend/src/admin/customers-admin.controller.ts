/**
 * FILE: customers-admin.controller.ts
 * VAI TRÒ: Định nghĩa API quản lý danh sách khách hàng thành viên từ cổng Quản trị (/api/admin/customers).
 * LUỒNG NGHIỆP VỤ: Cho phép xem, thêm mới, nhập hàng loạt (bulk), sửa, xóa khách hàng; gọi CustomersAdminService.
 */
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { AdminAuthGuard, AdminWorkspaceAccess, CurrentAdmin } from './admin-auth.guard.js';
import type { AdminUser } from './admin-auth.service.js';
import { CustomersAdminService } from './customers-admin.service.js';

@UseGuards(AdminAuthGuard)
@AdminWorkspaceAccess()
@Controller('api/admin/customers')
export class CustomersAdminController {
  constructor(private readonly customers: CustomersAdminService) {}

  // GET /api/admin/customers: Lấy danh sách khách hàng kèm thống kê số đơn và tổng chi tiêu
  @Get()
  list(@CurrentAdmin() user: AdminUser) {
    return this.customers.list(user);
  }

  // POST /api/admin/customers: Tạo mới một khách hàng thành viên
  @Post()
  create(@Body() body: unknown, @CurrentAdmin() user: AdminUser) {
    return this.customers.create(body, user);
  }

  // POST /api/admin/customers/bulk: Nhập danh sách nhiều khách hàng cùng lúc (import Excel/CSV)
  @Post('bulk')
  bulkImport(@Body() body: unknown, @CurrentAdmin() user: AdminUser) {
    return this.customers.bulkImport(body, user);
  }

  // PUT /api/admin/customers/:id: Cập nhật thông tin khách hàng
  @Put(':id')
  update(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentAdmin() user: AdminUser,
  ) {
    return this.customers.update(id, body, user);
  }

  // DELETE /api/admin/customers/:id: Xóa khách hàng nếu chưa phát sinh đơn hàng
  @Delete(':id')
  remove(@Param('id') id: string, @CurrentAdmin() user: AdminUser) {
    return this.customers.remove(id, user);
  }
}
