import { Module } from '@nestjs/common';
import { PrismaModule } from '../../common/prisma.module';
import { InternalNotificationController } from './internal-notification.controller';
import { InternalNotificationService } from './internal-notification.service';

@Module({
  imports: [PrismaModule],
  controllers: [InternalNotificationController],
  providers: [InternalNotificationService],
  exports: [InternalNotificationService],
})
export class InternalNotificationModule {}
