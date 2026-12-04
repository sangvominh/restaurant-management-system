import { Controller, ForbiddenException, Get, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { CatalogGuard } from '../catalog/catalog.guard.js';
import type { AdminUser } from './admin-auth.service.js';
import { AdminReportService } from './admin-report.service.js';

type R = Request & { catalogUser: AdminUser };

@UseGuards(CatalogGuard)
@Controller('api/admin/reports')
export class AdminReportController {
  constructor(private readonly reports: AdminReportService) {}

  @Get('system')
  getSystemReport(
    @Query('year') year: string | undefined,
    @Query('refresh') refresh: string | undefined,
    @Req() r: R,
  ) {
    const perms = r.catalogUser.permissions;
    const allowed = perms.includes('*')
      || perms.includes('report:sales')
      || perms.includes('report:stock')
      || perms.includes('payroll:manage')
      || perms.includes('customer:manage');
    if (!allowed) {
      throw new ForbiddenException('Chưa có quyền xem báo cáo quản trị hệ thống');
    }
    return this.reports.getSystemReport(
      year,
      refresh === '1' || refresh === 'true',
      r.catalogUser.name || r.catalogUser.username,
    );
  }
}
