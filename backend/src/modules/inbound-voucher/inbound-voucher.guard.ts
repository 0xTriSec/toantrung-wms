import { CanActivate, ExecutionContext, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { INBOUND_ADAPTERS, type Actor, type InboundAdapters } from './inbound-voucher.ports';
export interface InboundRequest { inboundActor: Actor }
@Injectable()
export class InboundAuthenticationGuard implements CanActivate {
  constructor(@Inject(INBOUND_ADAPTERS) private readonly adapters: InboundAdapters) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<InboundRequest>();
    const actor = await this.adapters.authenticate(request);
    if (!actor?.userId) throw new UnauthorizedException('Authentication required');
    request.inboundActor = actor;
    return true;
  }
}
