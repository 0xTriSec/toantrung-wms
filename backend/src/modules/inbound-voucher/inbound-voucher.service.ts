import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuthUser } from '../../common/current-user.decorator';
import { InventoryCoreService } from '../inventory-core';
import {
  ConfirmInboundVoucherDto,
  CancelInboundVoucherDto,
  CreateInboundVoucherDto,
  ListInboundVouchersDto,
  UpdateInboundVoucherDto,
  TransitionInboundVoucherDto,
} from './inbound-voucher.dto';
import { PrismaInboundRepositoryAdapter } from './prisma-inbound-repository.adapter';
import {
  canTransitionInboundStatus,
  normalizeInboundStatus,
  type InboundStatus,
} from './inbound-voucher.status';
import {
  authorize,
  denied,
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

  /**
   * Chuyển trạng thái vòng đời phiếu nhập (BA 2026-11-22).
   *
   *   DRAFT (Kế toán kho tạo đơn mua)
   *     -> ORDERED  : NCC đã nhận đơn
   *     -> DELIVERING: NCC giao hàng, kho bắt đầu kiểm tra
   *
   * Chuyển sang CONFIRMED (nhập kho thành công) dùng /:id/confirm vì cần ghi tồn.
   * Endpoint này chỉ đổi trạng thái, KHÔNG đụng tồn kho.
   * DELIVERING -> ORDERED là đường quay lại khi hàng chưa đủ số lượng /
   * chất lượng chưa đạt -> phiếu vẫn ở trạng thái nháp để xử lý tiếp.
   */
  async transition(
    actor: AuthUser,
    id: string,
    input: TransitionInboundVoucherDto,
  ) {
    authorize(actor, 'inbound:manage');
    const dto = validated(TransitionInboundVoucherDto, input);
    const target = dto.status as InboundStatus;
    return write(() =>
      this.repo().transaction(async (tx) => {
        const before = await this.repo().lock(tx, id);
        if (!before) missing('INBOUND_NOT_FOUND');
        const current = normalizeInboundStatus(before.status);
        if (current === 'CANCELLED') {
          fail('INBOUND_ALREADY_POSTED', 'Phiếu đã hủy, không thể chuyển trạng thái');
        }
        if (!canTransitionInboundStatus(current, target)) {
          fail(
            'INBOUND_INVALID_TRANSITION',
            `Không thể chuyển phiếu từ "${current}" sang "${target}"`,
          );
        }
        if (before.version !== dto.version) {
          fail('INBOUND_ALREADY_POSTED', 'Phiếu đã thay đổi, vui lòng tải lại');
        }
        // Nguồn hợp lệ: PENDING (legacy) coi như DRAFT.
        const fromStatuses =
          current === 'DRAFT'
            ? ['DRAFT', 'PENDING']
            : [current];
        const after = await this.repo().markStatus(
          tx,
          id,
          dto.version,
          fromStatuses,
          target,
        );
        await this.repo().audit(tx, {
          action: 'STATUS_CHANGE',
          actor: { userId: actor.id },
          before,
          after,
          // H2 (BA 2026-12-06, câu 17): tách hành động chuyển trạng thái
          // khỏi hành động sửa nội dung — trước đây cả hai đều ghi
          // `INBOUND_UPDATE` nên kế toán không phân biệt được trong nhật ký.
          statusChange: {
            fromStatus: current,
            toStatus: target,
            reason: dto.reason ?? '',
            changedFields: ['status'],
          },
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
        // Nhập kho thành công được phép từ DRAFT (luồng cũ: kế toán kho xác
        // nhận tại kho) hoặc DELIVERING (vòng đời mới: NCC giao hàng -> kho
        // kiểm tra đủ SL + chất lượng đạt -> nhập kho thành công).
        const current = normalizeInboundStatus(before.status);
        const confirmable = current === 'DRAFT' || current === 'DELIVERING';
        if (!confirmable || before.version !== dto.version) {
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
              ...(line.unitPrice ? { unitPrice: new Prisma.Decimal(line.unitPrice).toFixed(2) } : {}),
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

  /**
   * Hủy phiếu nhập ở mọi trạng thái (DESIGN DECISION 2026-11-18 theo yêu cầu
   * nghiệp vụ: hủy mua / hủy hợp tác sau khi đã xác nhận vẫn phải hủy được).
   * - KHO (inbound:manage, không có journal:cancel): chỉ tự hủy DRAFT do
   *   chính mình tạo và chưa ghi sổ (giữ nguyên luật cũ).
   * - KTT (journal:cancel): hủy mọi DRAFT, và hủy cả CONFIRMED đã ghi sổ —
   *   khi đó trong cùng transaction ghi thêm bút toán REVERSE_IN để đảo tồn,
   *   phiếu chuyển CONFIRMED -> CANCELLED, lý do hủy bắt buộc ≥ 5 ký tự,
   *   ghi INBOUND_CANCEL (before/after đầy đủ) nên nhật ký nhập – xuất,
   *   thẻ kho, báo cáo tồn đều hiện vết.
   * CONFIRMED đã bị xuất đi nơi khác (không đủ tồn để đảo) thì trả 409
   * INSUFFICIENT_STOCK, không đổi trạng thái phiếu.
   */
  async cancel(actor: AuthUser, id: string, input: CancelInboundVoucherDto) {
    const canCancelAny = actor.permissions?.includes('journal:cancel') ?? false;
    const canManageInbound =
      actor.permissions?.includes('inbound:manage') ?? false;
    if (!canCancelAny && !canManageInbound) denied();
    if (!actor?.id) denied();
    const dto = validated(CancelInboundVoucherDto, input);
    const reason = dto.cancelReason.trim();
    if (reason.length < 5) {
      fail('INVALID_CANCEL_REASON', 'Lý do hủy phiếu phải có ít nhất 5 ký tự');
    }
    return write(() =>
      this.repo().transaction(async (tx) => {
        const before = await this.repo().lock(tx, id);
        if (!before) missing('INBOUND_NOT_FOUND');
        if (before.status === 'CANCELLED') return before;
        if (before.version !== dto.version) {
          fail(
            'INBOUND_ALREADY_POSTED',
            'Phiếu đã thay đổi, vui lòng tải lại',
          );
        }
        // KHO không có journal:cancel: chỉ hủy DRAFT/ORDERED/DELIVERING do chính
        // mình tạo và chưa ghi sổ (các trạng thái trung gian chưa post tồn),
        // không đụng tới phiếu CONFIRMED của bất kỳ ai.
        const current = normalizeInboundStatus(before.status);
        if (!canCancelAny) {
          if (before.createdBy !== actor.id) denied();
          if (current !== 'DRAFT' && current !== 'ORDERED' && current !== 'DELIVERING') {
            fail(
              'INBOUND_ALREADY_POSTED',
              'Phiếu đã ghi sổ, không thể hủy trực tiếp. Hãy liên hệ Kế toán tổng hợp.',
            );
          }
          const posted = await this.repo().hasPostings(tx, id);
          if (posted) {
            fail(
              'INBOUND_ALREADY_POSTED',
              'Phiếu đã ghi sổ, không thể hủy trực tiếp. Hãy liên hệ Kế toán tổng hợp.',
            );
          }
        } else if (current === 'CONFIRMED') {
          // KTT hủy phiếu đã ghi sổ: đảo tồn trước, hết tồn để đảo thì
          // reverseConfirmedPostings ném 409 và transaction rollback.
          await this.repo().reverseConfirmedPostings(tx, id, actor.id);
        } else if (current === 'DRAFT' || current === 'ORDERED' || current === 'DELIVERING') {
          // DRAFT/ORDERED/DELIVERING lẽ ra chưa ghi sổ; nếu đã có bút toán
          // (dữ liệu lệch) thì chặn để tránh mồ côi sổ cái — phải xác nhận rồi hủy đúng luồng.
          const posted = await this.repo().hasPostings(tx, id);
          if (posted) {
            fail(
              'INBOUND_ALREADY_POSTED',
              'Phiếu đã ghi sổ, không thể hủy trực tiếp',
            );
          }
        } else {
          fail(
            'INBOUND_ALREADY_POSTED',
            'Phiếu đã thay đổi, vui lòng tải lại',
          );
        }
        const after = await this.repo().markCancelled(
          tx,
          id,
          dto.version,
          reason,
        );
        await this.repo().audit(tx, {
          action: 'CANCEL',
          actor: { userId: actor.id },
          before,
          after,
        });
        return after;
      }),
    );
  }
}
