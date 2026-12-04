import { Module } from '@nestjs/common';
import { PrismaService } from './prisma.service.js';
import { ReportSnapshotService } from './report-snapshot.service.js';

@Module({
  providers: [PrismaService, ReportSnapshotService],
  exports: [PrismaService, ReportSnapshotService],
})
export class PrismaModule {}
