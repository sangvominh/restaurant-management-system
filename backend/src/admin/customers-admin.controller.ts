import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { AdminAuthGuard, AdminWorkspaceAccess, CurrentAdmin } from './admin-auth.guard.js';
import type { AdminUser } from './admin-auth.service.js';
import { CustomersAdminService } from './customers-admin.service.js';

@UseGuards(AdminAuthGuard)
@AdminWorkspaceAccess()
@Controller('api/admin/customers')
export class CustomersAdminController {
  constructor(private readonly customers: CustomersAdminService) {}

  @Get()
  list(@CurrentAdmin() user: AdminUser) {
    return this.customers.list(user);
  }

  @Post()
  create(@Body() body: unknown, @CurrentAdmin() user: AdminUser) {
    return this.customers.create(body, user);
  }

  @Post('bulk')
  bulkImport(@Body() body: unknown, @CurrentAdmin() user: AdminUser) {
    return this.customers.bulkImport(body, user);
  }

  @Put(':id')
  update(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentAdmin() user: AdminUser,
  ) {
    return this.customers.update(id, body, user);
  }

  @Delete(':id')
  remove(@Param('id') id: string, @CurrentAdmin() user: AdminUser) {
    return this.customers.remove(id, user);
  }
}
