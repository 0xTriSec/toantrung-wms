import type { ConfirmInboundVoucherDto, InboundVoucherResponseDto } from './inbound-voucher.dto';
import type { Actor, InboundAdapters, Permission, Transaction } from './inbound-voucher.ports';
import { ApiError, voucher, version } from './validation';

export class InboundService {
  constructor(private readonly adapters: InboundAdapters) {
    if (!adapters?.repository || !adapters.catalog || !adapters.inventory || !adapters.access) {
      throw new Error('All inbound adapters are required');
    }
  }

  private async authorize(actor: Actor | null | undefined, permission: Permission): Promise<void> {
    if (!actor?.userId) throw new ApiError(401, 'Authentication required');
    if (!await this.adapters.access.can(actor, permission)) throw new ApiError(403, 'Permission denied');
  }

  async list(actor: Actor, { page = 1, pageSize = 20 }: { page?: number; pageSize?: number } = {}) {
    await this.authorize(actor, 'inbound:read');
    if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(pageSize) || pageSize < 1
      || pageSize > 100 || !Number.isSafeInteger((page - 1) * pageSize)) {
      throw new ApiError(400, 'Invalid pagination');
    }
    return this.adapters.repository.list({ page, pageSize });
  }

  async get(actor: Actor, id: string): Promise<InboundVoucherResponseDto> {
    await this.authorize(actor, 'inbound:read');
    const found = await this.adapters.repository.get(id);
    if (!found) throw new ApiError(404, 'Inbound voucher not found');
    return found;
  }

  async create(actor: Actor, input: unknown): Promise<InboundVoucherResponseDto> {
    await this.authorize(actor, 'inbound:create');
    const data = voucher(input);
    return this.adapters.repository.transaction(async (tx) => {
      await this.adapters.catalog.validate(tx, data);
      const after = await this.adapters.repository.create(tx, data, actor);
      await this.adapters.repository.audit(tx, { action: 'CREATE', actor, before: null, after });
      return after;
    });
  }

  async update(actor: Actor, id: string, input: unknown): Promise<InboundVoucherResponseDto> {
    await this.authorize(actor, 'inbound:update');
    const { version: expectedVersion, ...data } = voucher(input, true);
    return this.adapters.repository.transaction(async (tx) => {
      const before = await this.lockDraft(tx, id, expectedVersion);
      await this.adapters.catalog.validate(tx, data);
      const after = await this.adapters.repository.replace(tx, id, expectedVersion, data);
      await this.adapters.repository.audit(tx, { action: 'UPDATE', actor, before, after });
      return after;
    });
  }

  async confirm(actor: Actor, id: string, input: ConfirmInboundVoucherDto): Promise<InboundVoucherResponseDto> {
    await this.authorize(actor, 'inbound:confirm');
    const expectedVersion = version(input);
    return this.adapters.repository.transaction(async (tx) => {
      const before = await this.lockDraft(tx, id, expectedVersion);
      await this.adapters.catalog.validate(tx, before);
      await this.adapters.inventory.postInbound(tx, {
        sourceType: 'INBOUND_VOUCHER',
        sourceId: id,
        warehouseId: before.warehouseId,
        transactionDate: before.receivedDate,
        performedById: actor.userId,
        ...(before.projectId ? { projectId: before.projectId } : {}),
        lines: before.lines.map((line) => ({
          materialId: line.materialId,
          ...(line.lotId ? { lotId: line.lotId } : {}),
          quantity: line.quantity,
        })),
      });
      const after = await this.adapters.repository.markConfirmed(tx, id, expectedVersion, actor);
      await this.adapters.repository.audit(tx, { action: 'CONFIRM', actor, before, after });
      return after;
    });
  }

  async lockDraft(tx: Transaction, id: string, expectedVersion: number): Promise<InboundVoucherResponseDto> {
    const before = await this.adapters.repository.lock(tx, id);
    if (!before) throw new ApiError(404, 'Inbound voucher not found');
    if (before.status !== 'DRAFT' || before.version !== expectedVersion) {
      throw new ApiError(409, 'Voucher already confirmed or changed; reload it');
    }
    return before;
  }
}
