/**
 * FILE: prisma-exception.filter.ts
 * VAI TRÒ: Bộ lọc bắt lỗi toàn cục của Prisma ORM và chuyển đổi mã lỗi DB (P2002, P2003, P2025, P2034) sang thông báo tiếng Việt thân thiện.
 * LUỒNG NGHIỆP VỤ: Đăng ký global trong main.ts để xử lý lỗi thống nhất cho tất cả API backend.
 */
import { ArgumentsHost, Catch, ExceptionFilter } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaExceptionFilter implements ExceptionFilter {
  // Bắt lỗi PrismaClientKnownRequestError và trả về HTTP status + thông báo tiếng Việt tương ứng
  catch(error: Prisma.PrismaClientKnownRequestError, host: ArgumentsHost) {
    const errors: Record<string, [number, string]> = {
      P2002: [409, 'Tên đăng nhập, mã, email hoặc liên kết đã tồn tại'],
      P2003: [409, 'Dữ liệu đã được sử dụng trong nghiệp vụ, không thể xóa'],
      P2025: [404, 'Không tìm thấy bản ghi'],
      P2034: [409, 'Dữ liệu vừa thay đổi, vui lòng tải lại'],
    };
    const [statusCode, message] = errors[error.code] ?? [500, 'Không thể thực hiện thao tác dữ liệu'];
    host.switchToHttp().getResponse().status(statusCode).json({ statusCode, message });
  }
}
