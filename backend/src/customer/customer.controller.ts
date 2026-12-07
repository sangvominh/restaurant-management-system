/**
 * FILE: customer.controller.ts
 * VAI TRÒ: Định nghĩa 3 nhóm API: Công khai cho khách đặt món (/api/public), Tài khoản khách (/api/customer) và Duyệt đơn khách phía nhà hàng (/api/restaurant/customer-orders).
 * LUỒNG NGHIỆP VỤ: Điều phối sang CustomerService và CustomerAuthService; dùng CustomerAuthGuard cho khách và CatalogGuard cho nhân viên.
 */
import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Headers,
  Param,
  Post,
  Put,
  Query,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request } from 'express';
import type { AdminUser } from '../admin/admin-auth.service.js';
import { CatalogGuard } from '../catalog/catalog.guard.js';
import { CustomerAuthGuard } from './customer-auth.guard.js';
import { CustomerAuthService, type CustomerUser } from './customer-auth.service.js';
import { CustomerService } from './customer.service.js';

type CustomerReq = Request & { customerUser: CustomerUser; customerToken: string };
type StaffReq = Request & { catalogUser: AdminUser; catalogToken: string };

function allowStaff(req: StaffReq, codes: string[]) {
  if (
    !req.catalogUser.permissions.includes('*') &&
    !codes.some(code => req.catalogUser.permissions.includes(code))
  ) {
    throw new ForbiddenException('Chưa có quyền thực hiện thao tác bán hàng');
  }
}

/** API công khai cho Customer Web/PWA & React Native App */
@Controller('api/public')
export class PublicController {
  constructor(
    private readonly customerService: CustomerService,
    private readonly customerAuth: CustomerAuthService,
  ) {}

  // GET /api/public/categories: Danh sách danh mục món ăn đang mở bán
  @Get('categories')
  categories() {
    return this.customerService.listCategories();
  }

  // GET /api/public/products: Danh sách món ăn kèm tồn khả dụng (hỗ trợ lọc theo danh mục và từ khóa q)
  @Get('products')
  products(@Query('categoryId') categoryId?: string, @Query('q') q?: string) {
    return this.customerService.listProducts({ categoryId, q });
  }

  // GET /api/public/products/:id: Chi tiết một món ăn kèm số lượng còn bán được
  @Get('products/:id')
  product(@Param('id') id: string) {
    return this.customerService.getProduct(id);
  }

  // GET /api/public/tables/:code: Tra cứu bàn ăn theo mã/tên (khi khách quét QR tại bàn)
  @Get('tables/:code')
  table(@Param('code') code: string) {
    return this.customerService.lookupTable(code);
  }

  // POST /api/public/orders: Khách gửi đơn đặt món (hỗ trợ cả khách vãng lai và thành viên đăng nhập)
  @Post('orders')
  async createOrder(@Body() body: unknown, @Headers('authorization') authHeader?: string) {
    const customer = await this.customerAuth.tryAuthenticate(authHeader);
    return this.customerService.createOrder(body, customer);
  }

  // GET /api/public/promotions: Danh sách ưu đãi/voucher khả dụng cho khách
  @Get('promotions')
  async promotions(@Headers('authorization') authHeader?: string) {
    return this.customerService.listPromotions(await this.customerAuth.tryAuthenticate(authHeader));
  }

  // POST /api/public/orders/quote: Tính thử tạm tính, giảm giá voucher và tổng tiền thanh toán trước khi đặt
  @Post('orders/quote')
  async quote(@Body() body: unknown, @Headers('authorization') authHeader?: string) {
    return this.customerService.quoteOrder(body, await this.customerAuth.tryAuthenticate(authHeader));
  }

  // GET /api/public/orders/:code: Tra cứu trạng thái đơn đặt món theo mã KH-...
  @Get('orders/:code')
  order(@Param('code') code: string) {
    return this.customerService.getOrderByCode(code);
  }
}

/** API tài khoản khách hàng & lịch sử đơn */
@Controller('api/customer')
export class CustomerAccountController {
  constructor(
    private readonly auth: CustomerAuthService,
    private readonly customerService: CustomerService,
  ) {}

  @Post('auth/register')
  register(@Body() body: unknown) {
    return this.auth.register(body);
  }

  @Post('auth/login')
  @HttpCode(200)
  login(@Body() body: unknown) {
    return this.auth.login(body);
  }

  @Get('auth/me')
  @UseGuards(CustomerAuthGuard)
  me(@Req() req: CustomerReq) {
    return req.customerUser;
  }

  @Put('profile')
  @UseGuards(CustomerAuthGuard)
  profile(@Req() req: CustomerReq, @Body() body: unknown) {
    return this.auth.updateProfile(req.customerUser.id, body);
  }

  @Post('auth/logout')
  @HttpCode(200)
  @UseGuards(CustomerAuthGuard)
  logout(@Req() req: CustomerReq) {
    return this.auth.logout(req.customerToken);
  }

  @Get('orders')
  @UseGuards(CustomerAuthGuard)
  orders(@Req() req: CustomerReq) {
    return this.customerService.listCustomerOrders(req.customerUser.id);
  }
}

/** API phía nhà hàng (web-restaurant) để duyệt đơn khách & cập nhật thông tin món */
@Controller('api/restaurant')
@UseGuards(CatalogGuard)
export class RestaurantCustomerOrderController {
  constructor(private readonly customerService: CustomerService) {}

  // GET /api/restaurant/customer-orders: Danh sách đơn khách gửi về nhà hàng (ưu tiên PENDING lên đầu)
  @Get('customer-orders')
  list(@Query('status') status: string | undefined, @Req() req: StaffReq) {
    allowStaff(req, ['sale:view', 'sale:create', 'payment:create', 'dining:manage']);
    return this.customerService.listRestaurantOrders(status);
  }

  // POST /api/restaurant/customer-orders/:id/approve: Phục vụ duyệt đơn khách -> tạo/gộp hóa đơn Sale và giữ tồn
  @Post('customer-orders/:id/approve')
  @HttpCode(200)
  approve(@Param('id') id: string, @Req() req: StaffReq) {
    allowStaff(req, ['sale:create']);
    return this.customerService.approveOrder(id, req.catalogUser);
  }

  // POST /api/restaurant/customer-orders/:id/reject: Phục vụ từ chối đơn khách kèm lý do hiển thị cho khách
  @Post('customer-orders/:id/reject')
  @HttpCode(200)
  reject(@Param('id') id: string, @Body() body: unknown, @Req() req: StaffReq) {
    allowStaff(req, ['sale:create']);
    return this.customerService.rejectOrder(id, body, req.catalogUser);
  }

  // PUT /api/restaurant/products/:id/menu-info: Cập nhật mô tả món ăn và ảnh minh họa hiển thị trên thực đơn khách
  @Put('products/:id/menu-info')
  updateMenuInfo(@Param('id') id: string, @Body() body: unknown, @Req() req: StaffReq) {
    allowStaff(req, ['product:price']);
    return this.customerService.updateProductMenuInfo(id, body);
  }

  // POST /api/restaurant/products/:id/image: Tải tệp ảnh món ăn lên server và gắn vào thực đơn khách
  @Post('products/:id/image')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  uploadProductImage(
    @Param('id') id: string,
    @UploadedFile() file: { mimetype?: string; size?: number; buffer?: Buffer } | undefined,
    @Req() req: StaffReq,
  ) {
    allowStaff(req, ['product:price']);
    return this.customerService.uploadProductImage(id, file);
  }
}
