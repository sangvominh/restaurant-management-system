/**
 * FILE: catalog.guard.ts
 * VAI TRÒ: Guard xác thực Bearer Token cho toàn bộ API vận hành kho, danh mục, chế biến và bán hàng nội bộ.
 * LUỒNG NGHIỆP VỤ: Kiểm tra header Authorization rồi gọi AdminAuthService.authenticate() để gắn thông tin nhân viên (catalogUser) vào request.
 */
import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { AdminAuthService } from '../admin/admin-auth.service.js';
@Injectable()
export class CatalogGuard implements CanActivate {
  constructor(private readonly auth: AdminAuthService) {}
  // Kiểm tra định dạng Bearer Token (64 ký tự hex) và xác thực phiên đăng nhập nội bộ
  async canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest();
    const header = String(req.headers.authorization || '');
    if (!/^Bearer [0-9a-f]{64}$/.test(header)) throw new UnauthorizedException('Vui lòng đăng nhập');
    req.catalogToken = header.slice(7);
    req.catalogUser = await this.auth.authenticate(req.catalogToken, false);
    return true;
  }
}
