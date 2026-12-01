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

  it('preserves exact period totals before pagination without claiming verified per-row balances', async () => {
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
    expect(result.items[0]).toMatchObject({ id: '3', balance: null });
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
      (
        await service.journal(
          Object.assign(new JournalQueryDto(), dto, {
            operationType: 'BA:PURCHASE',
          }),
        )
      ).total,
    ).toBe(3);
    expect(
      (
        await service.journal(
          Object.assign(new JournalQueryDto(), dto, {
            operationType: 'BA:RETURN',
          }),
        )
      ).total,
    ).toBe(0);
    // legacy code PURCHASE vẫn so khớp operationType thô như cũ.
    expect(
      (
        await service.journal(
          Object.assign(new JournalQueryDto(), dto, {
            operationType: 'PURCHASE',
          }),
        )
      ).total,
    ).toBe(3);
  });
  it('filters material/lot/warehouse/project codes case-insensitively (BA 2026-11-30)', async () => {
    const dto = Object.assign(new JournalQueryDto(), {
      to: '2026-11-04',
    });
    expect(
      (
        await service.journal(
          Object.assign(new JournalQueryDto(), dto, { materialCode: 'vt001' }),
        )
      ).total,
    ).toBe(4);
    expect(
      (
        await service.journal(
          Object.assign(new JournalQueryDto(), dto, { materialCode: 'VT001' }),
        )
      ).total,
    ).toBe(4);
    expect(
      (
        await service.journal(
          Object.assign(new JournalQueryDto(), dto, { lotCode: 'l1' }),
        )
      ).total,
    ).toBe(3);
    expect(
      (
        await service.journal(
          Object.assign(new JournalQueryDto(), dto, { warehouseCode: 'k1' }),
        )
      ).total,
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
});

describe('Stock report regression scenarios', () => {
  const query = () =>
    Object.assign(new InventoryQueryDto(), {
      from: '2026-11-01',
      to: '2026-11-01',
      pageSize: 1,
    });
  it('filters catalog groups before totals, preserves opening and warns on negative stock off-page', async () => {
    const read = jest.fn().mockResolvedValue({
      asOf: 'snapshot-1',
      movements: [
        movement({
          id: 'opening',
          documentDate: '2026-10-31',
          quantity: '10.125',
          materialGroup: 'LED',
        }),
        movement({ id: 'in', quantity: '0.001', materialGroup: 'LED' }),
        movement({
          id: 'out',
          direction: 'OUT',
          quantity: '2',
          materialGroup: 'LED',
        }),
        movement({
          id: 'negative',
          materialCode: 'ZZ',
          direction: 'OUT',
          quantity: '0.001',
          materialGroup: 'LED',
        }),
        movement({ id: 'excluded', quantity: '999', materialGroup: 'TOOLS' }),
        movement({
          id: 'future',
          documentDate: '2026-11-02',
          quantity: '999',
          materialGroup: 'LED',
        }),
      ],
    });
    const service = new InventoryQueryService({ read });
    const result = await service.report(
      Object.assign(query(), { materialGroup: 'LED' }),
    );
    expect(result).toMatchObject({
      total: 2,
      negativeCount: 1,
      asOf: 'snapshot-1',
    });
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({
      materialGroup: 'LED',
      opening: '10.125',
      inbound: '0.001',
      outbound: '2',
      closing: '8.126',
    });
    const second = await service.report(
      Object.assign(query(), { materialGroup: 'LED', page: 2 }),
    );
    expect(second).toMatchObject({ total: 2, negativeCount: 1 });
    expect(second.items[0].closing).toBe('-0.001');
    expect(read).toHaveBeenCalledWith(
      expect.objectContaining({ materialGroup: 'LED' }),
      '2026-11-01',
    );
  });
  it('reads a new snapshot on every request instead of returning a cached balance', async () => {
    const read = jest
      .fn()
      .mockResolvedValueOnce({
        asOf: 'before-posting',
        movements: [movement({ quantity: '1' })],
      })
      .mockResolvedValueOnce({
        asOf: 'after-posting',
        movements: [
          movement({ quantity: '1' }),
          movement({ id: 'posted', quantity: '0.001' }),
        ],
      });
    const service = new InventoryQueryService({ read });
    expect((await service.report(query())).items[0].closing).toBe('1');
    const updated = await service.report(query());
    expect(updated.asOf).toBe('after-posting');
    expect(updated.items[0].closing).toBe('1.001');
    expect(read).toHaveBeenCalledTimes(2);
  });
});

describe('Stock card pending official posting order', () => {
  it('never exposes inferred row balances for same-day returns/issues, regardless of display sequence and pagination', async () => {
    const history = [
      movement({
        id: 'opening',
        sequence: '1',
        documentDate: '2026-10-31',
        quantity: '0.125',
      }),
      movement({
        id: 'return-z',
        sequence: '30',
        documentDate: '2026-11-01',
        direction: 'IN',
        quantity: '10.001',
        operationType: 'RETURN',
      }),
      movement({
        id: 'issue-a',
        sequence: '2',
        documentDate: '2026-11-01',
        direction: 'OUT',
        quantity: '3.126',
        operationType: 'OUT',
      }),
      movement({
        id: 'return-a',
        sequence: '1',
        documentDate: '2026-11-01',
        direction: 'IN',
        quantity: '1.000',
        operationType: 'RETURN',
      }),
    ];
    const read = jest.fn();
    const service = new InventoryQueryService({ read });
    for (const movements of [
      history,
      history
        .slice()
        .reverse()
        .map((row, index) => ({ ...row, sequence: String(index + 1) })),
    ]) {
      read.mockResolvedValue({ asOf: 'snapshot', movements });
      for (const page of [1, 2, 3]) {
        const card = await service.card(
          'VT001',
          Object.assign(new InventoryQueryDto(), {
            from: '2026-11-01',
            to: '2026-11-01',
            page,
            pageSize: 1,
          }),
        );
        expect(card).toMatchObject({
          opening: '0.125',
          inbound: '11.001',
          outbound: '3.126',
          closing: '8',
          total: 3,
          runningBalanceStatus: 'UNAVAILABLE_PENDING_POSTING_ORDER',
          orderStatus: 'DISPLAY_ONLY',
        });
        expect(card.items).toHaveLength(1);
        expect(card.items[0].balance).toBeNull();
        expect(card.items[0].documentNumber).toBeDefined();
      }
    }
  });
  it('returns an explicit unavailable status with correct zero totals for an empty period', async () => {
    const card = await new InventoryQueryService({
      read: jest.fn().mockResolvedValue({ asOf: 'snapshot', movements: [] }),
    }).card('VT001', new InventoryQueryDto());
    expect(card).toMatchObject({
      opening: '0',
      inbound: '0',
      outbound: '0',
      closing: '0',
      items: [],
      runningBalanceStatus: 'UNAVAILABLE_PENDING_POSTING_ORDER',
      orderStatus: 'DISPLAY_ONLY',
    });
  });
});
