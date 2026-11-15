import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

@Injectable()
export class StocktakeCatalogAdapter {
  async validateWarehouse(
    tx: Prisma.TransactionClient,
    idOrCode: string,
  ): Promise<string> {
    await tx.$queryRaw(
      Prisma.sql`SELECT id FROM warehouses WHERE id = ${idOrCode} OR warehouse_code = ${idOrCode} FOR SHARE`,
    );
    const row = await tx.warehouse.findFirst({
      where: { OR: [{ id: idOrCode }, { warehouseCode: idOrCode }] },
      select: { id: true },
    });
    if (!row)
      throw new BadRequestException({
        code: 'INVALID_WAREHOUSE',
        message: 'Kho không tồn tại',
      });
    return row.id;
  }
  async validateLine(
    tx: Prisma.TransactionClient,
    code: string,
    batchIdOrCode?: string | null,
  ): Promise<{ materialCode: string; batchId: string | null }> {
    await tx.$queryRaw(
      Prisma.sql`SELECT code FROM materials WHERE code = ${code} FOR SHARE`,
    );
    const row = await tx.material.findUnique({ where: { code } });
    if (!row?.isActive)
      throw new BadRequestException({
        code: 'INVALID_MATERIAL',
        message: 'Vật tư không hợp lệ',
      });
    if (!batchIdOrCode) return { materialCode: row.code, batchId: null };
    await tx.$queryRaw(
      Prisma.sql`SELECT id FROM batches WHERE id = ${batchIdOrCode} OR batch_code = ${batchIdOrCode} FOR SHARE`,
    );
    const batch = await tx.batch.findFirst({
      where: {
        materialCode: row.code,
        OR: [{ id: batchIdOrCode }, { batchCode: batchIdOrCode }],
      },
      select: { id: true },
    });
    if (!batch)
      throw new BadRequestException({
        code: 'INVALID_BATCH',
        message: 'Lô không thuộc vật tư',
      });
    return { materialCode: row.code, batchId: batch.id };
  }
}
