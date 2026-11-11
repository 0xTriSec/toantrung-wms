import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

@Injectable()
export class OutboundCatalogAdapter {
  async validateWarehouse(tx: Prisma.TransactionClient, id: string) {
    await tx.$queryRaw(
      Prisma.sql`SELECT id FROM warehouses WHERE id = ${id} FOR SHARE`,
    );
    if (!(await tx.warehouse.findUnique({ where: { id } })))
      throw new BadRequestException({
        code: 'INVALID_WAREHOUSE',
        message: 'Kho không tồn tại',
      });
  }
  async validateLine(
    tx: Prisma.TransactionClient,
    code: string,
    batchId?: string | null,
  ) {
    await tx.$queryRaw(
      Prisma.sql`SELECT code FROM materials WHERE code = ${code} FOR SHARE`,
    );
    const row = await tx.material.findUnique({ where: { code } });
    if (!row?.isActive)
      throw new BadRequestException({
        code: 'INVALID_MATERIAL',
        message: 'Vật tư không hợp lệ',
      });
    if (batchId) {
      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM batches WHERE id = ${batchId} FOR SHARE`,
      );
      const batch = await tx.batch.findUnique({ where: { id: batchId } });
      if (!batch || batch.materialCode !== code)
        throw new BadRequestException({
          code: 'INVALID_BATCH',
          message: 'Lô không thuộc vật tư',
        });
    }
  }

  async validateProject(tx: Prisma.TransactionClient, id: string) {
    await tx.$queryRaw(
      Prisma.sql`SELECT id FROM project_sites WHERE id = ${id} FOR SHARE`,
    );
    const row = await tx.projectSite.findUnique({ where: { id } });
    if (!row?.isActive)
      throw new BadRequestException({
        code: 'INVALID_PROJECT',
        message: 'Công trình không hợp lệ',
      });
  }
  async validateRecipient(tx: Prisma.TransactionClient, id: string) {
    await tx.$queryRaw(
      Prisma.sql`SELECT id FROM outbound_recipients WHERE id = ${id} FOR SHARE`,
    );
    const row = await tx.outboundRecipient.findUnique({ where: { id } });
    if (!row?.isActive)
      throw new BadRequestException({
        code: 'INVALID_RECIPIENT',
        message: 'Đối tượng nhận không hợp lệ',
      });
  }
}
