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
import { PayrollService } from './payroll.service.js';

@UseGuards(AdminAuthGuard)
@AdminWorkspaceAccess()
@Controller('api/admin/payrolls')
export class PayrollController {
  constructor(private readonly payrolls: PayrollService) {}

  @Get()
  list(@CurrentAdmin() user: AdminUser) {
    return this.payrolls.list(user);
  }

  @Post('generate')
  generate(@Body() body: unknown, @CurrentAdmin() user: AdminUser) {
    return this.payrolls.generate(body, user);
  }

  @Put(':id')
  update(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentAdmin() user: AdminUser,
  ) {
    return this.payrolls.update(id, body, user);
  }

  @Post(':id/finalize')
  finalize(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentAdmin() user: AdminUser,
  ) {
    return this.payrolls.finalize(id, user, body);
  }

  @Delete(':id')
  remove(@Param('id') id: string, @CurrentAdmin() user: AdminUser) {
    return this.payrolls.remove(id, user);
  }
}
