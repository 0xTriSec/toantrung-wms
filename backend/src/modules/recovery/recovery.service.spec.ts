import { RecoveryService } from './recovery.service';

function prismaMock(rows: any[] = [], total = 0) {
  return {
    materialReturn: {
      count: jest.fn().mockResolvedValue(total),
      findMany: jest.fn().mockResolvedValue(rows),
      findUnique: jest.fn().mockResolvedValue(rows[0] ?? null),
    },
  };
}

function row() {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    returnNumber: 'TH-001',
    returnDate: new Date('2026-11-01T00:00:00.000Z'),
    status: 'PENDING_PROCESSING',
    note: null,
    returnWarehouse: { warehouseCode: 'THUHOI', warehouseName: 'Kho thu hoi' },
    project: { code: 'CT01', name: 'Cong trinh 01' },
    details: [
      {
        materialCode: 'R_VT01',
        reconciliationQuantity: '10.000',
        materialCondition: 'TOT',
        note: null,
        material: { name: 'Vat tu thu hoi', unit: 'Cai' },
        batch: { batchCode: 'LO1' },
      },
    ],
  };
}

/** Mock tối thiểu cho create(): cần $transaction + các bảng liên quan. */
function createPrismaMock(overrides: Record<string, any> = {}) {
  const tx: any = {
    warehouse: {
      findFirst: jest.fn().mockResolvedValue({
        id: 'w-1',
        warehouseCode: 'THUHOI',
        warehouseType: 'RETURNS',
      }),
    },
    projectSite: {
      findFirst: jest.fn().mockResolvedValue({
        id: 'p-1',
        code: 'CT01',
        isActive: true,
      }),
    },
    material: {
      findFirst: jest.fn().mockResolvedValue({ code: 'R_VT01', isActive: true }),
    },
    batch: { findFirst: jest.fn().mockResolvedValue(null) },
    materialReturn: {
      // findUnique dùng cho 2 mục đích khác nhau trong service:
      //  - kiểm tra trùng số phiếu (trước create) -> null
      //  - đọc lại phiếu vừa tạo (sau create) -> row()
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({ id: 'ret-1' }),
    },
    // Nhật ký hoạt động (BA 2026-11-29 lần 2): module recovery PHẢI ghi audit
    // để `/audit-log` thấy thao tác thu hồi vật tư.
    auditLog: {
      create: jest.fn().mockResolvedValue({ id: 'audit-1' }),
    },
    ...overrides,
  };
  const prisma: any = {
    materialReturn: tx.materialReturn,
    $transaction: jest.fn(async (fn: (t: any) => Promise<any>) => fn(tx)),
    __tx: tx,
  };
  return { prisma, tx };
}

const inventoryMock = () => ({
  postReturn: jest.fn().mockResolvedValue(undefined),
});

const actor = { id: 'u1', permissions: ['recovery:manage'] } as any;

describe('RecoveryService (UC07 read-only)', () => {
  it('list tra ve page + item co quantity 3 so le', async () => {
    const prisma: any = prismaMock([row()], 1);
    const svc = new RecoveryService(prisma, inventoryMock() as any);
    const res: any = await svc.list({ id: 'u1' } as any, { page: 1, pageSize: 20 } as any);
    expect(res.total).toBe(1);
    expect(res.items[0].lines[0].quantity).toBe('10.000');
    expect(res.items[0].warehouseCode).toBe('THUHOI');
  });

  it('findOne 404 khi khong co phieu', async () => {
    const prisma: any = {
      materialReturn: { findUnique: jest.fn().mockResolvedValue(null) },
    };
    const svc = new RecoveryService(prisma, inventoryMock() as any);
    await expect(
      svc.findOne({ id: 'u1' } as any, '11111111-1111-4111-8111-111111111111'),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('summary khong throw khi DB trong', async () => {
    const prisma: any = prismaMock([], 0);
    const svc = new RecoveryService(prisma, inventoryMock() as any);
    const res = await svc.summary({ id: 'u1' } as any);
    expect(res.total).toBe(0);
    expect(res.recent).toEqual([]);
  });
});

/**
 * BA 2026-11-29 — Phiếu thu hồi vật tư về kho thu hồi.
 * KHÔNG có nhà cung cấp; bắt buộc có công trình + kho thu hồi.
 */
describe('RecoveryService.create — phiếu thu hồi (BA 2026-11-29)', () => {
  const validDto = {
    returnNumber: 'TH2026000001',
    warehouseId: 'THUHOI',
    returnDate: '2026-11-29',
    projectId: 'CT01',
    lines: [{ materialCode: 'R_VT01', quantity: '10', materialCondition: 'usable' }],
  };

  it('tao phieu va ghi ton kho thu hoi trong cung transaction', async () => {
    const { prisma, tx } = createPrismaMock();
    // Lần 1 findUnique = check trùng số phiếu (null), lần 2 = đọc phiếu vừa tạo.
    tx.materialReturn.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(row());
    const inventory = inventoryMock();
    const svc = new RecoveryService(prisma, inventory as any);

    const res: any = await svc.create(actor, validDto as any);

    expect(tx.materialReturn.create).toHaveBeenCalledTimes(1);
    const createArg = tx.materialReturn.create.mock.calls[0][0];
    // Không có supplierId trong bảng material_returns.
    expect(createArg.data).not.toHaveProperty('supplierId');
    expect(createArg.data.projectId).toBe('p-1');
    expect(createArg.data.returnWarehouseId).toBe('w-1');
    expect(createArg.data.returnedById).toBe('u1');
    expect(createArg.data.details.create).toHaveLength(1);
    expect(createArg.data.details.create[0].materialCode).toBe('R_VT01');

    // Ghi tồn đúng chiều RETURN vào kho thu hồi.
    expect(inventory.postReturn).toHaveBeenCalledTimes(1);
    const postArg = inventory.postReturn.mock.calls[0][1];
    expect(postArg.sourceType).toBe('MATERIAL_RETURN');
    expect(postArg.warehouseId).toBe('w-1');
    expect(postArg.projectId).toBe('p-1');
    expect(postArg.lines[0]).toMatchObject({
      materialId: 'R_VT01',
      quantity: '10',
      lotId: null,
    });

    expect(res.id).toBe('11111111-1111-4111-8111-111111111111');
  });

  /**
   * HỒI QUY (BA 2026-11-29 lần 2): module recovery PHẢI ghi audit log.
   *
   * Vì sao: `/audit-log` đọc bảng `audit_logs`. Trước đây module recovery
   * KHÔNG ghi audit -> mọi thao tác thu hồi vật tư VÔ HÌNH với kế toán
   * (không ai thấy ai đã thu hồi vật tư gì, công trình nào).
   *
   * Audit PHẢI ghi trong CÙNG transaction với `materialReturn.create` +
   * `postReturn` -> nếu ghi audit lỗi thì rollback cả phiếu (không để lệch
   * sổ cái với nhật ký).
   */
  it('ghi audit RECOVERY_RETURN_CREATE trong cung transaction', async () => {
    const { prisma, tx } = createPrismaMock();
    tx.materialReturn.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(row());
    const svc = new RecoveryService(prisma, inventoryMock() as any);

    await svc.create(actor, validDto as any);

    expect(tx.auditLog.create).toHaveBeenCalledTimes(1);
    const auditArg = tx.auditLog.create.mock.calls[0][0];
    expect(auditArg.data).toMatchObject({
      actorId: 'u1',
      action: 'RECOVERY_RETURN_CREATE',
      entity: 'recovery-return',
    });
    expect(auditArg.data.entityId).toBeTruthy();

    // Detail phải chứa đủ để FE hiển thị: số phiếu, trạng thái, kho, công trình.
    const detail = auditArg.data.detail as {
      after: Record<string, unknown>;
    };
    expect(detail.after.returnNumber).toBe('TH2026000001');
    expect(detail.after.status).toBe('PENDING_PROCESSING');
    expect(detail.after.warehouseCode).toBe('THUHOI');
    expect(detail.after.projectCode).toBe('CT01');
    expect(Array.isArray(detail.after.lines)).toBe(true);
  });

  /**
   * HỒI QUY: audit PHẢI nằm trong cùng transaction — lỗi ghi audit thì
   * rollback cả phiếu thu hồi (không để lệch sổ cái với nhật ký).
   */
  it('ghi audit trong cung transaction (khong tao transaction rieng)', async () => {
    const { prisma, tx } = createPrismaMock();
    tx.materialReturn.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(row());
    const svc = new RecoveryService(prisma, inventoryMock() as any);

    await svc.create(actor, validDto as any);

    // Chỉ MỘT lần gọi $transaction -> audit + phiếu + ghi tồn cùng transaction.
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.auditLog.create).toHaveBeenCalledTimes(1);
  });

  it('tu choi kho khong phai kho thu hoi', async () => {
    const { prisma, tx } = createPrismaMock();
    tx.warehouse.findFirst = jest.fn().mockResolvedValue({
      id: 'w-2',
      warehouseCode: 'KCTY',
      warehouseType: 'NORMAL',
    });
    const svc = new RecoveryService(prisma, inventoryMock() as any);

    await expect(svc.create(actor, validDto as any)).rejects.toMatchObject({
      status: 400,
      response: { code: 'INVALID_RECOVERY_WAREHOUSE' },
    });
  });

  it('tu choi cong trinh khong hop le', async () => {
    const { prisma, tx } = createPrismaMock();
    tx.projectSite.findFirst = jest.fn().mockResolvedValue(null);
    const svc = new RecoveryService(prisma, inventoryMock() as any);

    await expect(svc.create(actor, validDto as any)).rejects.toMatchObject({
      status: 400,
      response: { code: 'INVALID_PROJECT' },
    });
  });

  it('tu choi vat tu khong hop le', async () => {
    const { prisma, tx } = createPrismaMock();
    tx.material.findFirst = jest.fn().mockResolvedValue(null);
    const svc = new RecoveryService(prisma, inventoryMock() as any);

    await expect(svc.create(actor, validDto as any)).rejects.toMatchObject({
      status: 400,
      response: { code: 'INVALID_MATERIAL' },
    });
  });

  it('tu choi so phieu trung', async () => {
    const { prisma, tx } = createPrismaMock();
    tx.materialReturn.findUnique = jest.fn().mockResolvedValue({ id: 'existing' });
    const svc = new RecoveryService(prisma, inventoryMock() as any);

    await expect(svc.create(actor, validDto as any)).rejects.toMatchObject({
      status: 409,
      response: { code: 'DOCUMENT_EXISTS' },
    });
  });

  it('tu choi thieu quyen recovery:manage', async () => {
    const { prisma } = createPrismaMock();
    const svc = new RecoveryService(prisma, inventoryMock() as any);

    await expect(
      svc.create({ id: 'u1', permissions: ['journal:view'] } as any, validDto as any),
    ).rejects.toMatchObject({ status: 403 });
  });

  it('tu choi so luong khong hop le', async () => {
    const { prisma } = createPrismaMock();
    const svc = new RecoveryService(prisma, inventoryMock() as any);

    await expect(
      svc.create(actor, { ...validDto, lines: [{ materialCode: 'R_VT01', quantity: '0' }] } as any),
    ).rejects.toMatchObject({ status: 400 });
  });
});

/**
 * BA 2026-11-29 lần 6 — ĐIỀU CHỈNH PHIẾU THU HỒI (sửa tại chỗ).
 *
 * Hợp đồng đã chốt sau khi BA phản ánh:
 *  - Số chứng từ GIỮ NGUYÊN (không có `returnNumber` trong DTO -> không thể đổi).
 *  - Sửa TẠI CHỖ `material_returns` (KHÔNG tạo phiếu mới).
 *  - ĐẢO bút toán tồn kho cũ rồi ghi lại bút toán mới (để sổ cái khớp).
 *  - Ghi `audit_logs` action `RECOVERY_RETURN_UPDATE` kèm before/after ->
 *    `/audit-log` hiện đúng thao tác "Điều chỉnh phiếu thu hồi".
 */
describe('RecoveryService.update — điều chỉnh phiếu thu hồi tại chỗ (BA lần 6)', () => {
  const validDto = {
    warehouseId: 'THUHOI',
    returnDate: '2026-11-29',
    projectId: 'CT01',
    lines: [{ materialCode: 'R_VT01', quantity: '12', materialCondition: 'usable' }],
  };

  /** Phiếu gốc + bút toán RETURN đã ghi (mô phỏng dữ liệu thật). */
  function existingRow() {
    return {
      ...row(),
      inventoryTransactions: [
        {
          warehouseId: 'w-1',
          materialCode: 'R_VT01',
          batchId: null,
          quantity: { plus: (v: any) => v, toString: () => '10' },
          transactionType: 'RETURN',
        },
      ],
    };
  }

  /** Mock transaction cho update(): cần thêm các bảng bị gọi. */
  function updatePrismaMock() {
    const base = createPrismaMock();
    const tx: any = base.tx;
    tx.materialReturn.findUnique = jest
      .fn()
      // Lần 1: nạp phiếu gốc (kèm inventoryTransactions)
      .mockResolvedValueOnce(existingRow())
      // Lần 2: đọc lại phiếu sau khi cập nhật
      .mockResolvedValueOnce({ ...row(), details: [{ ...row().details[0], reconciliationQuantity: '12.000' }] });
    tx.materialReturn.update = jest.fn().mockResolvedValue({ id: 'ret-1' });
    tx.materialReturnDetail = {
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    };
    tx.inventoryTransaction = {
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    };
    // Đảo bút toán: raw UPDATE inventories
    tx.$queryRaw = jest.fn().mockResolvedValue([{ closing_stock: { toString: () => '0' } }]);
    return base;
  }

  it('sua tai cho: KHONG tao phieu moi (khong goi materialReturn.create)', async () => {
    const { prisma, tx } = updatePrismaMock();
    const inventory = inventoryMock();
    const svc = new RecoveryService(prisma, inventory as any);

    await svc.update(actor, 'ret-1', validDto as any);

    expect(tx.materialReturn.create).not.toHaveBeenCalled();
    expect(tx.materialReturn.update).toHaveBeenCalledTimes(1);
  });

  it('GIU NGUYEN so chung tu: update khong set returnNumber', async () => {
    const { prisma, tx } = updatePrismaMock();
    const svc = new RecoveryService(prisma, inventoryMock() as any);

    await svc.update(actor, 'ret-1', validDto as any);

    const updateArg = tx.materialReturn.update.mock.calls[0][0];
    expect(updateArg.where).toEqual({ id: 'ret-1' });
    // Số chứng từ KHÔNG được đổi (đổi = sinh chứng từ khác).
    expect(updateArg.data.returnNumber).toBeUndefined();
    expect(updateArg.data.projectId).toBe('p-1');
    expect(updateArg.data.returnWarehouseId).toBe('w-1');
    expect(updateArg.data.details.create).toHaveLength(1);
    expect(updateArg.data.details.create[0].reconciliationQuantity.toString()).toBe('12');
  });

  it('DAO but toan ton kho cu (tru ton) truoc khi ghi but toan moi', async () => {
    const { prisma, tx } = updatePrismaMock();
    const inventory = inventoryMock();
    const svc = new RecoveryService(prisma, inventory as any);

    await svc.update(actor, 'ret-1', validDto as any);

    // Đã đảo bút toán cũ (UPDATE inventories giảm tồn) và xoá bút toán cũ.
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(tx.inventoryTransaction.deleteMany).toHaveBeenCalledWith({
      where: { sourceType: 'MATERIAL_RETURN', sourceId: 'ret-1' },
    });
    expect(tx.materialReturnDetail.deleteMany).toHaveBeenCalledWith({
      where: { returnId: 'ret-1' },
    });
  });

  it('ghi lai but toan moi theo du lieu sau dieu chinh', async () => {
    const { prisma } = updatePrismaMock();
    const inventory = inventoryMock();
    const svc = new RecoveryService(prisma, inventory as any);

    await svc.update(actor, 'ret-1', validDto as any);

    expect(inventory.postReturn).toHaveBeenCalledTimes(1);
    const postArg = inventory.postReturn.mock.calls[0][1];
    expect(postArg.sourceType).toBe('MATERIAL_RETURN');
    expect(postArg.sourceId).toBe('ret-1');
    expect(postArg.lines[0]).toMatchObject({
      materialId: 'R_VT01',
      quantity: '12',
      lotId: null,
    });
  });

  it('ghi audit RECOVERY_RETURN_UPDATE voi before/after de /audit-log hien dung', async () => {
    const { prisma, tx } = updatePrismaMock();
    const svc = new RecoveryService(prisma, inventoryMock() as any);

    await svc.update(actor, 'ret-1', validDto as any);

    expect(tx.auditLog.create).toHaveBeenCalledTimes(1);
    const auditArg = tx.auditLog.create.mock.calls[0][0];
    expect(auditArg.data).toMatchObject({
      actorId: 'u1',
      action: 'RECOVERY_RETURN_UPDATE',
      entity: 'recovery-return',
      entityId: 'ret-1',
    });
    const detail = auditArg.data.detail as {
      before: { returnNumber?: string; lines?: Array<{ quantity?: unknown }> };
      after: { returnNumber?: string; lines?: Array<{ quantity?: unknown }> };
    };
    // Số chứng từ phải CÓ trong before/after để FE hiện "MÃ THAM CHIẾU".
    expect(detail.before.returnNumber).toBe('TH-001');
    expect(detail.after.returnNumber).toBe('TH-001');
    expect(Array.isArray(detail.before.lines)).toBe(true);
    expect(Array.isArray(detail.after.lines)).toBe(true);
    // Số lượng phải khác nhau để FE so sánh được giá trị cũ/mới.
    expect(String(detail.before.lines?.[0]?.quantity)).not.toBe(
      String(detail.after.lines?.[0]?.quantity),
    );
  });

  it('audit ghi trong cung transaction (khong tao transaction rieng)', async () => {
    const { prisma } = updatePrismaMock();
    const svc = new RecoveryService(prisma, inventoryMock() as any);

    await svc.update(actor, 'ret-1', validDto as any);

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('tu choi khi phieu thu hoi da huy', async () => {
    const { prisma, tx } = updatePrismaMock();
    tx.materialReturn.findUnique = jest
      .fn()
      .mockResolvedValueOnce({ ...existingRow(), status: 'CANCELLED' });
    const svc = new RecoveryService(prisma, inventoryMock() as any);

    await expect(svc.update(actor, 'ret-1', validDto as any)).rejects.toMatchObject({
      status: 400,
      response: { code: 'RECOVERY_RETURN_CANCELLED' },
    });
  });

  it('404 khi khong tim thay phieu thu hoi', async () => {
    const { prisma, tx } = updatePrismaMock();
    tx.materialReturn.findUnique = jest.fn().mockResolvedValueOnce(null);
    const svc = new RecoveryService(prisma, inventoryMock() as any);

    await expect(svc.update(actor, 'ret-1', validDto as any)).rejects.toMatchObject({
      status: 404,
    });
  });

  it('tu choi thieu quyen recovery:manage', async () => {
    const { prisma } = updatePrismaMock();
    const svc = new RecoveryService(prisma, inventoryMock() as any);

    await expect(
      svc.update({ id: 'u1', permissions: ['journal:view'] } as any, 'ret-1', validDto as any),
    ).rejects.toMatchObject({ status: 403 });
  });

  it('tu choi so luong khong hop le', async () => {
    const { prisma } = updatePrismaMock();
    const svc = new RecoveryService(prisma, inventoryMock() as any);

    await expect(
      svc.update(actor, 'ret-1', { ...validDto, lines: [{ materialCode: 'R_VT01', quantity: '0' }] } as any),
    ).rejects.toMatchObject({ status: 400 });
  });
});

describe('RecoveryService.suggestMaterials — gợi ý vật tư thu hồi', () => {
  it('goi y vat tu ton tai trong kho thu hoi', async () => {
    const prisma: any = {
      inventory: {
        findMany: jest.fn().mockResolvedValue([
          {
            materialCode: 'R_Q2HI_DEMO',
            closingStock: '37.000',
            warehouse: { warehouseCode: 'THUHOI' },
            material: { name: 'Module Q2H indoor_DEMO', unit: 'Cai' },
          },
        ]),
      },
      inventoryTransaction: { findMany: jest.fn().mockResolvedValue([]) },
      projectSite: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    const svc = new RecoveryService(prisma, inventoryMock() as any);

    const res = await svc.suggestMaterials(actor, {});
    expect(res).toHaveLength(1);
    expect(res[0].materialCode).toBe('R_Q2HI_DEMO');
    expect(res[0].availableQuantity).toBe('37.000');
    expect(res[0].warehouseCode).toBe('THUHOI');
  });

  it('goi y them vat tu da xuat cho cong trinh', async () => {
    const prisma: any = {
      inventory: { findMany: jest.fn().mockResolvedValue([]) },
      inventoryTransaction: {
        findMany: jest.fn().mockResolvedValue([
          {
            materialCode: 'R_XUAT',
            projectId: 'p-1',
            project: { code: 'CT01', name: 'Cong trinh 01' },
          },
        ]),
      },
      projectSite: {
        findFirst: jest.fn().mockResolvedValue({ code: 'CT01', name: 'Cong trinh 01' }),
      },
    };
    const svc = new RecoveryService(prisma, inventoryMock() as any);

    const res = await svc.suggestMaterials(actor, { projectId: 'CT01' });
    expect(res).toHaveLength(1);
    expect(res[0].materialCode).toBe('R_XUAT');
    expect(res[0].projectCode).toBe('CT01');
    expect(res[0].availableQuantity).toBe('0');
  });

  it('khong loi khi DB loi (tra ve danh sach rong)', async () => {
    const prisma: any = {
      inventory: { findMany: jest.fn().mockRejectedValue(new Error('boom')) },
      inventoryTransaction: { findMany: jest.fn().mockRejectedValue(new Error('boom')) },
      projectSite: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    const svc = new RecoveryService(prisma, inventoryMock() as any);

    await expect(svc.suggestMaterials(actor, {})).resolves.toEqual([]);
  });
});

/**
 * BA 2026-11-29 — Gợi ý vật tư thu hồi THEO CÔNG TRÌNH.
 *
 * Nhu cầu BA: "Công trình đó đã nhập gì? thì hiển thị gợi ý những cái đã
 * nhập đó để thu hồi lại, không cần điền thủ công".
 */
describe('RecoveryService.suggestProjectMaterials — gợi ý theo công trình', () => {
  function projectMock(overrides: Record<string, any> = {}) {
    return {
      projectSite: {
        findFirst: jest.fn().mockResolvedValue({ id: 'p-1', code: 'CT01' }),
      },
      goodsIssueNote: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'gi-1',
            details: [
              { materialCode: 'VT_XUAT', quantity: '100', batch: { batchCode: 'LO1' } },
              { materialCode: 'VT_DA_THU_HOI', quantity: '40', batch: null },
            ],
          },
        ]),
      },
      goodsReceiptNote: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'gr-1',
            details: [{ materialCode: 'VT_NHAP', quantity: '20', batch: null }],
          },
        ]),
      },
      materialReturn: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'mr-1',
            details: [{ materialCode: 'VT_DA_THU_HOI', reconciliationQuantity: '30', batch: null }],
          },
        ]),
      },
      inventory: {
        findMany: jest.fn().mockResolvedValue([
          { materialCode: 'VT_DA_THU_HOI', closingStock: '5', batch: null, material: null },
        ]),
      },
      material: {
        findMany: jest.fn().mockResolvedValue([
          { code: 'VT_XUAT', name: 'Vat tu xuat', unit: 'Cai' },
          { code: 'VT_DA_THU_HOI', name: 'Vat tu da thu hoi', unit: 'Cai' },
          { code: 'VT_NHAP', name: 'Vat tu nhap', unit: 'Cai' },
        ]),
      },
      ...overrides,
    } as any;
  }

  it('goi y vat tu da xuat cho cong trinh kem so luong con thu hoi duoc', async () => {
    const svc = new RecoveryService(projectMock(), inventoryMock() as any);

    const res = await svc.suggestProjectMaterials(actor, 'CT01');

    const byCode = new Map(res.map((item) => [item.materialCode, item]));
    expect(byCode.get('VT_XUAT')).toMatchObject({
      issuedQuantity: '100.000',
      returnedQuantity: '0.000',
      recoverableQuantity: '100.000',
      materialName: 'Vat tu xuat',
      unit: 'Cai',
      suggestedLotCode: 'LO1',
    });
    // Đã thu hồi 30/100 -> còn 70.
    expect(byCode.get('VT_DA_THU_HOI')).toMatchObject({
      issuedQuantity: '40.000',
      returnedQuantity: '30.000',
      recoverableQuantity: '10.000',
      availableQuantity: '5.000',
    });
    // Vật tư chỉ nhập cho công trình (chưa xuất) -> không thu hồi được.
    expect(byCode.get('VT_NHAP')).toMatchObject({
      issuedQuantity: '0.000',
      recoverableQuantity: '0.000',
    });
  });

  it('sap xep vat tu con thu hoi duoc len dau', async () => {
    const svc = new RecoveryService(projectMock(), inventoryMock() as any);

    const res = await svc.suggestProjectMaterials(actor, 'CT01');

    expect(res[0].materialCode).toBe('VT_XUAT');
  });

  it('tra ve rong khi cong trinh chua co vat tu nao', async () => {
    const prisma = projectMock({
      goodsIssueNote: { findMany: jest.fn().mockResolvedValue([]) },
      goodsReceiptNote: { findMany: jest.fn().mockResolvedValue([]) },
      materialReturn: { findMany: jest.fn().mockResolvedValue([]) },
    });
    const svc = new RecoveryService(prisma, inventoryMock() as any);

    await expect(svc.suggestProjectMaterials(actor, 'CT01')).resolves.toEqual([]);
  });

  it('tu choi cong trinh khong hop le', async () => {
    const prisma = projectMock({
      projectSite: { findFirst: jest.fn().mockResolvedValue(null) },
    });
    const svc = new RecoveryService(prisma, inventoryMock() as any);

    await expect(svc.suggestProjectMaterials(actor, 'CT_KHONG_CO')).rejects.toMatchObject({
      status: 400,
      response: { code: 'INVALID_PROJECT' },
    });
  });

  it('tu choi thieu ma cong trinh', async () => {
    const svc = new RecoveryService(projectMock(), inventoryMock() as any);

    await expect(svc.suggestProjectMaterials(actor, '  ')).rejects.toMatchObject({
      status: 400,
      response: { code: 'INVALID_PROJECT' },
    });
  });

  it('tu choi thieu quyen recovery:manage', async () => {
    const svc = new RecoveryService(projectMock(), inventoryMock() as any);

    await expect(
      svc.suggestProjectMaterials({ id: 'u1', permissions: ['journal:view'] } as any, 'CT01'),
    ).rejects.toMatchObject({ status: 403 });
  });
});

/**
 * BA 2026-11-30 — HỦY phiếu thu hồi tại chỗ.
 *
 * Phiếu thu hồi đã cộng tồn tại kho THUHOI. Hủy phải ĐẢO bút toán trong cùng
 * transaction, giữ nguyên `returnNumber` và ghi audit để /audit-log có vết.
 */
describe('RecoveryService.cancel — hủy phiếu thu hồi (BA 2026-11-30)', () => {
  const id = '11111111-1111-4111-8111-111111111111';

  function cancelPrismaMock(alreadyCancelled = false, overrides: Record<string, any> = {}) {
    const sourceRow = {
      ...row(),
      id,
      status: alreadyCancelled ? 'CANCELLED' : 'PENDING_PROCESSING',
      inventoryTransactions: [
        {
          warehouseId: 'w-1',
          materialCode: 'R_VT01',
          batchId: null,
          // Prisma.Decimal thực có .plus(); mock tối thiểu cho helper gộp.
          quantity: { plus: jest.fn().mockReturnValue('10'), toString: () => '10' },
          transactionType: 'RETURN',
        },
      ],
    };
    const cancelledRow = { ...sourceRow, status: 'CANCELLED' };
    const tx: any = {
      materialReturn: {
        findUnique: jest.fn().mockResolvedValue(sourceRow),
        update: jest.fn().mockResolvedValue(cancelledRow),
      },
      materialReturnDetail: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
      inventoryTransaction: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
      auditLog: { create: jest.fn().mockResolvedValue({ id: 'audit-cancel' }) },
      $queryRaw: jest.fn().mockResolvedValue([{ closing_stock: '0' }]),
      ...overrides,
    };
    const prisma: any = {
      $transaction: jest.fn(async (fn: (t: any) => Promise<any>) => fn(tx)),
      __tx: tx,
    };
    return { prisma, tx };
  }

  it('dao ton, doi status CANCELLED, giu so chung tu va ghi audit', async () => {
    const { prisma, tx } = cancelPrismaMock();
    const svc = new RecoveryService(prisma, inventoryMock() as any);

    const res: any = await svc.cancel(actor, id, 'Huy do nham cong trinh');

    expect(tx.$queryRaw).toHaveBeenCalledTimes(1); // UPDATE inventories (dao RETURN)
    expect(tx.inventoryTransaction.deleteMany).toHaveBeenCalledWith({
      where: { sourceType: 'MATERIAL_RETURN', sourceId: id },
    });
    expect(tx.materialReturnDetail.deleteMany).not.toHaveBeenCalled(); // giữ dòng để phiếu vẫn hiện trong bảng kê
    // Khong co lenh xoa header va khong doi returnNumber.
    expect(tx.materialReturn.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id }, data: { status: 'CANCELLED' } }),
    );
    expect(res.returnNumber).toBe('TH-001');
    expect(tx.auditLog.create).toHaveBeenCalledTimes(1);
    const audit = tx.auditLog.create.mock.calls[0][0].data;
    expect(audit.action).toBe('RECOVERY_RETURN_CANCEL');
    expect(audit.entity).toBe('recovery-return');
    expect(audit.detail.before.status).toBe('PENDING_PROCESSING');
    expect(audit.detail.after.status).toBe('CANCELLED');
    expect(audit.detail.reason).toBe('Huy do nham cong trinh');
  });

  it('tu choi huy phieu da huy (khong dao ton lan 2)', async () => {
    const { prisma, tx } = cancelPrismaMock(true);
    // Lần đầu service đọc phiếu CANCELLED từ DB.
    const svc = new RecoveryService(prisma, inventoryMock() as any);

    await expect(svc.cancel(actor, id)).rejects.toMatchObject({
      response: { code: 'RECOVERY_RETURN_CANCELLED' },
    });
    expect(tx.$queryRaw).not.toHaveBeenCalled();
  });

  it('tu choi thieu quyen recovery:manage', async () => {
    const { prisma } = cancelPrismaMock();
    const svc = new RecoveryService(prisma, inventoryMock() as any);
    await expect(
      svc.cancel({ id: 'u1', permissions: ['journal:view'] } as any, id),
    ).rejects.toMatchObject({ status: 403 });
  });
});
