/**
 * FILE: customer-auth.guard.ts
 * VAI TRÒ: Guard xác thực Bearer Token cho các API riêng của khách hàng thành viên (/api/customer/*).
 * LUỒNG NGHIỆP VỤ: Gọi CustomerAuthService.authenticate() để kiểm tra phiên đăng nhập và gắn customerUser vào request.
 */
import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { CustomerAuthService } from './customer-auth.service.js';

@Injectable()
export class CustomerAuthGuard implements CanActivate {
  constructor(private readonly auth: CustomerAuthService) {}

  // Xác thực Bearer Token 64 ký tự hex của khách hàng và nạp hồ sơ vào request
  async canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest();
    const header = String(req.headers.authorization || '');
    if (!/^Bearer [0-9a-f]{64}$/.test(header)) {
      throw new UnauthorizedException('Vui lòng đăng nhập');
    }
    req.customerToken = header.slice(7);
    req.customerUser = await this.auth.authenticate(req.customerToken);
    return true;
  }
}
