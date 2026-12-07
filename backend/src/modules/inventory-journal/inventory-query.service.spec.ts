import { InventoryQueryService } from './inventory-query.service';
import {
  InventoryMovement,
  InventoryQuerySource,
} from './inventory-query.ports';
import { InventoryQueryDto, JournalQueryDto } from './inventory-query.dto';

const movement = (values: Partial<InventoryMovement>): InventoryMovement => ({
  id: '1',
  sequence: '1',
  documentDate: '2026-11-01',
  documentNumber: 'PN001',
  operationType: 'PURCHASE',
  direction: 'IN',
  quantity: '100',
  materialCode: 'VT001',
  materialName: 'Vật tư mẫu',
  unit: 'cái',
  lotCode: 'L1',
  warehouseCode: 'K1',
  projectCode: null,
  stockType: 'MATERIAL',
  partnerCode: 'NCC1',
  spctCode: null,
  description: null,
  status: 'POSTED',
  ...values,
});

describe('Inventory Query', () => {
  let source: InventoryQuerySource;
  let service: InventoryQueryService;
  beforeEach(() => {
    source = {
      read: jest.fn().mockResolvedValue({
        asOf: '2026-11-04T00:00:00Z',
        movements: [
          movement({
            id: '3',
            sequence: '10',
            documentDate: '2026-11-03',
            direction: 'OUT',
            operationType: 'ISSUE',
            quantity: '20',
          }),
          movement({ id: '1', documentDate: '2026-10-31', quantity: '0.1' }),
          movement({
            id: '2',
            sequence: '2',
            documentDate: '2026-11-03',
            quantity: '100.2',
          }),
          movement({
            id: '4',
            documentDate: '2026-11-04',
            quantity: '999',
            lotCode: 'L2',
          }),
        ],
      }),
    };
    service = new InventoryQueryService(source);
  });
  const query = () =>
    Object.assign(new InventoryQueryDto(), {
      from: '2026-11-01',
      to: '2026-11-03',
      lotCode: 'L1',
    });

  it('preserves decimals and calculates balances BEFORE pagination, in canonical numeric sequence order', async () => {
    const result = await service.card(
      'VT001',
      Object.assign(query(), { page: 2, pageSize: 1 }),
    );
    expect(result).toMatchObject({
      opening: '0.1',
      inbound: '100.2',
      outbound: '20',
      closing: '80.3',
      total: 2,
    });
    expect(result.items[0]).toMatchObject({ id: '3', balance: '80.3' });
    expect(source.read).toHaveBeenCalledWith(
      expect.objectContaining({ materialCode: 'VT001', lotCode: 'L1' }),
      '2026-11-03',
    );
  });
  it('report reconciles with stock card and includes opening-only groups', async () => {
    const report = await service.report(query());
    expect(report.items[0]).toMatchObject({
      opening: '0.1',
      inbound: '100.2',
      outbound: '20',
      closing: '80.3',
    });
    const openingOnly = await service.report(
      Object.assign(query(), { from: '2026-11-04', to: '2026-11-04' }),
    );
    expect(openingOnly.items[0]).toMatchObject({
      opening: '80.3',
      inbound: '0',
      outbound: '0',
      closing: '80.3',
    });
  });
  it('journal applies date, operation and dimension filters', async () => {
    const result = await service.journal(
      Object.assign(new JournalQueryDto(), query(), {
        operationType: 'PURCHASE',
      }),
    );
    expect(result.items.map((m) => m.id)).toEqual(['2']);
    expect(
      (
        await service.journal(
          Object.assign(new JournalQueryDto(), query(), {
            projectCode: 'OTHER',
          }),
        )
      ).total,
    ).toBe(0);
  });
  it('filters BA operation groups server-side while legacy raw codes stay unchanged', async () => {
    const dto = Object.assign(new JournalQueryDto(), { to: '2026-11-04' });
    // movement() mẫu có partnerCode NCC1 + operationType PURCHASE -> nhóm PURCHASE.
    expect(
      (await service.journal(Object.assign(new JournalQueryDto(), dto, { operationType: 'BA:PURCHASE' }))).total,
    ).toBe(3);
    expect(
      (await service.journal(Object.assign(new JournalQueryDto(), dto, { operationType: 'BA:RETURN' }))).total,
    ).toBe(0);
    // legacy code PURCHASE vẫn so khớp operationType thô như cũ.
    expect(
      (await service.journal(Object.assign(new JournalQueryDto(), dto, { operationType: 'PURCHASE' }))).total,
    ).toBe(3);
  });
  it('filters material/lot/warehouse/project codes case-insensitively (BA 2026-11-30)', async () => {
    const dto = Object.assign(new JournalQueryDto(), {
      to: '2026-11-04',
    });
    expect(
      (await service.journal(Object.assign(new JournalQueryDto(), dto, { materialCode: 'vt001' }))).total,
    ).toBe(4);
    expect(
      (await service.journal(Object.assign(new JournalQueryDto(), dto, { materialCode: 'VT001' }))).total,
    ).toBe(4);
    expect(
      (await service.journal(Object.assign(new JournalQueryDto(), dto, { lotCode: 'l1' }))).total,
    ).toBe(3);
    expect(
      (await service.journal(Object.assign(new JournalQueryDto(), dto, { warehouseCode: 'k1' }))).total,
    ).toBe(4);
  });
  it('rejects inverted periods before reading source', async () => {
    await expect(
      service.report(Object.assign(query(), { from: '2026-12-01' })),
    ).rejects.toMatchObject({ status: 400 });
    expect(source.read).not.toHaveBeenCalled();
  });
  it('keeps lots, warehouses and stock types in separate report groups', async () => {
    (source.read as jest.Mock).mockResolvedValue({
      asOf: 'snapshot',
      movements: [
        movement({ quantity: '1', lotCode: null }),
        movement({ id: '2', quantity: '2', lotCode: 'L1' }),
        movement({ id: '3', quantity: '3', warehouseCode: 'K2' }),
        movement({ id: '4', quantity: '4', stockType: 'RECOVERED' }),
        movement({ id: '5', quantity: '5', stockType: 'TOOL' }),
      ],
    });
    const report = await service.report(
      Object.assign(new InventoryQueryDto(), { to: '2026-11-03' }),
    );
    expect(report.total).toBe(5);
    expect(report.items.map((i) => i.closing).sort()).toEqual([
      '1',
      '2',
      '3',
      '4',
      '5',
    ]);
  });
  it('preserves large totals and reversal entries without Number rounding', async () => {
    (source.read as jest.Mock).mockResolvedValue({
      asOf: 'snapshot',
      movements: [
        movement({ quantity: '99999999999999999999.123456' }),
        movement({ id: '2', quantity: '0.000001' }),
        movement({
          id: '3',
          direction: 'OUT',
          quantity: '0.123456',
          operationType: 'REVERSAL',
        }),
      ],
    });
    const result = await service.card('VT001', query());
    expect(result.closing).toBe('99999999999999999999.000001');
  });
  it('returns a zero empty card for no ledger history', async () => {
    const result = await service.card('UNKNOWN', query());
    expect(result).toMatchObject({
      opening: '0',
      inbound: '0',
      outbound: '0',
      closing: '0',
      total: 0,
    });
  });
  it('does not convert unavailable source to empty inventory', async () => {
    (source.read as jest.Mock).mockRejectedValue(new Error('unavailable'));
    await expect(service.report(query())).rejects.toThrow('unavailable');
  });

  /**
   * HỒI QUY BA 2026-12-06: bút toán điều chỉnh kiểm kê KHÔNG được hiện ở
   * Nhật ký Nhập – Xuất (`GET /inventory-journals`).
   *
   * Bối cảnh: phiếu kiểm kê (KK-KCTY-...) là thẻ đối chiếu tồn kho, không
   * phải dòng nhập/xuất. Hiện ở nhật ký khiến kế toán tưởng nhập/xuất ảo.
   *
   * Ràng buộc quan trọng: thẻ kho (`card`) và báo cáo tồn (`report`) PHẢI
   * GIỮ bút toán kiểm kê — đó là dòng ghi sổ thật, ảnh hưởng tồn kho. Nếu
   * lọc nhầm ở tầng `load()` thì số dư sẽ lệch -> không được.
   */
  describe('BA 2026-12-06: phiếu kiểm kê không hiện ở Nhật ký Nhập – Xuất', () => {
    const stocktakeRow = movement({
      id: 'kk-1',
      sequence: '5',
      documentDate: '2026-11-03',
      documentNumber: 'KK-KCTY-20261206-10S6',
      operationType: 'IN',
      direction: 'IN',
      quantity: '5',
      sourceType: 'STOCKTAKE',
      sourceId: 'st-1',
      description: 'Chênh lệch kiểm kê',
    });

    beforeEach(() => {
      (source.read as jest.Mock).mockResolvedValue({
        asOf: '2026-11-04T00:00:00Z',
        movements: [
          movement({
            id: 'phieu-nhap',
            sequence: '4',
            documentDate: '2026-11-03',
            documentNumber: 'PN001',
            operationType: 'PURCHASE',
            direction: 'IN',
            quantity: '100',
            sourceType: 'RECEIPT',
          }),
          stocktakeRow,
        ],
      });
    });

    it('loại bỏ dòng kiểm kê khỏi journal, kể cả khi tìm kiếm theo số phiếu kiểm kê', async () => {
      const dto = Object.assign(new JournalQueryDto(), {
        from: '2026-11-01',
        to: '2026-11-04',
      });
      const result = await service.journal(dto);
      expect(result.total).toBe(1);
      expect(result.items.map((m) => m.documentNumber)).toEqual(['PN001']);
      expect(result.items.map((m) => m.id)).not.toContain('kk-1');
      // Số phiếu kiểm kê cũng không tìm ra được trong nhật ký.
      const searched = await service.journal(
        Object.assign(new JournalQueryDto(), { q: 'KK-KCTY' }),
      );
      expect(searched.total).toBe(0);
    });

    it('tổng + phân trang khớp sau khi loại dòng kiểm kê', async () => {
      const result = await service.journal(
        Object.assign(new JournalQueryDto(), {
          from: '2026-11-01',
          to: '2026-11-04',
          page: 1,
          pageSize: 20,
        }),
      );
      expect(result.total).toBe(1);
      expect(result.items).toHaveLength(1);
    });

    it('KHÔNG lọc dòng kiểm kê ở thẻ kho và báo cáo tồn (số dư phải khớp sổ cái)', async () => {
      const card = await service.card(
        'VT001',
        Object.assign(new JournalQueryDto(), {
          from: '2026-11-01',
          to: '2026-11-04',
        }),
      );
      // 100 nhập + 5 điều chỉnh kiểm kê = 105.
      expect(card.closing).toBe('105');
      expect(card.inbound).toBe('105');
      expect(card.total).toBe(2);

      const report = await service.report(
        Object.assign(new JournalQueryDto(), {
          from: '2026-11-01',
          to: '2026-11-04',
        }),
      );
      expect(report.items[0].closing).toBe('105');
    });

    it('không lọc nhầm dòng ledger thường (sourceType khác) ra khỏi journal', async () => {
      (source.read as jest.Mock).mockResolvedValue({
        asOf: 'snapshot',
        movements: [
          movement({ id: 'a', sourceType: 'RECEIPT' }),
          movement({ id: 'b', sourceType: 'ISSUE' }),
          movement({ id: 'c', sourceType: 'RETURN' }),
          movement({ id: 'd', sourceType: 'LEDGER' }),
          movement({ id: 'e', sourceType: undefined }),
        ],
      });
      const result = await service.journal(
        Object.assign(new JournalQueryDto(), { to: '2026-11-04' }),
      );
      expect(result.total).toBe(5);
    });
  });
});
