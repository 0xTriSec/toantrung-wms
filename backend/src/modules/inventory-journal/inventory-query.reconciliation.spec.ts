import { InventoryQueryService } from './inventory-query.service';
import { StockReportQueryDto } from './inventory-query.dto';
import { InventoryMovement } from './inventory-query.ports';
import {
  parseInventoryReadPolicy,
  PrismaInventoryQuerySource,
} from './prisma-inventory-query.source';
import { AiReportService } from '../ai-report/ai-report.service';
import { PrismaInventoryAdapter } from '../ai-assistant/tools/adapters/prisma-inventory.adapter';
import { computeThresholdRowExact } from '../ai-assistant/tools/threshold-rules';
import { PrismaService } from '../../common/prisma.service';
import { readFileSync } from 'fs';
import { join } from 'path';
import { Decimal } from '@prisma/client/runtime/library';

const row = (
  overrides: Partial<InventoryMovement> = {},
): InventoryMovement => ({
  id: 'row',
  sequence: '1',
  documentDate: '2026-11-01',
  documentNumber: 'PN1',
  operationType: 'RETURN',
  direction: 'IN',
  quantity: '10.125',
  materialCode: 'N_LED_1',
  originalCode: 'N_LED',
  materialName: 'LED',
  materialGroup: 'LED',
  unit: 'piece',
  warehouseCode: 'K1',
  lotId: 'lot1',
  lotCode: 'LOT',
  stockType: 'RECOVERED',
  projectCode: 'CT1',
  partnerCode: null,
  spctCode: null,
  description: null,
  status: 'POSTED',
  sourceType: 'RETURN',
  recoveryCondition: 'TOT',
  ...overrides,
});

describe('Inventory report completion', () => {
  afterEach(() => jest.restoreAllMocks());

  it('groups only approved original codes before pagination and retains every material and lot', async () => {
    const service = new InventoryQueryService({
      read: jest
        .fn()
        .mockResolvedValue({
          asOf: 'snapshot',
          movements: [
            row(),
            row({
              id: 'other-lot',
              materialCode: 'N_LED_2',
              lotId: 'lot2',
              quantity: '0.001',
            }),
            row({ id: 'other-unit', unit: 'box' }),
            row({ id: 'other-warehouse', warehouseCode: 'K2' }),
          ],
        }),
    });
    const report = await service.report(
      Object.assign(new StockReportQueryDto(), {
        to: '2026-11-30',
        groupOriginal: true,
        pageSize: 1,
      }),
    );
    expect(report.total).toBe(3);
    const full = await service.reportRows(
      Object.assign(new StockReportQueryDto(), {
        to: '2026-11-30',
        groupOriginal: true,
      }),
    );
    const grouped = full.items.find(
      (item) => item.warehouseCode === 'K1' && item.unit === 'piece',
    )!;
    expect(grouped.closing).toBe('10.126');
    expect(grouped).toMatchObject({
      materialCode: 'N_LED',
      lotId: null,
      details: [
        expect.objectContaining({ materialCode: 'N_LED_1', lotId: 'lot1' }),
        expect.objectContaining({ materialCode: 'N_LED_2', lotId: 'lot2' }),
      ],
    });
  });

  it('rejects missing or chained mappings instead of guessing from numeric suffixes', async () => {
    const service = new InventoryQueryService({
      read: jest
        .fn()
        .mockResolvedValue({
          asOf: 'snapshot',
          movements: [row({ originalCode: undefined })],
        }),
    });
    await expect(
      service.report(
        Object.assign(new StockReportQueryDto(), {
          to: '2026-11-30',
          groupOriginal: true,
        }),
      ),
    ).rejects.toMatchObject({ status: 503 });
    const base = {
      directions: { IN: 'IN' },
      stockTypes: { NORMAL: 'MATERIAL' },
      timestampStorage: 'UTC',
      postedLedgerOnly: true,
      openingEntriesInLedger: true,
    };
    expect(() =>
      parseInventoryReadPolicy(
        JSON.stringify({ ...base, originalCodes: { A: 'B', B: 'C' } }),
      ),
    ).toThrow();
    expect(
      parseInventoryReadPolicy(
        JSON.stringify({ ...base, originalCodes: { N_LED_1: 'N_LED' } }),
      )?.originalCodes,
    ).toEqual({ N_LED_1: 'N_LED' });
  });

  it('does not truncate AI summaries at 100 groups or serve a stale cached response', async () => {
    const groups = Array.from({ length: 125 }, (_, i) => ({
      materialCode: 'M' + i,
      materialName: 'Test',
      warehouseCode: 'K1',
      opening: '10.125',
      inbound: '0.001',
      outbound: '0',
      closing: '10.126',
    }));
    const read = jest
      .spyOn(PrismaInventoryAdapter.prototype, 'getPeriodSummary')
      .mockResolvedValueOnce({
        from: '2026-11-01',
        to: '2026-11-30',
        asOf: 'first',
        groups,
      })
      .mockResolvedValueOnce({
        from: '2026-11-01',
        to: '2026-11-30',
        asOf: 'second',
        groups: [...groups, { ...groups[0], materialCode: 'NEW' }],
      });
    const service = new AiReportService({} as PrismaService);
    expect(
      await service.inventorySummary({ page: 2, pageSize: 100 }),
    ).toMatchObject({ total: 125, asOf: 'first', items: expect.any(Array) });
    expect(
      await service.inventorySummary({ page: 2, pageSize: 100 }),
    ).toMatchObject({ total: 126, asOf: 'second' });
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('only suggests positive, traceable, reusable recovered lots and keeps the original lot/project', async () => {
    jest
      .spyOn(PrismaInventoryQuerySource.prototype, 'read')
      .mockResolvedValue({
        asOf: 'snapshot',
        movements: [
          row(),
          row({
            id: 'issue',
            direction: 'OUT',
            quantity: '0.125',
            projectCode: 'OTHER',
            sourceType: 'ISSUE',
            recoveryCondition: null,
          }),
          row({ id: 'no-qc', lotId: 'unchecked', recoveryCondition: null }),
          row({ id: 'repair', lotId: 'repair', recoveryCondition: 'CAN_SUA' }),
          row({ id: 'scrap', lotId: 'scrap', recoveryCondition: 'LOAI_BO' }),
          row({ id: 'no-lot', lotId: null }),
          row({ id: 'mixed-1', lotId: 'mixed', projectCode: 'CT1' }),
          row({ id: 'mixed-2', lotId: 'mixed', projectCode: 'CT2' }),
        ],
      });
    const adapter = new PrismaInventoryAdapter({} as PrismaService);
    const result = await adapter.listReusableRecovered({});
    expect(result).toMatchObject({ total: 1, asOf: 'snapshot' });
    expect(result.items[0]).toMatchObject({
      quantity: '10',
      lotId: 'lot1',
      lotCode: 'LOT',
      projectCode: 'CT1',
      condition: 'TOT',
    });
  });

  it('evaluates all threshold groups and sums lots before applying the BA formula', async () => {
    const groups = Array.from({ length: 125 }, (_, i) => ({
      materialCode: 'M' + i,
      materialName: 'Test',
      warehouseCode: 'K1',
      opening: '0',
      inbound: '2',
      outbound: '1',
      closing: '1',
    }));
    groups.push({
      ...groups[0],
      inbound: '0.002',
      outbound: '0.001',
      closing: '0.001',
    });
    jest
      .spyOn(PrismaInventoryAdapter.prototype, 'getPeriodSummary')
      .mockResolvedValue({
        from: '2026-11-01',
        to: '2026-11-01',
        asOf: 'snapshot',
        groups,
      });
    const prisma = {
      materialThreshold: { findMany: jest.fn().mockResolvedValue([]) },
      material: { findMany: jest.fn().mockResolvedValue([]) },
      warehouse: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            { id: 'w1', warehouseCode: 'K1', warehouseType: 'NORMAL' },
          ]),
      },
    } as unknown as PrismaService;
    const result = await new PrismaInventoryAdapter(prisma).getLowStockAlerts({
      actualStockSource: 'LEDGER',
    });
    expect(result.items).toHaveLength(125);
    expect(result.asOf).toBe('snapshot');
    expect(result.items[0]).toMatchObject({
      closing: '1.001',
      avgOutboundPerMonth: '1.001',
      groupCode: 'D',
      threshold: '3',
      shortage: '1.999',
    });
  });

  it('does not truncate eligible recovered lots before server pagination', async () => {
    jest
      .spyOn(PrismaInventoryQuerySource.prototype, 'read')
      .mockResolvedValue({
        asOf: 'snapshot',
        movements: Array.from({ length: 125 }, (_, index) =>
          row({ id: 'row' + index, lotId: 'lot' + index }),
        ),
      });
    const result = await new AiReportService(
      {} as PrismaService,
    ).reuseSuggestions({ page: 2, pageSize: 100 });
    expect(result.total).toBe(125);
    expect(result.items).toHaveLength(25);
  });

  it('keeps decimal precision at a threshold boundary beyond Number accuracy', () => {
    const result = computeThresholdRowExact({
      warehouseCode: 'K1',
      warehouseType: 'NORMAL',
      materialCode: 'M1',
      monthsObserved: 1,
      closingStock: '9007199254740992.999',
      outbound: '9007199254740993',
    });
    expect(result.appliedThreshold?.toFixed()).toBe('9007199254740993');
    expect(result.shortage?.toFixed()).toBe('0.001');
    expect(result.status).toBe('Dưới ngưỡng');
  });

  const fixture = JSON.parse(
    readFileSync(
      join(__dirname, '../../../../qa/data/threshold-excel-fixture.json'),
      'utf8',
    ),
  ) as {
    monthsObserved: number;
    rows: Array<{ input: Record<string, any>; expected: Record<string, any> }>;
  };
  it.each(fixture.rows)(
    'matches the independent Excel fixture at row $excelRow on the production decimal path',
    ({
      input,
      expected,
    }: {
      input: Record<string, any>;
      expected: Record<string, any>;
    }) => {
      const result = computeThresholdRowExact({
        warehouseCode: input.warehouseCode,
        warehouseType: input.warehouseType,
        materialCode: input.materialCode,
        materialGroup: input.materialGroup,
        monthsObserved: fixture.monthsObserved,
        outbound: input.outboundQty,
        closingStock: input.actualCount ?? input.closingStock ?? 0,
        manualThreshold: input.manualThreshold,
        hasStockData: input.actualCount != null || input.closingStock != null,
      });
      expect(result.groupLabel).toBe(expected.groupLabel);
      expect(result.status).toBe(expected.status);
      for (const field of [
        'avgOutboundPerMonth',
        'calculatedThreshold',
        'appliedThreshold',
        'shortage',
      ] as const) {
        if (expected[field] == null) expect(result[field]).toBeNull();
        else
          expect(
            new Decimal(result[field]!)
              .minus(String(expected[field]))
              .abs()
              .lte('0.000000001'),
          ).toBe(true);
      }
    },
  );
});

 describe('BA-approved reuse contract', () => {
  afterEach(() => jest.restoreAllMocks());
  it.each(['GOOD', 'CHUA_QC', 'UNKNOWN', 'CAN_SUA', 'LOAI_BO'])('excludes unapproved condition %s', async (condition) => {
    jest.spyOn(PrismaInventoryQuerySource.prototype, 'read').mockResolvedValue({ asOf: 'snapshot', movements: [row({ recoveryCondition: condition })] });
    expect((await new PrismaInventoryAdapter({} as PrismaService).listReusableRecovered({})).total).toBe(0);
  });
  it.each(['TOT', 'TAI_SU_DUNG'])('accepts approved condition %s', async (condition) => {
    jest.spyOn(PrismaInventoryQuerySource.prototype, 'read').mockResolvedValue({ asOf: 'snapshot', movements: [row({ recoveryCondition: condition })] });
    expect((await new PrismaInventoryAdapter({} as PrismaService).listReusableRecovered({})).total).toBe(1);
  });
  it('does not infer a base code from R_/N_ prefixes or numeric suffixes and does not mark GOOD as passed QC', async () => {
    jest.spyOn(PrismaInventoryAdapter.prototype, 'listReusableRecovered').mockResolvedValue({ asOf: 'snapshot', total: 3, items:
      ['R_LED_1','N_LED_2','LED_3'].map(materialCode => ({ materialCode, materialName: 'Test', warehouseCode: 'K1', quantity: '1', condition: 'GOOD', note: '' })) });
    const previous = process.env.INVENTORY_QUERY_POLICY;
    delete process.env.INVENTORY_QUERY_POLICY;
    try {
      const result = await new AiReportService({} as PrismaService).reuseSuggestions({});
      for (const item of result.items) expect(item).toMatchObject({ baseCode: null, canCompensate: null, qcBadge: 'Chưa QC' });
    } finally { if(previous===undefined) delete process.env.INVENTORY_QUERY_POLICY; else process.env.INVENTORY_QUERY_POLICY=previous; }
  });
 });

 describe('PR101 traceable recovered stock boundaries', () => {
  afterEach(() => jest.restoreAllMocks());
  it.each([
    { lotId: null }, { lotCode: null }, { lotCode: '' }, { recoveryProjectCode: null },
    { recoveryProjectCode: '' }, { warehouseCode: '' },
  ])('excludes incomplete lot or origin %j', async (missing) => {
    jest.spyOn(PrismaInventoryQuerySource.prototype, 'read').mockResolvedValue({ asOf: 'snapshot', movements: [row(missing)] });
    expect((await new PrismaInventoryAdapter({} as PrismaService).listReusableRecovered({})).total).toBe(0);
  });
  it.each(['10.125', '11'])('excludes fully issued or negative recovered lots after an OUT of %s', async (quantity) => {
    jest.spyOn(PrismaInventoryQuerySource.prototype, 'read').mockResolvedValue({ asOf: 'snapshot', movements: [row(), row({id:'out', direction:'OUT', quantity, sourceType:'ISSUE'})] });
    expect((await new PrismaInventoryAdapter({} as PrismaService).listReusableRecovered({})).total).toBe(0);
  });
  it('preserves lot, recovered warehouse, source project and passed-QC badge in the response', async () => {
    jest.spyOn(PrismaInventoryQuerySource.prototype, 'read').mockResolvedValue({ asOf: 'snapshot', movements: [row({recoveryProjectCode:'SOURCE', recoveryCondition:'TAI_SU_DUNG'})] });
    const previous=process.env.INVENTORY_QUERY_POLICY;delete process.env.INVENTORY_QUERY_POLICY;
    try {const result=await new AiReportService({} as PrismaService).reuseSuggestions({});
      expect(result.items[0]).toMatchObject({lotId:'lot1',lotCode:'LOT',warehouseCode:'K1',projectCode:'SOURCE',qcBadge:'Đã đạt QC',baseCode:null});
    }finally {if(previous===undefined)delete process.env.INVENTORY_QUERY_POLICY;else process.env.INVENTORY_QUERY_POLICY=previous;}
  });
 });
