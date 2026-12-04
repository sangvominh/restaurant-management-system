import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { AdminController } from './admin.controller.js';
import { RoleTemplateService } from './role-template.service.js';
import { AdminService } from './admin.service.js';
import { AdminAuthService } from './admin-auth.service.js';
import { AdminAuthGuard } from './admin-auth.guard.js';
import { AdminAuthController } from './admin-auth.controller.js';
import { PayrollController } from './payroll.controller.js';
import { PayrollService } from './payroll.service.js';
import { CustomersAdminController } from './customers-admin.controller.js';
import { CustomersAdminService } from './customers-admin.service.js';
import { AdminReportController } from './admin-report.controller.js';
import { AdminReportService } from './admin-report.service.js';

@Module({
  imports: [PrismaModule],
  controllers: [
    AdminController,
    AdminAuthController,
    PayrollController,
    CustomersAdminController,
    AdminReportController,
  ],
  providers: [
    RoleTemplateService,
    AdminService,
    AdminAuthService,
    AdminAuthGuard,
    PayrollService,
    CustomersAdminService,
    AdminReportService,
  ],
  exports: [AdminAuthService],
})
export class AdminModule {}
