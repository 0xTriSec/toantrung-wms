import { Global, Module } from '@nestjs/common';
import { InventoryCoreService } from './inventory-core.service';

@Global()
@Module({
  providers: [InventoryCoreService],
  exports: [InventoryCoreService],
})
export class InventoryCoreModule {}
