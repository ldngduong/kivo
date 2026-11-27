import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service.js';

/** Exported globally: every feature module talks to the database. */
@Global()
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}
