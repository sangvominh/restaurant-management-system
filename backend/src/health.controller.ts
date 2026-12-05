/**
 * FILE: health.controller.ts
 * VAI TRÒ: Cung cấp endpoint kiểm tra sức khỏe hệ thống (GET /health) xác nhận backend và PostgreSQL đang hoạt động.
 * LUỒNG NGHIỆP VỤ: Dùng cho công cụ giám sát / kiểm tra kết nối DB nhanh.
 */
import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from './prisma/prisma.service.js';

@Controller('health')
export class HealthController {
  constructor(private readonly db: PrismaService) {}

  // GET /health: Chạy truy vấn SELECT 1 tới PostgreSQL để kiểm tra kết nối DB
  @Get()
  async check() {
    try {
      // [QUERY-DB]: Ping cơ sở dữ liệu PostgreSQL
      await this.db.$queryRaw`SELECT 1`;
      return { status: 'ok', database: 'up', timestamp: new Date().toISOString() };
    } catch {
      throw new ServiceUnavailableException({
        status: 'error',
        database: 'down',
        timestamp: new Date().toISOString(),
      });
    }
  }
}
