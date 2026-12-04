import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { InventoryModule } from '../inventory/inventory.module.js';
import { PromotionsModule } from '../promotions/promotions.module.js';
import { RestaurantAuthController, SalesController } from './sales.controller.js';
import { SalesReportService } from './sales-report.service.js';
import { SalesService } from './sales.service.js';

@Module({
  imports: [PrismaModule, CatalogModule, InventoryModule, PromotionsModule],
  controllers: [RestaurantAuthController, SalesController],
  providers: [SalesService, SalesReportService],
  exports: [SalesService],
})
export class SalesModule {}
