import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import type { AdminUser } from '../admin/admin-auth.service.js';
import { CatalogGuard } from '../catalog/catalog.guard.js';
import { PromotionsService } from './promotions.service.js';

type AuthedRequest = Request & { catalogUser: AdminUser; catalogToken: string };

const VIEW_RIGHTS = ['promotion:manage', 'sale:create', 'sale:view', 'product:price'];
const MANAGE_RIGHTS = ['promotion:manage', 'product:price'];

function ensureAllowed(req: AuthedRequest, allowedCodes: string[]) {
  const perms = req.catalogUser.permissions;
  if (!perms.includes('*') && !allowedCodes.some((code) => perms.includes(code))) {
    throw new ForbiddenException('Tài khoản chưa được cấp quyền thao tác khuyến mãi');
  }
}

@Controller('api/restaurant/promotions')
@UseGuards(CatalogGuard)
export class PromotionsController {
  constructor(private readonly service: PromotionsService) {}

  @Get()
  list(@Req() req: AuthedRequest) {
    ensureAllowed(req, MANAGE_RIGHTS);
    return this.service.list();
  }

  @Get('available')
  available(
    @Query('customerId') customerId: string | undefined,
    @Query('includeUsage') includeUsage: string | undefined,
    @Query('saleId') saleId: string | undefined,
    @Req() req: AuthedRequest,
  ) {
    ensureAllowed(req, VIEW_RIGHTS);
    return this.service.listAvailable(customerId, includeUsage === '1', saleId);
  }

  @Post()
  create(@Body() body: unknown, @Req() req: AuthedRequest) {
    ensureAllowed(req, MANAGE_RIGHTS);
    return this.service.create(body);
  }

  @Post('batch-generate')
  batchGenerate(@Body() body: unknown, @Req() req: AuthedRequest) {
    ensureAllowed(req, MANAGE_RIGHTS);
    return this.service.batchGenerate(body);
  }

  @Post('bulk')
  bulkImport(@Body() body: unknown, @Req() req: AuthedRequest) {
    ensureAllowed(req, MANAGE_RIGHTS);
    return this.service.bulkImport(body);
  }

  @Put(':id')
  update(@Param('id') id: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    ensureAllowed(req, MANAGE_RIGHTS);
    return this.service.update(id, body);
  }

  @Delete(':id')
  remove(@Param('id') id: string, @Req() req: AuthedRequest) {
    ensureAllowed(req, MANAGE_RIGHTS);
    return this.service.remove(id);
  }
}
