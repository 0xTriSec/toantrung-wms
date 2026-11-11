import {
  type DynamicModule,
  Module,
  type ModuleMetadata,
  type Provider,
} from '@nestjs/common';
import { PrismaModule } from '../../common/prisma.module';
import { InventoryCoreModule } from '../inventory-core';
import { STOCKTAKE_ADAPTERS, type StocktakeAdapters } from './stocktake.ports';
import { StocktakeController } from './stocktake.controller';
import { StocktakeService } from './stocktake.service';

@Module({})
export class StocktakeModule {
  /** Read endpoints only; writes fail explicitly until real adapters are supplied. */
  static unconfigured(): DynamicModule {
    return {
      module: StocktakeModule,
      imports: [PrismaModule, InventoryCoreModule],
      controllers: [StocktakeController],
      providers: [StocktakeService],
      exports: [StocktakeService],
    };
  }

  static registerAsync(options: {
    imports?: ModuleMetadata['imports'];
    providers?: Provider[];
    inject?: any[];
    useFactory: (
      ...dependencies: any[]
    ) => StocktakeAdapters | Promise<StocktakeAdapters>;
  }): DynamicModule {
    return {
      module: StocktakeModule,
      imports: [PrismaModule, InventoryCoreModule, ...(options.imports ?? [])],
      controllers: [StocktakeController],
      providers: [
        ...(options.providers ?? []),
        StocktakeService,
        {
          provide: STOCKTAKE_ADAPTERS,
          inject: options.inject ?? [],
          useFactory: async (...dependencies: any[]) => {
            const adapters = await options.useFactory(...dependencies);
            if (
              !adapters?.catalog ||
              typeof adapters.catalog.validateWarehouse !== 'function' ||
              typeof adapters.catalog.validateLine !== 'function'
            )
              throw new Error(
                'Stocktake requires a transaction-aware catalog adapter',
              );
            return adapters;
          },
        },
      ],
      exports: [StocktakeService],
    };
  }
}
