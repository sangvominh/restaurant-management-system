import 'dotenv/config';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import express from 'express';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { PrismaExceptionFilter } from './prisma/prisma-exception.filter.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();
  app.enableCors({ origin: (process.env.CORS_ORIGIN || 'http://localhost:3004,http://localhost:3001,http://localhost:3002,http://localhost:3003,http://localhost:8081').split(',').map(origin => origin.trim()) });
  const uploadDir = process.env.UPLOAD_DIR ? resolve(process.cwd(), process.env.UPLOAD_DIR) : join(process.cwd(), 'uploads');
  mkdirSync(join(uploadDir, 'products'), { recursive: true });
  app.use('/uploads', express.static(uploadDir, { maxAge: '7d', etag: true }));
  app.useGlobalFilters(new PrismaExceptionFilter());
  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();
