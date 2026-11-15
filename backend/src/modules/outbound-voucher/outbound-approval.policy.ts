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
  async canConfirm(
    tx: Prisma.TransactionClient,
    doc: OutboundDocument,
  ): Promise<boolean> {
    if (
      doc.status !== 'APPROVED' ||
      !doc.approvedById ||
      !doc.approvedAt ||
      !doc.approvalDigest ||
      doc.approvedById === doc.createdById ||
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
