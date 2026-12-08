import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { assertQuantityTypeAllowed } from '../../common/quantity-type.guard';
import type { CreateInboundVoucherDto } from './inbound-voucher.dto';
import type { Transaction } from './inbound-voucher.ports';

/**
 * Catalog thật cho phiếu nhập (BA UC02 + enterprise-requirements §3).
 * Validate trong đúng transaction của chứng từ, không đọc ngoài tx.
 * Resolve linh hoạt id HOẶC mã (warehouseCode/material code/supplier code/project code/batchCode).
 */
@Injectable()
export class InboundCatalogAdapter {
  private client(tx: Transaction): Prisma.TransactionClient {
    if (!tx?.context) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'INVALID_INVENTORY_CONTEXT',
        message: 'Thiếu transaction chứng từ',
      });
    }
    return tx.context;
  }

  async validateWarehouse(tx: Transaction, idOrCode: string): Promise<string> {
    const client = this.client(tx);
    await client.$queryRaw(
      Prisma.sql`SELECT id FROM warehouses WHERE id = ${idOrCode} OR warehouse_code = ${idOrCode} FOR SHARE`,
    );
    const row = await client.warehouse.findFirst({
      where: { OR: [{ id: idOrCode }, { warehouseCode: idOrCode }] },
      select: { id: true },
    });
    if (!row) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'INVALID_WAREHOUSE',
        message: 'Kho không tồn tại',
      });
    }
    return row.id;
  }

  async validateSupplier(tx: Transaction, idOrCode: string): Promise<string> {
    const client = this.client(tx);
    await client.$queryRaw(
      Prisma.sql`SELECT id FROM suppliers WHERE id = ${idOrCode} OR code = ${idOrCode} FOR SHARE`,
    );
    const row = await client.supplier.findFirst({
      where: { OR: [{ id: idOrCode }, { code: idOrCode }] },
      select: { id: true, isActive: true },
    });
    if (!row?.isActive) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'INVALID_SUPPLIER',
        message: 'Nhà cung cấp không hợp lệ',
      });
    }
    return row.id;
  }

  async validateProject(
    tx: Transaction,
    idOrCode: string,
  ): Promise<string> {
    const client = this.client(tx);
    await client.$queryRaw(
      Prisma.sql`SELECT id FROM project_sites WHERE id = ${idOrCode} OR code = ${idOrCode} FOR SHARE`,
    );
    const row = await client.projectSite.findFirst({
      where: { OR: [{ id: idOrCode }, { code: idOrCode }] },
      select: { id: true, isActive: true },
    });
    if (!row?.isActive) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'INVALID_PROJECT',
        message: 'Công trình không hợp lệ',
      });
    }
    return row.id;
  }

  async validateLine(
    tx: Transaction,
    materialIdOrCode: string,
    lotIdOrCode?: string | null,
    quantity?: string,
    supplierId?: string,
  ): Promise<{ materialCode: string; batchId: string | null }> {
    const client = this.client(tx);
    if (quantity !== undefined) {
      if (
        typeof quantity !== 'string' ||
        !/^(?:0|[1-9]\d{0,14})(?:\.\d{1,3})?$/.test(quantity)
      ) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'INVALID_QUANTITY',
          message:
            'Số lượng phải là số thập phân dương, tối đa 15 chữ số nguyên và 3 chữ số lẻ',
        });
      }
      const value = new Prisma.Decimal(quantity);
      if (value.lessThanOrEqualTo(0)) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'INVALID_QUANTITY',
          message: 'Số lượng phải lớn hơn 0',
        });
      }
    }
    await client.$queryRaw(
      Prisma.sql`SELECT code FROM materials WHERE code = ${materialIdOrCode} OR id = ${materialIdOrCode} FOR SHARE`,
    );
    const material = await client.material.findFirst({
      where: {
        OR: [{ id: materialIdOrCode }, { code: materialIdOrCode }],
      },
      select: { code: true, isActive: true },
    });
    if (!material?.isActive) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'INVALID_MATERIAL',
        message: 'Vật tư không hợp lệ',
      });
    }
    // H1 (BA 2026-12-07): báo lỗi SỚM khi tạo/sửa phiếu nháp — vật tư
    // `INTEGER` không được nhập bằng số thập phân. Cờ `ENFORCE_QUANTITY_TYPE`
    // mặc định TẮT (xem `common/quantity-type.ts`).
    if (quantity !== undefined) {
      await assertQuantityTypeAllowed(client, [
        {
          materialCode: material.code,
          quantity,
          lineLabel: material.code,
        },
      ]);
    }
    const lotCode = (lotIdOrCode ?? '').trim();
    if (!lotCode) return { materialCode: material.code, batchId: null };
    await client.$queryRaw(
      Prisma.sql`SELECT id FROM batches WHERE id = ${lotCode} OR batch_code = ${lotCode} FOR SHARE`,
    );
    const batch = await client.batch.findFirst({
      where: {
        materialCode: material.code,
        OR: [{ id: lotCode }, { batchCode: lotCode }],
      },
      select: { id: true },
    });
    if (batch) return { materialCode: material.code, batchId: batch.id };
    // Nghiệp vụ đã chốt: "Mã lô do Kế toán kho tự nhập" — lô mới chưa có
    // trong danh mục được tự tạo trong cùng transaction chứng từ, thay vì
    // trả 400 INVALID_BATCH bắt người dùng phải nhập lô cũ.
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(lotCode);
    if (isUuid) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'INVALID_BATCH',
        message: 'Lô không thuộc vật tư',
      });
    }
    if (lotCode.length > 100) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'INVALID_BATCH',
        message: 'Mã lô tối đa 100 ký tự',
      });
    }
    if (!supplierId) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'INVALID_BATCH',
        message: 'Thiếu nhà cung cấp để tạo lô mới',
      });
    }
    const created = await client.batch.create({
      data: {
        batchCode: lotCode,
        materialCode: material.code,
        supplierId,
      },
      select: { id: true },
    });
    return { materialCode: material.code, batchId: created.id };
  }

  /** Validate toàn bộ DTO nhập kho (dùng cho cả create/update/confirm). */
  async validate(
    tx: Transaction,
    data: CreateInboundVoucherDto,
  ): Promise<void> {
    await this.validateWarehouse(tx, data.warehouseId);
    const supplierId = await this.validateSupplier(tx, data.supplierId);
    if (data.projectId) await this.validateProject(tx, data.projectId);
    for (const line of data.lines) {
      await this.validateLine(tx, line.materialId, line.lotId, line.quantity, supplierId);
    }
  }
}
