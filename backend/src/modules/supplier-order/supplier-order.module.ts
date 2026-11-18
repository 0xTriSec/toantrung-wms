import { Module } from '@nestjs/common';
import { PrismaModule } from '../../common/prisma.module';
import { SupplierOrderController } from './supplier-order.controller';
import { SupplierOrderService } from './supplier-order.service';

@Module({
  imports: [PrismaModule],
  controllers: [SupplierOrderController],
  providers: [SupplierOrderService],
  exports: [SupplierOrderService],
})
export class SupplierOrderModule {}
