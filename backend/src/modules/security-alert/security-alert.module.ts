import { Module } from '@nestjs/common';
import { PrismaModule } from '../../common/prisma.module';
import { SecurityAlertController } from './security-alert.controller';
import { SecurityAlertService } from './security-alert.service';

@Module({
  imports: [PrismaModule],
  controllers: [SecurityAlertController],
  providers: [SecurityAlertService],
  exports: [SecurityAlertService],
})
export class SecurityAlertModule {}
