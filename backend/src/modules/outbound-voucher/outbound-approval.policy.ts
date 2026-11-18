import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';
import type {
  OutboundDocument,
  OutboundPolicyPort,
} from './outbound-voucher.ports';

// Server-created approval evidence for the exact document and current reference data.
export async function approvalDigest(
  tx: Prisma.TransactionClient,
  doc: OutboundDocument,
): Promise<string | null> {
  if (
    !doc.recipientId ||
    !doc.projectId ||
    !doc.issueDate ||
    !doc.details.length
  )
    return null;
  await tx.$queryRaw(
    Prisma.sql`SELECT id FROM project_sites WHERE id = ${doc.projectId} FOR SHARE`,
  );
  await tx.$queryRaw(
    Prisma.sql`SELECT id FROM outbound_recipients WHERE id = ${doc.recipientId} FOR SHARE`,
  );
  const [recipient, project] = await Promise.all([
    tx.outboundRecipient.findUnique({ where: { id: doc.recipientId } }),
    tx.projectSite.findUnique({ where: { id: doc.projectId } }),
  ]);
  if (
    !recipient?.isActive ||
    !project?.isActive ||
    !project.contractNumber?.trim()
  )
    return null;
  return createHash('sha256')
    .update(
      JSON.stringify({
        id: doc.id,
        warehouseId: doc.warehouseId,
        createdById: doc.createdById,
        recipientId: recipient.id,
        recipientCode: recipient.code,
        projectId: project.id,
        contract: project.contractNumber,
        issueDate: doc.issueDate.toISOString(),
        lines: [...doc.details]
          .sort((a, b) => a.id.localeCompare(b.id))
          .map((line) => ({
            id: line.id,
            materialCode: line.materialCode,
            batchId: line.batchId,
            quantity: line.quantity.toFixed(3),
          })),
      }),
    )
    .digest('hex');
}
@Injectable()
export class OutboundApprovalPolicy implements OutboundPolicyPort {
  /**
   * Phase 3 (DESIGN DECISION — Q27 chưa chốt):
   * - Tài liệu xác nhận: SALES được xem đơn xuất (Q18), quy trình KD ký hợp
   *   đồng → KTT/GĐ duyệt theo hợp đồng → kho xác nhận (Q8).
   * - Mô hình dữ liệu hiện tại KHÔNG có liên kết đáng tin cậy Account(SALES)
   *   → Project/Recipient (Account.partnerId chỉ dùng cho SUPPLIER, SALES = null).
   *   Không dùng userId/partnerId một cách máy móc để suy diễn sở hữu hợp đồng.
   * - Quyết định least-privilege: SALES chỉ thấy phiếu đã qua duyệt
   *   (APPROVED/CONFIRMED), ẩn DRAFT nội bộ và CANCELLED. Response đã không
   *   trả giá/digest nên không lộ giá vốn. Khi BA chốt Q27 (scope theo hợp đồng
   *   phụ trách), thay filter này bằng quan hệ hợp đồng cụ thể.
   */
  async salesReadScope(): Promise<Prisma.GoodsIssueNoteWhereInput> {
    return { status: { in: ['APPROVED', 'CONFIRMED'] } };
  }

  async canConfirm(
    tx: Prisma.TransactionClient,
    doc: OutboundDocument,
  ): Promise<boolean> {
    // FULL QUYỀN KTT/GĐ (quyết định vận hành 2026-11-18):
    // cho phép tự duyệt (approvedById === createdById). Vết duyệt vẫn lưu
    // đầy đủ approvedById/At/digest để truy vết; confirm vẫn xác minh
    // vai trò người duyệt + digest khớp nội dung.
    if (
      doc.status !== 'APPROVED' ||
      !doc.approvedById ||
      !doc.approvedAt ||
      !doc.approvalDigest ||
      doc.approvedAt.getTime() > Date.now()
    )
      return false;
    await tx.$queryRaw(
      Prisma.sql`SELECT id FROM accounts WHERE id = ${doc.approvedById} FOR SHARE`,
    );
    const approver = await tx.account.findUnique({
      where: { id: doc.approvedById },
      include: {
        role: { include: { permissions: { include: { permission: true } } } },
      },
    });
    if (
      !approver ||
      approver.status !== 'ACTIVE' ||
      (approver.role.code !== 'GENERAL_ACCOUNTANT' &&
        approver.role.code !== 'DIRECTOR') ||
      !approver.role.permissions.some(
        (row) => row.permission.code === 'outbound:approve',
      )
    )
      return false;
    const digest = await approvalDigest(tx, doc);
    return digest !== null && digest === doc.approvalDigest;
  }
}
