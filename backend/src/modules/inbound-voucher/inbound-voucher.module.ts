import { DynamicModule, Module, type ModuleMetadata } from '@nestjs/common';
import { INBOUND_ADAPTERS, type InboundAdapters } from './inbound-voucher.ports';
import { InboundVoucherService } from './inbound-voucher.service';
import { InboundAuthenticationGuard } from './inbound-voucher.guard';
import { InboundVoucherController } from './inbound-voucher.controller';

function checked(adapters: InboundAdapters): InboundAdapters {
  if (!adapters?.repository || !adapters.catalog || !adapters.inventory || !adapters.access || typeof adapters.authenticate !== 'function') throw new Error('All inbound adapters including authenticate are required');
  return adapters;
}
@Module({})
export class InboundVoucherModule {
  static register(adapters: InboundAdapters): DynamicModule {
    return this.configured({provide: INBOUND_ADAPTERS, useValue: checked(adapters)});
  }
  static registerAsync(options: {
    imports?: ModuleMetadata['imports']; inject?: any[];
    useFactory: (...dependencies: any[]) => InboundAdapters | Promise<InboundAdapters>;
  }): DynamicModule {
    return this.configured({provide: INBOUND_ADAPTERS, inject: options.inject ?? [], useFactory: async (...dependencies: any[]) => checked(await options.useFactory(...dependencies))}, options.imports);
  }
  private static configured(provider: any, imports: ModuleMetadata['imports'] = []): DynamicModule {
    return {module: InboundVoucherModule, imports, controllers:[InboundVoucherController], providers:[provider, InboundVoucherService, InboundAuthenticationGuard], exports:[InboundVoucherService]};
  }
}
