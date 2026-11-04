import { DynamicModule, Module } from '@nestjs/common';
import { StockCardController } from './stock-card.controller';

@Module({})
export class StockCardModule {
  static register(inventoryQueryModule: DynamicModule): DynamicModule {
    return {
      module: StockCardModule,
      imports: [inventoryQueryModule],
      controllers: [StockCardController],
    };
  }
}
