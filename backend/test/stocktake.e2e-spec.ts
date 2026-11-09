import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'node:crypto';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/common/prisma.service';
import { GlobalHttpExceptionFilter } from '../src/common/http-exception.filter';

describe('Stocktake PostgreSQL + AppModule + JWT (real adapters)', () => {
  let app: INestApplication;
  let db: PrismaService;
  let warehouseToken: string;
  let generalToken: string;
  let salesToken: string;
  let actorId: string;
  let fixture: any;
  beforeAll(async () => {
    const url =
      process.env.STOCKTAKE_TEST_DATABASE_URL ||
      process.env.MASTER_DATA_TEST_DATABASE_URL;
    if (
      process.env.NODE_ENV !== 'test' ||
      !url ||
      !new URL(url).pathname.endsWith('_test')
    )
      throw new Error(
        'Explicit dedicated PostgreSQL test configuration required',
      );
    process.env.DATABASE_URL = url;
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalFilters(new GlobalHttpExceptionFilter());
    await app.init();
    db = app.get(PrismaService);
    const login = async (username: string) =>
      (
        await request(app.getHttpServer())
          .post('/api/v1/auth/login')
          .send({ username, password: 'Password123' })
          .expect(200)
      ).body;
    const w = await login('ketoankho01');
    warehouseToken = w.accessToken;
    actorId = w.user.id;
    generalToken = (await login('ketoantonghop01')).accessToken;
    salesToken = (await login('kinhdoanh01')).accessToken;
  });
  afterAll(async () => {
    if (app) await app.close();
  });
  beforeEach(async () => {
    const key = 'TV4S_' + randomUUID().replace(/-/g, '').slice(0, 12);
    const warehouse = await db.warehouse.create({
      data: {
        warehouseCode: key,
        warehouseName: 'Fictional stocktake warehouse',
        warehouseType: 'NORMAL',
      },
    });
    const materials = [];
    for (let i = 0; i < 3; i++) {
      const material = await db.material.create({
        data: {
          code: key + '_' + i,
          name: 'Fictional stocktake material',
          category: 'TEST',
          unit: 'piece',
        },
      });
      materials.push(material);
      await db.inventory.create({
        data: {
          warehouseId: warehouse.id,
          materialCode: material.code,
          batchKey: '',
          openingStock: '10.100',
          closingStock: '10.100',
        },
      });
    }
    fixture = { key, warehouse, materials };
  });
  const create = async () =>
    (
      await request(app.getHttpServer())
        .post('/api/v1/stocktakes')
        .auth(warehouseToken, { type: 'bearer' })
        .send({
          warehouseId: fixture.warehouse.id,
          stockTakeNumber: fixture.key,
          stockTakePeriod: 'TEST',
          stockTakeDate: '2026-11-08',
          lines: fixture.materials.map((m: any) => ({ materialCode: m.code })),
        })
        .expect(201)
    ).body;
  const counts = (id: string, lines: any[], token = warehouseToken) =>
    request(app.getHttpServer())
      .patch('/api/v1/stocktakes/' + id + '/counts')
      .auth(token, { type: 'bearer' })
      .send({ lines });
  const balances = () =>
    db.inventory.findMany({
      where: { warehouseId: fixture.warehouse.id },
      orderBy: { materialCode: 'asc' },
      select: { closingStock: true, totalImported: true, totalExported: true },
    });
  it('persists uncounted state, exact positive/negative/zero discrepancies and actor/time without adjusting stock', async () => {
    const before = await balances();
    const movements = await db.inventoryTransaction.count();
    const doc = await create();
    expect(
      doc.lines.every(
        (line: any) =>
          line.actualQuantity === null && line.discrepancyQuantity === null,
      ),
    ).toBe(true);
    const initial = await db.stockTakeDetail.findMany({
      where: { stockTakeId: doc.id },
    });
    expect(
      initial.every((l) => !l.isCounted && l.discrepancyQuantity === null),
    ).toBe(true);
    const lines = doc.lines.map((l: any, i: number) => ({
      detailId: l.id,
      actualQuantity: ['12.250', '8.000', '10.100'][i],
      discrepancyReason: 'Fictional test reason',
    }));
    const result = await counts(doc.id, lines).expect(200);
    expect(
      result.body.lines.map((l: any) => l.discrepancyQuantity).sort(),
    ).toEqual(['-2.100', '0.000', '2.150'].sort());
    const stored = await db.stockTakeDetail.findMany({
      where: { stockTakeId: doc.id },
    });
    expect(
      stored.every(
        (l) =>
          l.isCounted &&
          l.countedById === actorId &&
          l.countedAt !== null &&
          l.discrepancyQuantity!.equals(
            l.actualQuantity.minus(l.systemQuantity),
          ),
      ),
    ).toBe(true);
    expect(await balances()).toEqual(before);
    expect(await db.inventoryTransaction.count()).toBe(movements);
    await request(app.getHttpServer())
      .get('/api/v1/stocktakes/' + doc.id)
      .auth(warehouseToken, { type: 'bearer' })
      .expect(200);
  });
  it('distinguishes counted zero, preserves original snapshot and blocks recount', async () => {
    const doc = await create();
    const line = doc.lines[0];
    await db.inventory.updateMany({
      where: {
        warehouseId: fixture.warehouse.id,
        materialCode: line.materialCode,
      },
      data: { closingStock: '17.000' },
    });
    const result = await counts(doc.id, [
      { detailId: line.id, actualQuantity: '0' },
    ]).expect(200);
    const counted = result.body.lines.find((l: any) => l.id === line.id);
    expect(counted).toMatchObject({
      systemQuantity: '10.100',
      actualQuantity: '0.000',
      discrepancyQuantity: '-10.100',
      isCounted: true,
    });
    await counts(doc.id, [{ detailId: line.id, actualQuantity: '1' }]).expect(
      409,
    );
    expect(
      (
        await db.inventory.findFirstOrThrow({
          where: {
            warehouseId: fixture.warehouse.id,
            materialCode: line.materialCode,
          },
        })
      ).closingStock!.toFixed(3),
    ).toBe('17.000');
  });
  it('enforces submit/approve permissions and never adjusts inventory', async () => {
    const doc = await create();
    const before = await balances();
    const submit = () =>
      request(app.getHttpServer())
        .post('/api/v1/stocktakes/' + doc.id + '/submit')
        .auth(warehouseToken, { type: 'bearer' });
    await submit().expect(409);
    await counts(
      doc.id,
      doc.lines.map((l: any) => ({ detailId: l.id, actualQuantity: '10.100' })),
    ).expect(200);
    await submit().expect(200);
    await request(app.getHttpServer())
      .post('/api/v1/stocktakes/' + doc.id + '/approve')
      .auth(warehouseToken, { type: 'bearer' })
      .expect(403);
    await request(app.getHttpServer())
      .post('/api/v1/stocktakes/' + doc.id + '/approve')
      .auth(generalToken, { type: 'bearer' })
      .expect(200);
    expect(
      (await db.stockTakeNote.findUniqueOrThrow({ where: { id: doc.id } }))
        .status,
    ).toBe('APPROVED');
    await counts(doc.id, [
      { detailId: doc.lines[0].id, actualQuantity: '1' },
    ]).expect(409);
    expect(await balances()).toEqual(before);
  });
  it('rejects malformed quantities/foreign details and JWT without permission', async () => {
    const doc = await create();
    await counts(doc.id, [
      { detailId: doc.lines[0].id, actualQuantity: '-1' },
    ]).expect(400);
    await counts(doc.id, [
      { detailId: randomUUID(), actualQuantity: '0' },
    ]).expect(400);
    await counts(
      doc.id,
      [{ detailId: doc.lines[0].id, actualQuantity: '0' }],
      salesToken,
    ).expect(403);
    await request(app.getHttpServer()).get('/api/v1/stocktakes').expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/stocktakes')
      .auth(salesToken, { type: 'bearer' })
      .expect(403);
  });
  it('database constraint rejects an inconsistent persisted discrepancy', async () => {
    const doc = await create();
    const id = doc.lines[0].id;
    await counts(doc.id, [{ detailId: id, actualQuantity: '10.100' }]).expect(
      200,
    );
    await expect(
      db.stockTakeDetail.update({
        where: { id },
        data: { discrepancyQuantity: '999' },
      }),
    ).rejects.toBeDefined();
    expect(
      (
        await db.stockTakeDetail.findUniqueOrThrow({ where: { id } })
      ).discrepancyQuantity!.toFixed(3),
    ).toBe('0.000');
  });
});
