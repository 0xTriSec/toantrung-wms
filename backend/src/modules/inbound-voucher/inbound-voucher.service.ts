import { HttpException, Inject, Injectable } from '@nestjs/common';
import { InboundService } from './inbound-service';
import { ApiError } from './validation';
import { INBOUND_ADAPTERS, type Actor, type InboundAdapters } from './inbound-voucher.ports';
import { CreateInboundVoucherDto, UpdateInboundVoucherDto, ConfirmInboundVoucherDto, ListInboundVouchersDto } from './inbound-voucher.dto';

// Reuse the framework-independent domain flow; translate domain errors to Nest HTTP errors.
@Injectable()
export class InboundVoucherService {
  private readonly domain: InboundService;
  constructor(@Inject(INBOUND_ADAPTERS) adapters: InboundAdapters) {
    this.domain = new InboundService(adapters);
  }
  private async execute<T>(work: () => Promise<T>): Promise<T> {
    try { return await work(); }
    catch (error: unknown) {
      if (error instanceof ApiError) throw new HttpException(error.message, error.status);
      throw error;
    }
  }
  list(actor: Actor, query: ListInboundVouchersDto) { return this.execute(() => this.domain.list(actor, query)); }
  get(actor: Actor, id: string) { return this.execute(() => this.domain.get(actor, id)); }
  create(actor: Actor, dto: CreateInboundVoucherDto) { return this.execute(() => this.domain.create(actor, dto)); }
  update(actor: Actor, id: string, dto: UpdateInboundVoucherDto) { return this.execute(() => this.domain.update(actor, id, dto)); }
  confirm(actor: Actor, id: string, dto: ConfirmInboundVoucherDto) { return this.execute(() => this.domain.confirm(actor, id, dto)); }
}
