import { Module } from '@nestjs/common';
import { PrismaModule } from '../../common/prisma.module';
import { InventoryCoreModule } from '../inventory-core/inventory-core.module';
import { InboundCatalogAdapter } from './prisma-catalog.adapter';
import { PrismaInboundRepositoryAdapter } from './prisma-inbound-repository.adapter';
import { InboundVoucherService } from './inbound-voucher.service';
import { InboundVoucherController } from './inbound-voucher.controller';

@Module({
  imports: [PrismaModule, InventoryCoreModule],
  controllers: [InboundVoucherController],
  providers: [
    InboundCatalogAdapter,
    PrismaInboundRepositoryAdapter,
    InboundVoucherService,
  ],
  exports: [InboundVoucherService],
})
export class InboundVoucherModule {}
