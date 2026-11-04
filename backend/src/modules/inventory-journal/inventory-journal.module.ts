import {
  DynamicModule,
  FactoryProvider,
  Module,
  ModuleMetadata,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InventoryJournalController } from './inventory-journal.controller';
import {
  INVENTORY_QUERY_SOURCE,
  InventoryQuerySource,
} from './inventory-query.ports';
import { InventoryQueryService } from './inventory-query.service';

@Module({})
export class InventoryJournalModule {
  static registerAsync(options: {
    imports?: ModuleMetadata['imports'];
    inject?: FactoryProvider['inject'];
    useFactory: (
      ...dependencies: any[]
    ) => InventoryQuerySource | Promise<InventoryQuerySource>;
  }): DynamicModule {
    return {
      module: InventoryJournalModule,
      imports: options.imports ?? [],
      controllers: [InventoryJournalController],
      exports: [InventoryQueryService],
      providers: [
        InventoryQueryService,
        {
          provide: INVENTORY_QUERY_SOURCE,
          inject: options.inject ?? [],
          useFactory: options.useFactory,
        },
      ],
    };
  }

  static unconfigured(): DynamicModule {
    return this.registerAsync({
      useFactory: () => ({
        read: async () => {
          throw new ServiceUnavailableException({
            statusCode: 503,
            code: 'INVENTORY_SOURCE_UNAVAILABLE',
            message: 'Nguồn biến động Inventory Core chưa được tích hợp',
          });
        },
      }),
    });
  }
}
