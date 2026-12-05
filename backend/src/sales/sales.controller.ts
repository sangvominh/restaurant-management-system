import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { AdminAuthService, type AdminUser } from '../admin/admin-auth.service.js';
import { CatalogGuard } from '../catalog/catalog.guard.js';
import { SalesReportService } from './sales-report.service.js';
import { SalesService } from './sales.service.js';

type R = Request & { catalogUser: AdminUser; catalogToken: string };

const rights = [
  'sale:view',
  'sale:create',
  'payment:create',
  'store:manage',
  'product:price',
  'dining:manage',
  'report:sales',
  'promotion:manage',
];

function allow(r: R, codes = rights) {
  if (
    !r.catalogUser.permissions.includes('*') &&
    !codes.some((code) => r.catalogUser.permissions.includes(code))
  ) {
    throw new ForbiddenException('Chưa có quyền bán hàng');
  }
}

@Controller('api/restaurant/auth')
export class RestaurantAuthController {
  constructor(private readonly auth: AdminAuthService) {}

  @Post('login')
  @HttpCode(200)
  login(@Body() body: unknown) {
    return this.auth.login(body, false, 'sales');
  }

  @Get('me')
  @UseGuards(CatalogGuard)
  me(@Req() r: R) {
    allow(r);
    return r.catalogUser;
  }

  @Post('logout')
  @HttpCode(200)
  @UseGuards(CatalogGuard)
  logout(@Req() r: R) {
    return this.auth.logout(r.catalogToken);
  }
}

@Controller('api/restaurant')
@UseGuards(CatalogGuard)
export class SalesController {
  constructor(
    private readonly service: SalesService,
    private readonly reportService: SalesReportService,
  ) {}

  @Put('areas/:name')
  updateArea(@Param('name') name: string, @Body() body: unknown, @Req() r: R) {
    allow(r, ['dining:manage']);
    return this.service.saveArea(body, name);
  }

  @Delete('areas/:name')
  deleteArea(@Param('name') name: string, @Req() r: R) {
    allow(r, ['dining:manage']);
    return this.service.deleteArea(name);
  }

  @Delete('tables/:id')
  deleteTable(@Param('id') id: string, @Req() r: R) {
    allow(r, ['dining:manage']);
    return this.service.deleteTable(id);
  }

  @Get('reports/sales')
  report(@Query() query: Record<string, string>, @Req() r: R) {
    allow(r, ['report:sales']);
    return this.reportService.getSalesReport(query, r.catalogUser.name || r.catalogUser.username);
  }

  @Put('products/:id/price')
  price(@Param('id') id: string, @Body() body: unknown, @Req() r: R) {
    allow(r, ['product:price']);
    return this.service.setPrice(id, body);
  }

  @Get('settings/products')
  settings(@Req() r: R) {
    allow(r, ['product:price']);
    return this.service.priceProducts();
  }

  @Get('products')
  products(@Req() r: R) {
    allow(r);
    return this.service.products();
  }

  @Get('customers')
  customers(@Req() r: R) {
    allow(r, ['sale:view', 'sale:create', 'payment:create']);
    return this.service.listCustomers();
  }

  @Get('customers/lookup')
  lookupCustomer(@Query('phone') phone: string | undefined, @Req() r: R) {
    allow(r, ['sale:view', 'sale:create', 'payment:create']);
    return this.service.lookupCustomer(phone);
  }

  @Post('customers')
  createCustomer(@Body() body: unknown, @Req() r: R) {
    allow(r, ['sale:create', 'payment:create']);
    return this.service.createCustomer(body);
  }

  @Post('sales/:id/change-line')
  changeLine(@Param('id') id: string, @Body() body: unknown, @Req() r: R) {
    allow(r, ['sale:create']);
    return this.service.changeLine(id, body, r.catalogUser);
  }

  @Get('areas')
  areas(@Req() r: R) {
    allow(r);
    return this.service.areas();
  }

  @Post('areas')
  area(@Body() body: unknown, @Req() r: R) {
    allow(r, ['dining:manage']);
    return this.service.saveArea(body);
  }

  @Get('tables')
  tables(@Req() r: R) {
    allow(r);
    return this.service.tables();
  }

  @Post('tables')
  createTable(@Body() body: unknown, @Req() r: R) {
    allow(r, ['dining:manage']);
    return this.service.saveTable(body);
  }

  @Put('tables/:id')
  updateTable(@Param('id') id: string, @Body() body: unknown, @Req() r: R) {
    allow(r, ['dining:manage']);
    return this.service.saveTable(body, id);
  }

  @Post('sales/:id/send')
  send(@Param('id') id: string, @Body() body: unknown, @Req() r: R) {
    allow(r, ['sale:create']);
    return this.service.send(id, body, r.catalogUser);
  }

  @Get('sales')
  list(@Query() query: Record<string, string | undefined>, @Req() r: R) {
    allow(r);
    return this.service.list(query);
  }

  @Get('sales/paged')
  listPaged(@Query() query: Record<string, string | undefined>, @Req() r: R) {
    allow(r);
    return this.service.listPaged(query);
  }

  @Get('sales/employee-options')
  employeeOptions(@Query('q') query: string | undefined, @Query('page') page: string | undefined, @Req() r: R) {
    allow(r);
    return this.service.listEmployeeOptions(query, page);
  }

  @Get('sales/:id')
  findOne(@Param('id') id: string, @Req() r: R) {
    allow(r);
    return this.service.findOne(id);
  }

  @Post('sales')
  create(@Body() body: unknown, @Req() r: R) {
    allow(r, ['sale:create']);
    return this.service.save(body, r.catalogUser);
  }

  @Put('sales/:id')
  update(@Param('id') id: string, @Body() body: unknown, @Req() r: R) {
    allow(r, ['sale:create']);
    return this.service.save(body, r.catalogUser, id);
  }

  @Post('sales/:id/confirm')
  confirm(@Param('id') id: string, @Body() body: unknown, @Req() r: R) {
    allow(r, ['sale:create']);
    return this.service.send(id, body, r.catalogUser);
  }

  @Post('sales/:id/cancel')
  cancel(@Param('id') id: string, @Body() body: unknown, @Req() r: R) {
    allow(r, ['sale:create']);
    return this.service.action(id, 'cancel', body, r.catalogUser);
  }

  @Post('sales/:id/pay')
  pay(@Param('id') id: string, @Body() body: unknown, @Req() r: R) {
    allow(r, ['payment:create']);
    return this.service.action(id, 'pay', body, r.catalogUser);
  }
}
