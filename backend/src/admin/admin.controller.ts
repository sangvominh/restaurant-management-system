/**
 * FILE: admin.controller.ts
 * VAI TRÒ: Định nghĩa API quản trị hệ thống (/api/admin) gồm tài khoản, vai trò, mẫu vai trò, danh mục quyền và hồ sơ nhân viên.
 * LUỒNG NGHIỆP VỤ: Bảo vệ toàn bộ bằng AdminAuthGuard; điều phối sang AdminService và RoleTemplateService.
 */
import { Body, Controller, Delete, Get, Param, Post, Put, UseGuards } from '@nestjs/common';
import { RoleTemplateService } from './role-template.service.js';
import { AdminService } from './admin.service.js';
import { AdminAuthGuard, CurrentAdmin } from './admin-auth.guard.js';
import type { AdminUser } from './admin-auth.service.js';

@UseGuards(AdminAuthGuard)
@Controller('api/admin')
export class AdminController {
  constructor(private readonly service: AdminService, private readonly templates: RoleTemplateService) {}
  // --- Quản lý tài khoản đăng nhập ---
  @Get('accounts') accounts() { return this.service.accounts(); }
  @Post('accounts') createAccount(@Body() b: unknown) { return this.service.saveAccount(b); }
  @Put('accounts/:id') updateAccount(@Param('id') id: string, @Body() b: unknown, @CurrentAdmin() user: AdminUser) { return this.service.saveAccount(b, id, user.id); }
  @Delete('accounts/:id') deleteAccount(@Param('id') id: string, @CurrentAdmin() user: AdminUser) { return this.service.deleteAccount(id, user.id); }
  // --- Quản lý vai trò và gán quyền RBAC ---
  @Get('roles') roles() { return this.service.roles(); }
  @Post('roles') createRole(@Body() b: unknown) { return this.service.saveRole(b); }
  @Put('roles/:id') updateRole(@Param('id') id: string, @Body() b: unknown) { return this.service.saveRole(b, id); }
  @Delete('roles/:id') deleteRole(@Param('id') id: string) { return this.service.deleteRole(id); }
  // --- Quản lý mẫu vai trò gợi ý (Role Presets) ---
  @Get('role-presets') presets() { return this.templates.list(); }
  @Put('role-presets/:id') savePreset(@Param('id') id: string, @Body() b: unknown) { return this.templates.save(id, b); }
  @Delete('role-presets/:id') resetPreset(@Param('id') id: string) { return this.templates.reset(id); }
  // --- Danh mục mã quyền hệ thống ---
  @Get('permissions') permissions() { return this.service.permissions(); }
  // --- Quản lý hồ sơ người sử dụng / nhân viên ---
  @Get('employees') employees() { return this.service.employees(); }
  @Post('employees') createEmployee(@Body() b: unknown) { return this.service.saveEmployee(b); }
  @Put('employees/:id') updateEmployee(@Param('id') id: string, @Body() b: unknown, @CurrentAdmin() user: AdminUser) { return this.service.saveEmployee(b, id, user.id); }
  @Delete('employees/:id') deleteEmployee(@Param('id') id: string) { return this.service.deleteEmployee(id); }
}
