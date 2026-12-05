/**
 * FILE: prisma.service.ts
 * VAI TRÒ: Quản lý kết nối cơ sở dữ liệu PostgreSQL thông qua Prisma ORM (dùng adapter PrismaPg).
 * LUỒNG NGHIỆP VỤ: Được inject vào toàn bộ các Service nghiệp vụ để thực hiện truy vấn DB (this.db.*).
 */
import {
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy {
  // Khởi tạo PrismaClient với chuỗi kết nối DATABASE_URL và bật log truy vấn SQL
  constructor() {
    const connectionString = process.env.DATABASE_URL;

    if (!connectionString) {
      throw new Error('Thiếu DATABASE_URL trong .env');
    }

    super({
      adapter: new PrismaPg({ connectionString }),
      log: ['query'],
    });
  }

  // Tự động mở kết nối DB khi ứng dụng NestJS khởi động
  async onModuleInit() {
    await this.$connect();
  }

  // Đóng kết nối DB an toàn khi ứng dụng tắt
  async onModuleDestroy() {
    await this.$disconnect();
  }
}
