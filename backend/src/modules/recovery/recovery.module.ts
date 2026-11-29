import { Module } from '@nestjs/common';
import { PrismaModule } from '../../common/prisma.module';
import { InventoryCoreModule } from '../inventory-core/inventory-core.module';
import { RecoveryController } from './recovery.controller';
import { RecoveryService } from './recovery.service';

@Module({
  imports: [PrismaModule, InventoryCoreModule],
  controllers: [RecoveryController],
  providers: [RecoveryService],
  exports: [RecoveryService],
})
export class RecoveryModule {}
