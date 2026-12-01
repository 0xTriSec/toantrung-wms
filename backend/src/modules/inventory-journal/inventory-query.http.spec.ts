import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { APP_GUARD } from '@nestjs/core';
import request from 'supertest';
import { PermissionsGuard } from '../../common/permissions.guard';
import { InventoryJournalModule } from './inventory-journal.module';
import { StockCardModule } from '../stock-card/stock-card.module';
import { StockReportModule } from '../stock-report/stock-report.module';
import {
  InventoryMovement,
  InventoryQuerySource,
} from './inventory-query.ports';

describe('Inventory Query HTTP contract', () => {
  let app: INestApplication;
  let permissions: string[];
  beforeAll(async () => {
    const inventoryQueryModule = InventoryJournalModule.unconfigured();
    const module = await Test.createTestingModule({
      imports: [
        inventoryQueryModule,
        StockCardModule.register(inventoryQueryModule),
        StockReportModule.register(inventoryQueryModule),
      ],
      providers: [{ provide: APP_GUARD, useClass: PermissionsGuard }],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use((req: { user: unknown }, _res: unknown, next: () => void) => {
      req.user = { permissions };
      next();
    });
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(() => {
    permissions = ['journal:view', 'stock:view'];
  });

  it.each([
    'from=2026-02-30',
    'to=2026-11-01T00:00:00Z',
    'page=0',
    'pageSize=101',
    'stockType=UNKNOWN',
    'materialCode=',
    'materialGroup=',
    'unexpected=1',
  ])('rejects invalid query %s', async (query) => {
    await request(app.getHttpServer())
      .get(`/api/v1/inventory-journals?${query}`)
      .expect(400);
  });
  it.each(['1', 'TRUE', 'yes'])(
    'rejects ambiguous groupOriginal=%s',
    async (value) => {
      await request(app.getHttpServer())
        .get('/api/v1/stock-reports?groupOriginal=' + value)
        .expect(400);
    },
  );
  it('does not transform the string false into true', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/stock-reports?groupOriginal=false')
      .expect(503);
    expect(response.body.code).toBe('INVENTORY_SOURCE_UNAVAILABLE');
  });
  it('fails explicitly when Inventory Core is not configured', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/stock-reports')
      .expect(503);
    expect(response.body.code).toBe('INVENTORY_SOURCE_UNAVAILABLE');
  });
  it('enforces journal and stock permissions independently', async () => {
    permissions = ['stock:view'];
    await request(app.getHttpServer())
      .get('/api/v1/inventory-journals')
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/stock-cards/VT001')
      .expect(503);
    permissions = ['journal:view'];
    await request(app.getHttpServer()).get('/api/v1/stock-reports').expect(403);
    permissions = [];
    await request(app.getHttpServer())
      .get('/api/v1/stock-cards/VT001')
      .expect(403);
  });
});

describe('Inventory Query configured adapter HTTP contract', () => {
  let app: INestApplication;
  let source: InventoryQuerySource;
  const base: InventoryMovement = {
    id: 'opening',
    sequence: '1',
    documentDate: '2026-10-31',
    documentNumber: 'OPEN001',
    operationType: 'OPENING',
    direction: 'IN',
    quantity: '10.125',
    materialCode: 'VT001',
    materialName: 'Test material',
    unit: 'piece',
    lotCode: 'LOT1',
    warehouseCode: 'K1',
    projectCode: 'CT1',
    stockType: 'MATERIAL',
    partnerCode: 'NCC1',
    spctCode: 'SPCT1',
    description: null,
    status: 'POSTED',
  };
  beforeAll(async () => {
    source = {
      read: jest.fn().mockResolvedValue({
        asOf: '2026-11-04T00:00:00Z',
        movements: [
          base,
          {
            ...base,
            id: 'inbound',
            sequence: '2',
            documentDate: '2026-11-01',
            documentNumber: 'PN001',
            operationType: 'PURCHASE',
            quantity: '100',
          },
          {
            ...base,
            id: 'outbound',
            sequence: '3',
            documentDate: '2026-11-02',
            documentNumber: 'PX001',
            operationType: 'ISSUE',
            direction: 'OUT',
            quantity: '20',
          },
          {
            ...base,
            id: 'other-lot',
            sequence: '4',
            documentDate: '2026-11-02',
            lotCode: 'LOT2',
            quantity: '999',
          },
          {
            ...base,
            id: 'after-period',
            sequence: '5',
            documentDate: '2026-12-01',
            quantity: '999',
          },
        ],
      }),
    };
    const inventoryQueryModule = InventoryJournalModule.registerAsync({
      useFactory: () => source,
    });
    const module = await Test.createTestingModule({
      imports: [
        inventoryQueryModule,
        StockCardModule.register(inventoryQueryModule),
        StockReportModule.register(inventoryQueryModule),
      ],
      providers: [{ provide: APP_GUARD, useClass: PermissionsGuard }],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use((req: { user: unknown }, _res: unknown, next: () => void) => {
      req.user = { permissions: ['journal:view', 'stock:view'] };
      next();
    });
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });
  afterAll(async () => {
    await app.close();
  });
  const period = {
    from: '2026-11-01',
    to: '2026-11-30',
    warehouseCode: 'K1',
    lotCode: 'LOT1',
  };

  it('reconciles opening + 100 in - 20 out across all three endpoints', async () => {
    const journal = await request(app.getHttpServer())
      .get('/api/v1/inventory-journals')
      .query(period)
      .expect(200);
    const card = await request(app.getHttpServer())
      .get('/api/v1/stock-cards/VT001')
      .query(period)
      .expect(200);
    const report = await request(app.getHttpServer())
      .get('/api/v1/stock-reports')
      .query(period)
      .expect(200);
    // Nhật ký hiển thị mới nhất lên đầu để phiếu vừa xác nhận hiện ngay trang 1;
    // thẻ kho chỉ dùng thứ tự hiển thị, không cung cấp số dư từng dòng chưa xác minh.
    expect(journal.body.items.map((m: InventoryMovement) => m.id)).toEqual([
      'outbound',
      'inbound',
    ]);
    expect(card.body).toMatchObject({
      opening: '10.125',
      inbound: '100',
      outbound: '20',
      closing: '90.125',
      scope: 'STOCK',
    });
    expect(card.body).toMatchObject({
      runningBalanceStatus: 'UNAVAILABLE_PENDING_POSTING_ORDER',
      orderStatus: 'DISPLAY_ONLY',
    });
    expect(card.body.items.map((m: { balance: null }) => m.balance)).toEqual([
      null,
      null,
    ]);
    expect(report.body.items).toHaveLength(1);
    expect(report.body.items[0]).toMatchObject({
      opening: '10.125',
      inbound: '100',
      outbound: '20',
      closing: '90.125',
    });
    expect(card.body.asOf).toBe(report.body.asOf);
  });

  it('preserves transaction identifiers and source document references for tracing', async () => {
    const { body } = await request(app.getHttpServer())
      .get('/api/v1/inventory-journals')
      .query({
        ...period,
        operationType: 'ISSUE',
        materialCode: 'VT001',
        projectCode: 'CT1',
      })
      .expect(200);
    expect(body.total).toBe(1);
    expect(body.items[0]).toMatchObject({
      id: 'outbound',
      documentNumber: 'PX001',
      operationType: 'ISSUE',
      warehouseCode: 'K1',
      lotCode: 'LOT1',
      materialCode: 'VT001',
      projectCode: 'CT1',
      quantity: '20',
    });
  });

  it('keeps full-period balances on later pages and labels project-only totals', async () => {
    const { body } = await request(app.getHttpServer())
      .get('/api/v1/stock-cards/VT001')
      .query({ ...period, page: 2, pageSize: 1, projectCode: 'CT1' })
      .expect(200);
    expect(body).toMatchObject({
      total: 2,
      page: 2,
      opening: '10.125',
      closing: '90.125',
      scope: 'PROJECT_MOVEMENTS',
    });
    expect(body.items[0]).toMatchObject({ id: 'outbound', balance: null });
  });

  it.each(['warehouseCode', 'materialCode', 'projectCode', 'lotCode'])(
    'applies %s to every endpoint',
    async (field) => {
      for (const path of [
        'inventory-journals',
        'stock-reports',
        ...(field === 'materialCode' ? [] : ['stock-cards/VT001']),
      ]) {
        const { body } = await request(app.getHttpServer())
          .get(`/api/v1/${path}`)
          .query({ ...period, [field]: 'MISSING' })
          .expect(200);
        expect(body.total).toBe(0);
      }
    },
  );

  it('rejects inverted dates and operation filters on stock totals', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/stock-reports')
      .query({ from: '2026-12-01', to: '2026-11-01' })
      .expect(400);
    await request(app.getHttpServer())
      .get('/api/v1/stock-reports')
      .query({ ...period, operationType: 'ISSUE' })
      .expect(400);
  });
});
