import { Module } from '@nestjs/common';
import { PrismaModule } from '../../common/prisma.module';
import { AiReportController } from './ai-report.controller';
import { AiReportService } from './ai-report.service';

@Module({
  imports: [PrismaModule],
  controllers: [AiReportController],
  providers: [AiReportService],
  exports: [AiReportService],
})
export class AiReportModule {}
