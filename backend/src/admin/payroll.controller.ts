/**
 * FILE: payroll.controller.ts
 * VAI TRÒ: Định nghĩa API quản lý bảng lương nhân viên theo tháng (/api/admin/payrolls).
 * LUỒNG NGHIỆP VỤ: Hỗ trợ xem danh sách, lập bảng lương tự động, cập nhật chi tiết, chốt bảng lương (finalize) và xóa bản nháp; gọi PayrollService.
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
import { PayrollService } from './payroll.service.js';

@UseGuards(AdminAuthGuard)
@AdminWorkspaceAccess()
@Controller('api/admin/payrolls')
export class PayrollController {
  constructor(private readonly payrolls: PayrollService) {}

  // GET /api/admin/payrolls: Lấy danh sách toàn bộ bảng lương kèm các dòng lương nhân viên
  @Get()
  list(@CurrentAdmin() user: AdminUser) {
    return this.payrolls.list(user);
  }

  // POST /api/admin/payrolls/generate: Tạo bảng lương nháp theo tháng/năm và tự tính thưởng doanh số
  @Post('generate')
  generate(@Body() body: unknown, @CurrentAdmin() user: AdminUser) {
    return this.payrolls.generate(body, user);
  }

  // PUT /api/admin/payrolls/:id: Cập nhật lương cơ bản, phụ cấp, thưởng, khấu trừ trên bảng lương nháp
  @Put(':id')
  update(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentAdmin() user: AdminUser,
  ) {
    return this.payrolls.update(id, body, user);
  }

  // POST /api/admin/payrolls/:id/finalize: Chốt bảng lương chính thức (không cho sửa/xóa sau khi chốt)
  @Post(':id/finalize')
  finalize(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentAdmin() user: AdminUser,
  ) {
    return this.payrolls.finalize(id, user, body);
  }

  // DELETE /api/admin/payrolls/:id: Xóa bảng lương đang ở trạng thái nháp (DRAFT)
  @Delete(':id')
  remove(@Param('id') id: string, @CurrentAdmin() user: AdminUser) {
    return this.payrolls.remove(id, user);
  }
}
