import { approvalDigest } from './outbound-approval.policy';
import {
  Inject,
  Injectable,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma.service';
import {
  catalogNotFound,
  escapeCatalogSearch,
  handleCatalogWriteError,
  requireCatalogUpdate,
} from '../../common/catalog.util';
import { CatalogQueryDto } from '../../common/catalog.dto';
import type { AuthUser } from '../../common/current-user.decorator';
import { InventoryCoreService } from '../inventory-core';
import {
  CancelOutboundVoucherDto,
  CreateOutboundVoucherDto,
  CreateRecipientDto,
  UpdateOutboundVoucherDto,
  UpdateRecipientDto,
  VoucherQueryDto,
} from './outbound-voucher.dto';
import {
  OUTBOUND_ADAPTERS,
  type OutboundAdapters,
  type OutboundDocument,
} from './outbound-voucher.ports';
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
export class OutboundVoucherService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventory: InventoryCoreService,
    @Optional()
    @Inject(OUTBOUND_ADAPTERS)
    private readonly adapters?: OutboundAdapters,
  ) {}

  private configured(): OutboundAdapters {
    if (!this.adapters)
      throw new ServiceUnavailableException({
        statusCode: 503,
        code: 'OUTBOUND_ADAPTERS_UNAVAILABLE',
        message: 'Chưa kết nối adapter nghiệp vụ xuất kho',
      });
    return this.adapters;
  }

  async create(actor: AuthUser, input: CreateOutboundVoucherDto) {
    authorize(actor, 'outbound:create');
    const dto = validated(CreateOutboundVoucherDto, input);
    dto.lines.forEach((line) => quantity(line.quantity));
    const adapters = this.configured();
    return write(() =>
      this.prisma.$transaction(async (tx) => {
        await adapters.catalog.validateWarehouse(tx, dto.warehouseId);
        if (dto.projectId)
          await adapters.catalog.validateProject(tx, dto.projectId);
        for (const line of dto.lines)
          await adapters.catalog.validateLine(
            tx,
            line.materialCode,
            line.batchId,
          );
        await adapters.catalog.validateRecipient(tx, dto.recipientId);
        const document = await tx.goodsIssueNote.create({
          data: {
            issueNumber: await this.nextIssueNumber(tx),
            recipientId: dto.recipientId,
            issueDate: new Date(dto.issueDate),
            warehouseId: dto.warehouseId,
            projectId: dto.projectId,
            createdById: actor.id,
            status: 'DRAFT',
            version: 1,
            details: {
              create: dto.lines.map((line) => ({
                materialCode: line.materialCode,
                batchId: line.batchId,
                quantity: quantity(line.quantity),
              })),
            },
          },
          include: { details: { include: { material: true } }, warehouse: true, project: true, recipient: true, createdBy: { select: { username: true, fullName: true } } },
        });
        // Fail-safe: lỗi ghi log TUYỆT ĐỐI không làm hỏng nghiệp vụ tạo phiếu xuất.
        try {
          await tx.auditLog.create({
            data: {
              actorId: actor.id,
              action: 'OUTBOUND_CREATE',
              entity: 'outbound-voucher',
              entityId: document.id,
              detail: JSON.parse(
                JSON.stringify({ before: null, after: this.response(document) }),
              ) as never,
            },
          });
        } catch {
          // bỏ qua — phiếu vẫn được tạo
        }
        return this.response(document);
      }),
    );
  }

  /**
   * Sinh số phiếu `PX + yyyy + 6 chữ số` từ sequence PostgreSQL.
   *
   * Số được sinh ở server (không phải client) để mọi phiếu có mã duy nhất,
   * và để trường `issue_number` có thể trỏ ngược từ giao dịch tồn kho
   * (`inventory_transactions.issue_id`).
   */
  private async nextIssueNumber(
    tx: Prisma.TransactionClient,
  ): Promise<string> {
    const rows = await tx.$queryRaw<Array<{ issueNumber: string }>>(
      Prisma.sql`SELECT next_goods_issue_number() AS "issueNumber"`,
    );
    const number = rows[0]?.issueNumber;
    if (!number)
      throw new ServiceUnavailableException({
        statusCode: 503,
        code: 'OUTBOUND_NUMBER_UNAVAILABLE',
        message: 'Không sinh được số phiếu xuất',
      });
    return number;
  }

  /**
   * Sửa phiếu khi còn Nháp.
   *
   * Dùng `version` làm khóa lạc quan: nếu phiếu đã được người khác sửa/duyệt
   * trong lúc mình đang mở form, `updateMany` không khớp → trả 409 thay vì
   * ghi đè nội dung đã duyệt (digest phê duyệt phải khớp nội dung).
   */
  async update(
    actor: AuthUser,
    id: string,
    input: UpdateOutboundVoucherDto,
  ) {
    authorize(actor, 'outbound:create');
    const dto = validated(UpdateOutboundVoucherDto, input);
    dto.lines.forEach((line) => quantity(line.quantity));
    const adapters = this.configured();
    return write(() =>
      this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw(
          Prisma.sql`SELECT id FROM goods_issue_notes WHERE id = ${id} FOR UPDATE`,
        );
        const current = await tx.goodsIssueNote.findUnique({
          where: { id },
          include: { details: { include: { material: true } }, warehouse: true, project: true, recipient: true, createdBy: { select: { username: true, fullName: true } } },
        });
        if (!current) missing('OUTBOUND_NOT_FOUND');
        if (current.status !== 'DRAFT' || current.version !== dto.version)
          fail(
            'OUTBOUND_NOT_DRAFT',
            'Phiếu đã được duyệt hoặc đã thay đổi, vui lòng tải lại',
          );
        await adapters.catalog.validateWarehouse(tx, dto.warehouseId);
        if (dto.projectId)
          await adapters.catalog.validateProject(tx, dto.projectId);
        for (const line of dto.lines)
          await adapters.catalog.validateLine(
            tx,
            line.materialCode,
            line.batchId,
          );
        await adapters.catalog.validateRecipient(tx, dto.recipientId);
        const updated = await tx.goodsIssueNote.updateMany({
          where: { id, status: 'DRAFT', version: dto.version },
          data: {
            recipientId: dto.recipientId,
            issueDate: new Date(dto.issueDate),
            warehouseId: dto.warehouseId,
            projectId: dto.projectId,
            version: dto.version + 1,
          },
        });
        if (!updated.count)
          fail(
            'OUTBOUND_NOT_DRAFT',
            'Phiếu đã được duyệt hoặc đã thay đổi, vui lòng tải lại',
          );
        await tx.goodsIssueDetail.deleteMany({ where: { issueId: id } });
        await tx.goodsIssueDetail.createMany({
          data: dto.lines.map((line) => ({
            issueId: id,
            materialCode: line.materialCode,
            batchId: line.batchId ?? null,
            quantity: quantity(line.quantity),
          })),
        });
        const afterUpdate = this.response(
          await tx.goodsIssueNote.findUniqueOrThrow({
            where: { id },
            include: { details: { include: { material: true } }, warehouse: true, project: true, recipient: true, createdBy: { select: { username: true, fullName: true } } },
          }),
        );
        // Fail-safe: lỗi ghi log không làm hỏng nghiệp vụ sửa phiếu xuất.
        try {
          await tx.auditLog.create({
            data: {
              actorId: actor.id,
              action: 'OUTBOUND_UPDATE',
              entity: 'outbound-voucher',
              entityId: id,
              detail: JSON.parse(
                JSON.stringify({
                  before: this.response(current as never),
                  after: afterUpdate,
                }),
              ) as never,
            },
          });
        } catch {
          // bỏ qua
        }
        return afterUpdate;
      }),
    );
  }

  /**
   * Hủy phiếu chưa ghi sổ (DRAFT hoặc APPROVED).
   *
   * Phiếu đã CONFIRMED đã trừ tồn nên không hủy trực tiếp — phải lập phiếu
   * điều chỉnh/nhập lại; hủy ở đây chỉ áp dụng khi **chưa** có giao dịch
   * tồn kho nào được ghi cho phiếu đó.
   */
  async cancel(actor: AuthUser, id: string, input: CancelOutboundVoucherDto) {
    authorize(actor, 'outbound:create');
    const dto = validated(CancelOutboundVoucherDto, input);
    const reason = dto.cancelReason.trim();
    if (reason.length < 5)
      fail('INVALID_CANCEL_REASON', 'Lý do hủy phiếu phải có ít nhất 5 ký tự');
    return write(() =>
      this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw(
          Prisma.sql`SELECT id FROM goods_issue_notes WHERE id = ${id} FOR UPDATE`,
        );
        const current = await tx.goodsIssueNote.findUnique({
          where: { id },
          include: { details: { include: { material: true } }, warehouse: true, project: true, recipient: true, createdBy: { select: { username: true, fullName: true } } },
        });
        if (!current) missing('OUTBOUND_NOT_FOUND');
        if (!['DRAFT', 'APPROVED'].includes(current.status))
          fail(
            'OUTBOUND_ALREADY_POSTED',
            'Phiếu đã ghi sổ, không thể hủy trực tiếp',
          );
        if (current.version !== dto.version)
          fail(
            'OUTBOUND_CHANGED',
            'Phiếu đã thay đổi, vui lòng tải lại',
          );
        const posted = await tx.inventoryTransaction.count({
          where: {
            sourceType: { in: ['OUTBOUND_VOUCHER', 'GOODS_ISSUE'] },
            sourceId: id,
          },
        });
        if (posted)
          fail(
            'OUTBOUND_ALREADY_POSTED',
            'Phiếu đã ghi sổ, không thể hủy trực tiếp',
          );
        const updated = await tx.goodsIssueNote.updateMany({
          where: { id, status: current.status, version: dto.version },
          data: {
            status: 'CANCELLED',
            cancelReason: reason,
            version: dto.version + 1,
          },
        });
        if (!updated.count)
          fail(
            'OUTBOUND_CHANGED',
            'Phiếu đã thay đổi, vui lòng tải lại',
          );
        const afterCancel = this.response(
          await tx.goodsIssueNote.findUniqueOrThrow({
            where: { id },
            include: { details: { include: { material: true } }, warehouse: true, project: true, recipient: true, createdBy: { select: { username: true, fullName: true } } },
          }),
        );
        // Fail-safe: lỗi ghi log không làm hỏng nghiệp vụ hủy phiếu xuất.
        try {
          await tx.auditLog.create({
            data: {
              actorId: actor.id,
              action: 'OUTBOUND_CANCEL',
              entity: 'outbound-voucher',
              entityId: id,
              detail: JSON.parse(
                JSON.stringify({
                  before: this.response(current as never),
                  after: afterCancel,
                  cancelReason: reason,
                }),
              ) as never,
            },
          });
        } catch {
          // bỏ qua
        }
        return afterCancel;
      }),
    );
  }

  private async scope(
    actor: AuthUser,
  ): Promise<Prisma.GoodsIssueNoteWhereInput> {
    authorize(actor, 'outbound:view');
    if (actor.role !== 'SALES') return {};
    if (!this.adapters?.policy?.salesReadScope) denied();
    const scope = await this.adapters.policy.salesReadScope(actor);
    // A broken adapter must not turn an undefined Prisma filter into full access.
    if (!scope || typeof scope !== 'object' || Array.isArray(scope)) denied();
    return scope;
  }

  async list(actor: AuthUser, input: VoucherQueryDto) {
    const where = await this.scope(actor);
    const { page, pageSize } = validated(VoucherQueryDto, input);
    return this.prisma.$transaction(
      async (tx) => {
        const total = await tx.goodsIssueNote.count({ where });
        const items = await tx.goodsIssueNote.findMany({
          where,
          // G2 SALES (additive): join ten hien thi de vai tro chi co
          // outbound:view van thay ten VT/NCC/cong trinh ma khong can catalog:view.
          include: {
            details: { include: { material: true } },
            warehouse: true,
            project: true,
            recipient: true,
            createdBy: { select: { username: true, fullName: true } },
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          skip: (page - 1) * pageSize,
          take: pageSize,
        });
        return {
          items: items.map((item) => this.response(item as never)),
          total,
          page,
          pageSize,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async get(actor: AuthUser, id: string) {
    const scope = await this.scope(actor);
    const document = await this.prisma.goodsIssueNote.findFirst({
      where: { AND: [scope, { id }] },
      // G2 SALES (additive): nhu list — tra ten hien thi kem theo phieu.
      include: {
        details: { include: { material: true } },
        warehouse: true,
        project: true,
        recipient: true,
        createdBy: { select: { username: true, fullName: true } },
      },
    });
    if (!document) missing('OUTBOUND_NOT_FOUND');
    return this.response(document as never);
  }

  async confirm(actor: AuthUser, id: string) {
    authorize(actor, 'outbound:confirm');
    const adapters = this.configured();
    return write(() =>
      this.prisma.$transaction(async (tx) => {
        // Row lock serializes confirmations of this document; Inventory Core locks balances.
        await tx.$queryRaw(
          Prisma.sql`SELECT id FROM goods_issue_notes WHERE id = ${id} FOR UPDATE`,
        );
        const document = await tx.goodsIssueNote.findUnique({
          where: { id },
          include: { details: { include: { material: true } }, warehouse: true, project: true, recipient: true, createdBy: { select: { username: true, fullName: true } } },
        });
        if (!document) missing('OUTBOUND_NOT_FOUND');
        if (document.status === 'CONFIRMED') return this.response(document);
        if (
          document.status !== 'APPROVED' ||
          !document.approvedById ||
          !document.approvedAt
        ) {
          fail('OUTBOUND_NOT_APPROVED', 'Phiếu xuất chưa được phê duyệt');
        }
        if (
          !adapters.policy ||
          (await adapters.policy.canConfirm(tx, document, actor)) !== true
        ) {
          fail(
            'APPROVAL_UNVERIFIED',
            'Chưa xác minh được phê duyệt, hợp đồng và đối tượng nhận',
          );
        }
        await adapters.catalog.validateWarehouse(tx, document.warehouseId);
        if (document.projectId)
          await adapters.catalog.validateProject(tx, document.projectId);
        if (!document.details.length)
          fail('EMPTY_OUTBOUND', 'Phiếu xuất không có vật tư');
        for (const line of document.details) {
          quantity(line.quantity.toString());
          await adapters.catalog.validateLine(
            tx,
            line.materialCode,
            line.batchId,
          );
        }
        // Core's replay check is scoped to OUTBOUND_VOUCHER. Existing issues
        // backfilled as GOODS_ISSUE already have an independent ledger entry.
        const legacyPosting = await tx.inventoryTransaction.count({
          where: { sourceType: 'GOODS_ISSUE', sourceId: id },
        });
        if (legacyPosting)
          fail('OUTBOUND_ALREADY_POSTED', 'Phiếu xuất đã có giao dịch ghi sổ');
        await this.inventory.postOutbound(
          { context: tx },
          {
            sourceType: 'OUTBOUND_VOUCHER',
            sourceId: document.id,
            warehouseId: document.warehouseId,
            projectId: document.projectId,
            transactionDate: document.issueDate ?? document.createdAt,
            performedById: actor.id,
            lines: document.details.map((line) => ({
              lineKey: line.id,
              materialId: line.materialCode,
              lotId: line.batchId,
              quantity: line.quantity.toFixed(3),
            })),
          },
        );
        const afterConfirm = this.response(
          await tx.goodsIssueNote.update({
            where: { id },
            data: { status: 'CONFIRMED', version: { increment: 1 } },
            include: { details: { include: { material: true } }, warehouse: true, project: true, recipient: true, createdBy: { select: { username: true, fullName: true } } },
          }),
        );
        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            action: 'OUTBOUND_CONFIRM',
            entity: 'outbound-voucher',
            entityId: id,
            detail: JSON.parse(
              JSON.stringify({
                before: this.response(document as never),
                after: afterConfirm,
              }),
            ) as never,
          },
        });
        return afterConfirm;
      }),
    );
  }

  async createRecipient(actor: AuthUser, input: CreateRecipientDto) {
    authorize(actor, 'catalog:manage');
    const dto = validated(CreateRecipientDto, input);
    try {
      return await this.prisma.outboundRecipient.create({
        data: { code: dto.code.trim(), name: dto.name.trim() },
      });
    } catch (error) {
      handleCatalogWriteError(error, 'đối tượng nhận');
    }
  }

  async listRecipients(actor: AuthUser, input: CatalogQueryDto) {
    authorize(actor, 'catalog:view');
    const { page, pageSize, q, isActive } = validated(CatalogQueryDto, input);
    const where: Prisma.OutboundRecipientWhereInput = {};
    if (isActive !== undefined) where.isActive = isActive;
    if (q) {
      const search = escapeCatalogSearch(q.trim());
      where.OR = [
        { code: { contains: search, mode: 'insensitive' } },
        { name: { contains: search, mode: 'insensitive' } },
      ];
    }
    return this.prisma.$transaction(
      async (tx) => {
        const [total, items] = await Promise.all([
          tx.outboundRecipient.count({ where }),
          tx.outboundRecipient.findMany({
            where,
            orderBy: [{ code: 'asc' }, { id: 'asc' }],
            skip: (page - 1) * pageSize,
            take: pageSize,
          }),
        ]);
        return { total, page, pageSize, items };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async findOneRecipient(actor: AuthUser, id: string) {
    authorize(actor, 'catalog:view');
    const record = await this.prisma.outboundRecipient.findUnique({
      where: { id },
    });
    if (!record) catalogNotFound('đối tượng nhận');
    return record;
  }

  async updateRecipient(actor: AuthUser, id: string, input: UpdateRecipientDto) {
    authorize(actor, 'catalog:manage');
    const dto = validated(UpdateRecipientDto, input);
    requireCatalogUpdate(dto);
    const data: Prisma.OutboundRecipientUpdateInput = {};
    if (dto.name !== undefined) data.name = dto.name.trim();
    if (dto.isActive !== undefined) data.isActive = dto.isActive;
    try {
      return await this.prisma.outboundRecipient.update({ where: { id }, data });
    } catch (error) {
      handleCatalogWriteError(error, 'đối tượng nhận');
    }
  }

  async deactivateRecipient(actor: AuthUser, id: string) {
    authorize(actor, 'catalog:manage');
    try {
      return await this.prisma.outboundRecipient.update({
        where: { id },
        data: { isActive: false },
      });
    } catch (error) {
      handleCatalogWriteError(error, 'đối tượng nhận');
    }
  }
  async approve(actor: AuthUser, id: string) {
    authorize(actor, 'outbound:approve');
    if (actor.role !== 'GENERAL_ACCOUNTANT' && actor.role !== 'DIRECTOR') denied();
    const adapters = this.configured();
    return write(() =>
      this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw(
          Prisma.sql`SELECT id FROM goods_issue_notes WHERE id = ${id} FOR UPDATE`,
        );
        const doc = await tx.goodsIssueNote.findUnique({
          where: { id },
          include: { details: { include: { material: true } }, warehouse: true, project: true, recipient: true, createdBy: { select: { username: true, fullName: true } } },
        });
        if (!doc) missing('OUTBOUND_NOT_FOUND');
        // FULL QUYỀN KTT/GĐ (quyết định vận hành 2026-11-18 theo yêu cầu):
        // Kế toán tổng hợp và Giám đốc được duyệt mọi phiếu nháp kể cả
        // phiếu do chính mình tạo. Bỏ chặn SELF_APPROVAL để 1 KTT duy nhất
        // trong QA vẫn duyệt được; vết duyệt (approvedById/At/digest) vẫn
        // lưu đầy đủ để truy vết, confirm vẫn xác minh digest + vai trò.
        if (doc.status !== 'DRAFT')
          fail('OUTBOUND_NOT_DRAFT', 'Phiếu không còn ở trạng thái nháp');
        await adapters.catalog.validateWarehouse(tx, doc.warehouseId);
        for (const line of doc.details) {
          quantity(line.quantity.toString());
          await adapters.catalog.validateLine(
            tx,
            line.materialCode,
            line.batchId,
          );
        }
        const digest = await approvalDigest(tx, doc);
        if (!digest)
          fail(
            'APPROVAL_CONTEXT_MISSING',
            'Cần người nhận đang hoạt động, ngày chứng từ và công trình có hợp đồng',
          );
        const afterApprove = this.response(
          await tx.goodsIssueNote.update({
            where: { id },
            data: {
              status: 'APPROVED',
              approvedById: actor.id,
              approvedAt: new Date(),
              approvalDigest: digest,
              version: { increment: 1 },
            },
            include: { details: { include: { material: true } }, warehouse: true, project: true, recipient: true, createdBy: { select: { username: true, fullName: true } } },
          }),
        );
        // Fail-safe: lỗi ghi log không làm hỏng nghiệp vụ duyệt phiếu xuất.
        try {
          await tx.auditLog.create({
            data: {
              actorId: actor.id,
              action: 'OUTBOUND_APPROVE',
              entity: 'outbound-voucher',
              entityId: id,
              detail: JSON.parse(
                JSON.stringify({
                  before: this.response(doc as never),
                  after: afterApprove,
                }),
              ) as never,
            },
          });
        } catch {
          // bỏ qua
        }
        return afterApprove;
      }),
    );
  }

  private response(document: OutboundDocument) {
    const creator = (document as unknown as { createdBy?: { username?: string; fullName?: string } | null }).createdBy;
    return {
      id: document.id,
      issueNumber: document.issueNumber,
      recipientId: document.recipientId,
      issueDate: document.issueDate,
      createdAt: document.createdAt,
      warehouseId: document.warehouseId,
      // G2 SALES (additive): BE tra kem ten hien thi de FE khong can goi catalog.
      warehouseCode: document.warehouse?.warehouseCode ?? null,
      warehouseName: document.warehouse?.warehouseName ?? null,
      recipientCode: document.recipient?.code ?? null,
      recipientName: document.recipient?.name ?? null,
      projectId: document.projectId,
      projectCode: document.project?.code ?? null,
      projectName: document.project?.name ?? null,
      status: document.status,
      createdById: document.createdById,
      createdByName: creator?.fullName ?? creator?.username ?? null,
      approvedById: document.approvedById,
      approvedAt: document.approvedAt,
      cancelReason: document.cancelReason,
      version: document.version,
      lines: document.details.map((line) => ({
        id: line.id,
        materialCode: line.materialCode,
        batchId: line.batchId,
        quantity: line.quantity.toFixed(3),
        // G2 SALES (additive): ten VT/don vi/nhom doc tu chinh phieu.
        materialName: line.material?.name ?? null,
        materialUnit: line.material?.unit ?? null,
        materialGroup: line.material?.category ?? null,
      })),
    };
  }
}
