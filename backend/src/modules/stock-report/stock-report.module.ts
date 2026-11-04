import { DynamicModule, Module } from '@nestjs/common';
import { StockReportController } from './stock-report.controller';

@Module({})
export class StockReportModule {
  static register(inventoryQueryModule: DynamicModule): DynamicModule {
    return {
      module: StockReportModule,
      imports: [inventoryQueryModule],
      controllers: [StockReportController],
    };
  }
}
