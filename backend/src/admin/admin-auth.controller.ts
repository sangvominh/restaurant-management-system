/**
 * FILE: admin-auth.controller.ts
 * VAI TRÒ: Định nghĩa API đăng nhập, lấy thông tin phiên và đăng xuất cho cổng Quản trị hệ thống (/api/admin/auth).
 * LUỒNG NGHIỆP VỤ: Gọi AdminAuthService và bảo vệ route bằng AdminAuthGuard.
 */
import { Body, Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import { AdminAuthService, type AdminUser } from './admin-auth.service.js';
import { AdminAuthGuard, AdminToken, AdminWorkspaceAccess, CurrentAdmin } from './admin-auth.guard.js';
@AdminWorkspaceAccess()
@Controller('api/admin/auth')
export class AdminAuthController {
  constructor(private readonly auth: AdminAuthService) {}
  // POST /api/admin/auth/login: Đăng nhập vào cổng Quản trị (kiểm tra quyền Admin Workspace)
  @Post('login') @HttpCode(200) login(@Body() b: unknown) { return this.auth.login(b); }
  // GET /api/admin/auth/me: Trả về thông tin tài khoản quản trị đang đăng nhập
  @Get('me') @UseGuards(AdminAuthGuard) me(@CurrentAdmin() user: AdminUser) { return user; }
  // POST /api/admin/auth/logout: Đăng xuất và xóa token khỏi bộ nhớ phiên
  @Post('logout') @HttpCode(200) @UseGuards(AdminAuthGuard)
  logout(@AdminToken() token: string) { return this.auth.logout(token); }
}
