import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { APP_GUARD } from '@nestjs/core';
import request from 'supertest';
import { PermissionsGuard } from '../../common/permissions.guard';
import { InventoryJournalModule } from './inventory-journal.module';
import { StockCardModule } from '../stock-card/stock-card.module';
import { StockReportModule } from '../stock-report/stock-report.module';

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
    'unexpected=1',
  ])('rejects invalid query %s', async (query) => {
    await request(app.getHttpServer())
      .get(`/api/v1/inventory-journals?${query}`)
      .expect(400);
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
