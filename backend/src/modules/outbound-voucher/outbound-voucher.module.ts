import {
  type DynamicModule,
  Module,
  type ModuleMetadata,
  type Provider,
} from '@nestjs/common';
import { PrismaModule } from '../../common/prisma.module';
import { InventoryCoreModule } from '../inventory-core';
import { InternalNotificationModule } from '../internal-notification/internal-notification.module';
import { InternalNotificationService } from '../internal-notification/internal-notification.service';
import {
  OUTBOUND_ADAPTERS,
  type OutboundAdapters,
} from './outbound-voucher.ports';
import { OutboundVoucherController } from './outbound-voucher.controller';
import { OutboundVoucherService } from './outbound-voucher.service';

@Module({})
export class OutboundVoucherModule {
  /** Read endpoints only; writes fail explicitly until real adapters are supplied. */
  static unconfigured(): DynamicModule {
    return {
      module: OutboundVoucherModule,
      imports: [PrismaModule, InventoryCoreModule, InternalNotificationModule],
      controllers: [OutboundVoucherController],
      providers: [OutboundVoucherService],
      exports: [OutboundVoucherService],
    };
  }

  static registerAsync(options: {
    imports?: ModuleMetadata['imports'];
    providers?: Provider[];
    inject?: any[];
    useFactory: (
      ...dependencies: any[]
    ) => OutboundAdapters | Promise<OutboundAdapters>;
  }): DynamicModule {
    return {
      module: OutboundVoucherModule,
      imports: [
        PrismaModule,
        InventoryCoreModule,
        InternalNotificationModule,
        ...(options.imports ?? []),
      ],
      controllers: [OutboundVoucherController],
      providers: [
        ...(options.providers ?? []),
        OutboundVoucherService,
        {
          provide: OUTBOUND_ADAPTERS,
          inject: options.inject ?? [],
          useFactory: async (...dependencies: any[]) => {
            const adapters = await options.useFactory(...dependencies);
            if (
              !adapters?.catalog ||
              [
                'validateWarehouse',
                'validateLine',
                'validateProject',
                'validateRecipient',
              ].some(
                (name) =>
                  typeof adapters.catalog[
                    name as keyof typeof adapters.catalog
                  ] !== 'function',
              )
            ) {
              throw new Error(
                'Outbound requires a transaction-aware catalog adapter',
              );
            }
            if (
              adapters.policy !== undefined &&
              (!adapters.policy ||
                typeof adapters.policy.canConfirm !== 'function' ||
                (adapters.policy.salesReadScope !== undefined &&
                  typeof adapters.policy.salesReadScope !== 'function'))
            ) {
              throw new Error(
                'Outbound policy requires canConfirm and an optional callable salesReadScope',
              );
            }
            return adapters;
          },
        },
      ],
      exports: [OutboundVoucherService],
    };
  }
}
