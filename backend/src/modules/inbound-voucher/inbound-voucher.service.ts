import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuthUser } from '../../common/current-user.decorator';
import { InventoryCoreService } from '../inventory-core';
import {
  ConfirmInboundVoucherDto,
  CreateInboundVoucherDto,
  ListInboundVouchersDto,
  UpdateInboundVoucherDto,
} from './inbound-voucher.dto';
import { PrismaInboundRepositoryAdapter } from './prisma-inbound-repository.adapter';
import {
  authorize,
  fail,
  missing,
  quantity,
  validated,
  write,
} from '../../common/validation';

@Injectable()
export class InboundVoucherService {
  constructor(
    private readonly inventory: InventoryCoreService,
    private readonly repository: PrismaInboundRepositoryAdapter,
  ) {}

  private repo(): PrismaInboundRepositoryAdapter {
    return this.repository;
  }

  async list(actor: AuthUser, input: ListInboundVouchersDto) {
    authorize(actor, 'journal:view');
    const { page, pageSize } = validated(ListInboundVouchersDto, input);
    return this.repo().list({ page, pageSize });
  }

  async get(actor: AuthUser, id: string) {
    authorize(actor, 'journal:view');
    const found = await this.repo().get(id);
    if (!found) missing('INBOUND_NOT_FOUND');
    return found;
  }

  async create(actor: AuthUser, input: CreateInboundVoucherDto) {
    authorize(actor, 'inbound:manage');
    const dto = validated(CreateInboundVoucherDto, input);
    dto.lines.forEach((line) => quantity(line.quantity));
    return write(() =>
      this.repo().transaction(async (tx) => {
        const after = await this.repo().create(tx, dto, {
          userId: actor.id,
        });
        await this.repo().audit(tx, {
          action: 'CREATE',
          actor: { userId: actor.id },
          before: null,
          after,
        });
        return after;
      }),
    );
  }

  async update(actor: AuthUser, id: string, input: UpdateInboundVoucherDto) {
    authorize(actor, 'inbound:manage');
    const dto = validated(UpdateInboundVoucherDto, input);
    dto.lines.forEach((line) => quantity(line.quantity));
    const { version, ...data } = dto;
    return write(() =>
      this.repo().transaction(async (tx) => {
        const before = await this.repo().lock(tx, id);
        if (!before) missing('INBOUND_NOT_FOUND');
        if (before.status !== 'DRAFT' || before.version !== version) {
          fail(
            'INBOUND_NOT_DRAFT',
            'Phiếu đã xác nhận hoặc đã thay đổi, vui lòng tải lại',
          );
        }
        const after = await this.repo().replace(tx, id, version, {
          ...data,
          lines: data.lines!,
        } as CreateInboundVoucherDto);
        await this.repo().audit(tx, {
          action: 'UPDATE',
          actor: { userId: actor.id },
          before,
          after,
        });
        return after;
      }),
    );
  }

  async confirm(actor: AuthUser, id: string, input: ConfirmInboundVoucherDto) {
    authorize(actor, 'inbound:manage');
    const dto = validated(ConfirmInboundVoucherDto, input);
    return write(() =>
      this.repo().transaction(async (tx) => {
        const before = await this.repo().lock(tx, id);
        if (!before) missing('INBOUND_NOT_FOUND');
        if (before.status === 'CONFIRMED') return before;
        if (before.status !== 'DRAFT' || before.version !== dto.version) {
          fail(
            'INBOUND_NOT_DRAFT',
            'Phiếu đã xác nhận hoặc đã thay đổi, vui lòng tải lại',
          );
        }
        if (!before.lines.length) {
          fail('EMPTY_INBOUND', 'Phiếu nhập không có vật tư');
        }
        before.lines.forEach((line) => quantity(line.quantity));
        // BA UC02 + inventory-core-design §Transaction flow:
        // cùng 1 transaction chứng từ -> postInbound (ghi IN) -> markConfirmed -> audit CONFIRM.
        // Lỗi bất kỳ rollback toàn bộ, không tăng tồn khi phiếu vẫn DRAFT.
        await this.inventory.postInbound(
          { context: tx.context },
          {
            sourceType: 'INBOUND_VOUCHER',
            sourceId: before.id,
            warehouseId: before.warehouseId,
            transactionDate: before.receivedDate,
            performedById: actor.id,
            ...(before.projectId ? { projectId: before.projectId } : {}),
            lines: before.lines.map((line, index) => ({
              lineKey: String(index + 1),
              materialId: line.materialId,
              ...(line.lotId ? { lotId: line.lotId } : {}),
              quantity: new Prisma.Decimal(line.quantity).toFixed(3),
            })),
          },
        );
        const after = await this.repo().markConfirmed(tx, id, dto.version, {
          userId: actor.id,
        });
        await this.repo().audit(tx, {
          action: 'CONFIRM',
          actor: { userId: actor.id },
          before,
          after,
        });
        return after;
      }),
    );
  }
}
