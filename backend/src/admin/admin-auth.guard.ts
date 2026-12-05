/**
 * FILE: admin-auth.guard.ts
 * VAI TRÒ: Guard xác thực Bearer Token cho các API cổng Quản trị (/api/admin/*) kèm decorator lấy thông tin user/token hiện tại.
 * LUỒNG NGHIỆP VỤ: Gọi AdminAuthService.authenticate() và kiểm tra quyền truy cập Admin Workspace qua metadata @AdminWorkspaceAccess().
 */
import { CanActivate, createParamDecorator, ExecutionContext, ForbiddenException, Injectable, SetMetadata, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AdminAuthService, type AdminUser } from './admin-auth.service.js';
import { canUseAdminWorkspace } from './admin-workspace-access.js';

const workspaceAccess = Symbol('admin-workspace-access');
// Decorator đánh dấu route cho phép nhân sự có quyền payroll/customer (không nhất thiết full admin *) truy cập
export const AdminWorkspaceAccess = () => SetMetadata(workspaceAccess, true);

@Injectable()
export class AdminAuthGuard implements CanActivate {
  constructor(private readonly auth: AdminAuthService, private readonly reflector: Reflector) {}
  // Kiểm tra Bearer Token, xác thực phiên và kiểm tra quyền truy cập Admin Workspace
  async canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest();
    const header = String(req.headers.authorization || '');
    if (!/^Bearer [0-9a-f]{64}$/.test(header)) throw new UnauthorizedException('Vui lòng đăng nhập Admin');
    req.adminToken = header.slice(7);
    const workspace = this.reflector.getAllAndOverride<boolean>(workspaceAccess, [
      context.getHandler(),
      context.getClass(),
    ]);
    req.admin = await this.auth.authenticate(req.adminToken, !workspace);
    if (workspace && !canUseAdminWorkspace(req.admin.permissions)) {
      throw new ForbiddenException('Tài khoản không có quyền vào web Quản trị');
    }
    return true;
  }
}
// Decorator trích xuất thông tin người dùng quản trị từ request sau khi qua AdminAuthGuard
export const CurrentAdmin = createParamDecorator((_: unknown, ctx: ExecutionContext): AdminUser => ctx.switchToHttp().getRequest().admin);
// Decorator trích xuất chuỗi Bearer Token hiện tại từ request
export const AdminToken = createParamDecorator((_: unknown, ctx: ExecutionContext): string => ctx.switchToHttp().getRequest().adminToken);
