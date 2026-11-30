import { randomUUID } from 'crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getOptionsToken } from '@nestjs/throttler';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/common/prisma.service';
import { GlobalHttpExceptionFilter } from '../src/common/http-exception.filter';
import { hashPassword } from '../src/common/password.util';

describe('Master Data API with PostgreSQL', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const prefix = `CAT_${randomUUID().slice(0, 8).toUpperCase()}`;
  const createdAccountIds: string[] = [];
  const createdRoleIds: string[] = [];
  const tokens: Record<string, string> = {};
  const missingId = randomUUID();

  const resources = [
    { path: 'materials', body: { category: 'Thiết bị', unit: 'Cái' } },
    {
      path: 'suppliers',
      body: { email: 'demo@example.com', phone: '+84 900 000 001' },
    },
    { path: 'project-sites', body: { address: 'Địa chỉ thử' } },
  ];

  beforeAll(async () => {
    const databaseUrl = process.env.MASTER_DATA_TEST_DATABASE_URL;
    if (!databaseUrl || !new URL(databaseUrl).pathname.endsWith('_test')) {
      throw new Error(
        'Set MASTER_DATA_TEST_DATABASE_URL to a dedicated PostgreSQL database ending in _test; apply migrations and seed first.',
      );
    }
    process.env.DATABASE_URL = databaseUrl;
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      // Exercise real JWT/permission/password guards; rate limits are outside this suite.
      .overrideProvider(getOptionsToken())
      .useValue({
        throttlers: [{ name: 'default', ttl: 60000, limit: 10000 }],
        skipIf: () => true,
      })
      .compile();
    app = moduleFixture.createNestApplication();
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
    prisma = app.get(PrismaService);

    for (const [role, username] of [
      ['warehouse', 'ketoankho01'],
      ['general', 'ketoantonghop01'],
      ['director', 'giamdoc01'],
      ['sales', 'kinhdoanh01'],
      ['supplier', 'ncc-abc01'],
    ]) {
      const login = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ username, password: 'Password123' });
      expect(login.status).toBe(200);
      tokens[role] = login.body.accessToken;
    }

    const passwordHash = await hashPassword('CatalogTestPassword123');
    for (const [kind, permissions, mustChangePassword] of [
      ['read', ['catalog:view'], false],
      ['write', ['catalog:manage'], false],
      ['change', ['catalog:view', 'catalog:manage'], true],
    ] as const) {
      const role = await prisma.role.create({
        data: {
          code: `${prefix}_${kind}`,
          name: `Test ${kind}`,
          permissions: {
            create: permissions.map((code) => ({
              permission: { connect: { code } },
            })),
          },
        },
      });
      createdRoleIds.push(role.id);
      const account = await prisma.account.create({
        data: {
          username: `${prefix.toLowerCase()}_${kind}`,
          fullName: 'Catalog test',
          roleId: role.id,
          passwordHash,
          mustChangePassword,
        },
      });
      createdAccountIds.push(account.id);
      const login = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          username: account.username,
          password: 'CatalogTestPassword123',
        });
      expect(login.status).toBe(200);
      tokens[kind] = login.body.accessToken;
    }
  }, 30000);

  afterAll(async () => {
    try {
      if (prisma) {
        // Delete only records owned by this run, never truncate shared tables.
        await prisma.material.deleteMany({
          where: { code: { startsWith: prefix } },
        });
        await prisma.supplier.deleteMany({
          where: { code: { startsWith: prefix } },
        });
        await prisma.projectSite.deleteMany({
          where: { code: { startsWith: prefix } },
        });
        await prisma.authEvent.deleteMany({
          where: { accountId: { in: createdAccountIds } },
        });
        await prisma.account.deleteMany({
          where: { id: { in: createdAccountIds } },
        });
        await prisma.role.deleteMany({ where: { id: { in: createdRoleIds } } });
      }
    } finally {
      if (app) await app.close();
    }
  });

  describe.each(resources)('$path', ({ path, body }) => {
    const url = `/api/v1/${path}`;
    const code = `${prefix}_${path.replace(/-/g, '_').toUpperCase()}`;

    it('creates, searches, reads, updates, deactivates and restores without losing the code', async () => {
      const create = await request(app.getHttpServer())
        .post(url)
        .auth(tokens.warehouse, { type: 'bearer' })
        .send({
          code: ` ${code} `,
          name: ` ${prefix} Tên thử `,
          description: 'Ban đầu',
          ...body,
        });
      expect(create.status).toBe(201);
      expect(create.body).toMatchObject({
        code,
        name: `${prefix} Tên thử`,
        isActive: true,
        ...body,
      });
      const id = create.body.id;

      const list = await request(app.getHttpServer())
        .get(url)
        .auth(tokens.general, { type: 'bearer' })
        .query({
          q: code.toLowerCase(),
          page: 1,
          pageSize: 1,
          isActive: true,
          ...(path === 'materials'
            ? { category: 'thiết bị', unit: 'cái' }
            : {}),
        });
      expect(list.status).toBe(200);
      expect(list.body).toMatchObject({
        total: 1,
        page: 1,
        pageSize: 1,
        items: [expect.objectContaining({ id })],
      });

      expect(
        (
          await request(app.getHttpServer())
            .get(`${url}/${id}`)
            .auth(tokens.warehouse, { type: 'bearer' })
        ).body.id,
      ).toBe(id);
      const updated = await request(app.getHttpServer())
        .patch(`${url}/${id}`)
        .auth(tokens.general, { type: 'bearer' })
        .send({ name: `${prefix} Tên mới`, description: null });
      expect(updated.status).toBe(200);
      expect(updated.body).toMatchObject({
        name: `${prefix} Tên mới`,
        description: null,
      });

      const deleted = await request(app.getHttpServer())
        .delete(`${url}/${id}`)
        .auth(tokens.warehouse, { type: 'bearer' });
      expect(deleted.status).toBe(200);
      expect(deleted.body).toMatchObject({ id, code, isActive: false });
      const inactive = await request(app.getHttpServer())
        .get(url)
        .query({ q: code, isActive: false })
        .auth(tokens.warehouse, { type: 'bearer' });
      expect(inactive.body.total).toBe(1);
      const active = await request(app.getHttpServer())
        .get(url)
        .query({ q: code, isActive: true })
        .auth(tokens.warehouse, { type: 'bearer' });
      expect(active.body.total).toBe(0);
      const duplicate = await request(app.getHttpServer())
        .post(url)
        .auth(tokens.warehouse, { type: 'bearer' })
        .send({ code, name: 'Trùng', ...body });
      expect(duplicate.status).toBe(409);
      expect(duplicate.body.code).toBe('CODE_EXISTS');
      const restored = await request(app.getHttpServer())
        .patch(`${url}/${id}`)
        .auth(tokens.warehouse, { type: 'bearer' })
        .send({ isActive: true });
      expect(restored.body).toMatchObject({ id, isActive: true });
    });

    it('enforces uniqueness when two creates race', async () => {
      const results = await Promise.all(
        [1, 2].map(() =>
          request(app.getHttpServer())
            .post(url)
            .auth(tokens.warehouse, { type: 'bearer' })
            .send({ code: `${code}_RACE`, name: `${prefix} Race`, ...body }),
        ),
      );
      expect(results.map((result) => result.status).sort()).toEqual([201, 409]);
      expect(results.find((result) => result.status === 409)?.body.code).toBe(
        'CODE_EXISTS',
      );
    });

    it('preserves case and manually entered code formats instead of inventing normalization rules', async () => {
      const manualCode = `${code}_miền Nam-01`;
      const result = await request(app.getHttpServer())
        .post(url)
        .auth(tokens.warehouse, { type: 'bearer' })
        .send({ code: ` ${manualCode} `, name: `${prefix} Manual`, ...body });
      expect(result.status).toBe(201);
      expect(result.body.code).toBe(manualCode);
    });

    it('treats percent and underscore in code searches as literal characters', async () => {
      for (const suffix of ['50%_A', '50XXA']) {
        expect(
          (
            await request(app.getHttpServer())
              .post(url)
              .auth(tokens.warehouse, { type: 'bearer' })
              .send({
                code: `${code}_${suffix}`,
                name: `${prefix} Literal`,
                ...body,
              })
          ).status,
        ).toBe(201);
      }
      const result = await request(app.getHttpServer())
        .get(url)
        .auth(tokens.warehouse, { type: 'bearer' })
        .query({ q: `${code}_50%_A` });
      expect(result.status).toBe(200);
      expect(result.body.total).toBe(1);
      expect(result.body.items[0].code).toBe(`${code}_50%_A`);
    });

    it('rejects an empty update body', async () => {
      const result = await request(app.getHttpServer())
        .patch(`${url}/${missingId}`)
        .auth(tokens.warehouse, { type: 'bearer' })
        .send({});
      expect(result.status).toBe(400);
      expect(result.body.code).toBe('VALIDATION_ERROR');
    });

    it('paginates in stable code order and returns an empty page past the end', async () => {
      for (const suffix of ['C', 'A', 'B']) {
        const created = await request(app.getHttpServer())
          .post(url)
          .auth(tokens.warehouse, { type: 'bearer' })
          .send({
            code: `${code}_PAGE_${suffix}`,
            name: `${prefix} Page`,
            ...body,
          });
        expect(created.status).toBe(201);
      }
      const page = await request(app.getHttpServer())
        .get(url)
        .auth(tokens.warehouse, { type: 'bearer' })
        .query({ q: `${code}_PAGE`, page: 2, pageSize: 2 });
      expect(page.body).toMatchObject({ total: 3, page: 2, pageSize: 2 });
      expect(
        page.body.items.map((item: { code: string }) => item.code),
      ).toEqual([`${code}_PAGE_C`]);
      const empty = await request(app.getHttpServer())
        .get(url)
        .auth(tokens.warehouse, { type: 'bearer' })
        .query({ q: `${code}_PAGE`, page: 3, pageSize: 2 });
      expect(empty.body).toMatchObject({ total: 3, items: [] });
    });

    it('enforces duplicate-code updates or the immutable supplier code', async () => {
      const first = await request(app.getHttpServer())
        .post(url)
        .auth(tokens.warehouse, { type: 'bearer' })
        .send({ code: `${code}_UPDATE`, name: `${prefix} Update`, ...body });
      expect(first.status).toBe(201);
      const collision = await request(app.getHttpServer())
        .patch(`${url}/${first.body.id}`)
        .auth(tokens.warehouse, { type: 'bearer' })
        .send({ code });
      expect(collision.status).toBe(path === 'suppliers' ? 400 : 409);
    });

    it.each([
      { name: '   ' },
      { name: null },
      { isActive: null },
      { isActive: 'false' },
      { unknownField: 'x' },
    ])('rejects an invalid body %j', async (invalid) => {
      const res = await request(app.getHttpServer())
        .post(url)
        .auth(tokens.warehouse, { type: 'bearer' })
        .send({ code: `${code}_INVALID`, name: 'Test', ...body, ...invalid });
      expect(res.status).toBe(400);
    });

    it.each([
      { page: 0 },
      { pageSize: 101 },
      { page: 'abc' },
      { isActive: 'yes' },
    ])('rejects invalid query %j', async (query) => {
      expect(
        (
          await request(app.getHttpServer())
            .get(url)
            .query(query)
            .auth(tokens.warehouse, { type: 'bearer' })
        ).status,
      ).toBe(400);
    });

    it('distinguishes an invalid UUID from an unknown UUID and rejects null updates', async () => {
      expect(
        (
          await request(app.getHttpServer())
            .get(`${url}/bad-id`)
            .auth(tokens.warehouse, { type: 'bearer' })
        ).status,
      ).toBe(400);
      expect(
        (
          await request(app.getHttpServer())
            .get(`${url}/${missingId}`)
            .auth(tokens.warehouse, { type: 'bearer' })
        ).status,
      ).toBe(404);
      expect(
        (
          await request(app.getHttpServer())
            .patch(`${url}/${missingId}`)
            .auth(tokens.warehouse, { type: 'bearer' })
            .send({ name: null })
        ).status,
      ).toBe(400);
      expect(
        (
          await request(app.getHttpServer())
            .patch(`${url}/${missingId}`)
            .auth(tokens.warehouse, { type: 'bearer' })
            .send({ name: 'Hợp lệ' })
        ).status,
      ).toBe(404);
      expect(
        (
          await request(app.getHttpServer())
            .delete(`${url}/${missingId}`)
            .auth(tokens.warehouse, { type: 'bearer' })
        ).status,
      ).toBe(404);
    });

    it('requires a valid JWT', async () => {
      expect((await request(app.getHttpServer()).get(url)).status).toBe(401);
      expect(
        (
          await request(app.getHttpServer())
            .get(url)
            .auth('invalid-token', { type: 'bearer' })
        ).status,
      ).toBe(401);
    });

    // BA 2026-11-30: SALES được catalog:view -> đọc danh mục 200, vẫn KHÔNG được ghi (403).
    // Nhà cung cấp vẫn bị chặn cả đọc lẫn ghi.
    it.each(['sales', 'supplier'])(
      'enforces read-only access for %s',
      async (role) => {
        expect(
          (
            await request(app.getHttpServer())
              .get(url)
              .auth(tokens[role], { type: 'bearer' })
          ).status,
        ).toBe(role === 'sales' ? 200 : 403);
        expect(
          (
            await request(app.getHttpServer())
              .post(url)
              .auth(tokens[role], { type: 'bearer' })
              .send({ code: `${code}_DENIED`, name: 'Denied', ...body })
          ).status,
        ).toBe(403);
      },
    );

    it('allows director to read but not write catalog (quyết định vận hành 2026-11-18)', async () => {
      expect(
        (
          await request(app.getHttpServer())
            .get(url)
            .auth(tokens.director, { type: 'bearer' })
        ).status,
      ).toBe(200);
      expect(
        (
          await request(app.getHttpServer())
            .post(url)
            .auth(tokens.director, { type: 'bearer' })
            .send({ code: `${code}_DENIED`, name: 'Denied', ...body })
        ).status,
      ).toBe(403);
    });

    it('separates read from write permission and checks every write method', async () => {
      expect(
        (
          await request(app.getHttpServer())
            .get(url)
            .auth(tokens.read, { type: 'bearer' })
        ).status,
      ).toBe(200);
      expect(
        (
          await request(app.getHttpServer())
            .post(url)
            .auth(tokens.read, { type: 'bearer' })
            .send({ code: `${code}_DENIED`, name: 'Denied', ...body })
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app.getHttpServer())
            .patch(`${url}/${missingId}`)
            .auth(tokens.read, { type: 'bearer' })
            .send({ name: 'Denied' })
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app.getHttpServer())
            .delete(`${url}/${missingId}`)
            .auth(tokens.read, { type: 'bearer' })
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app.getHttpServer())
            .get(url)
            .auth(tokens.write, { type: 'bearer' })
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app.getHttpServer())
            .post(url)
            .auth(tokens.write, { type: 'bearer' })
            .send({ code: `${code}_WRITE`, name: `${prefix} Write`, ...body })
        ).status,
      ).toBe(201);
    });

    it('requires a password change before accessing the catalog', async () => {
      const res = await request(app.getHttpServer())
        .get(url)
        .auth(tokens.change, { type: 'bearer' });
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('PASSWORD_CHANGE_REQUIRED');
    });
  });

  it('rejects invalid supplier email and phone formats', async () => {
    for (const invalid of [{ email: 'not-an-email' }, { phone: 'abc' }]) {
      const res = await request(app.getHttpServer())
        .post('/api/v1/suppliers')
        .auth(tokens.warehouse, { type: 'bearer' })
        .send({ code: `${prefix}_BAD_CONTACT`, name: 'Contact', ...invalid });
      expect(res.status).toBe(400);
    }
  });

  it('stores a manual SPCT reference shared by material variants and supports clearing it', async () => {
    const spctCode = `${prefix}_Hợp đồng/SPCT`;
    const ids: string[] = [];
    for (const suffix of ['1', '2']) {
      const created = await request(app.getHttpServer())
        .post('/api/v1/materials')
        .auth(tokens.warehouse, { type: 'bearer' })
        .send({
          code: `${prefix}_SPCT_VARIANT_${suffix}`,
          name: `${prefix} Variant`,
          category: 'Cáp',
          unit: 'Mét',
          spctCode: ` ${spctCode} `,
        });
      expect(created.status).toBe(201);
      expect(created.body.spctCode).toBe(spctCode);
      ids.push(created.body.id);
    }
    const list = await request(app.getHttpServer())
      .get('/api/v1/materials')
      .auth(tokens.warehouse, { type: 'bearer' })
      .query({ spctCode });
    expect(list.status).toBe(200);
    expect(list.body.total).toBe(2);
    const cleared = await request(app.getHttpServer())
      .patch(`/api/v1/materials/${ids[0]}`)
      .auth(tokens.warehouse, { type: 'bearer' })
      .send({ spctCode: null });
    expect(cleared.status).toBe(200);
    expect(cleared.body.spctCode).toBeNull();
  });

  it('publishes all CRUD paths and typed response schemas in Swagger', () => {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().addBearerAuth().build(),
    );
    for (const { path } of resources) {
      expect(
        document.paths[`/api/v1/${path}`].get?.responses['200'],
      ).toHaveProperty('content');
      expect(
        document.paths[`/api/v1/${path}`].post?.responses['201'],
      ).toHaveProperty('content');
      expect(document.paths[`/api/v1/${path}/{id}`].patch).toBeDefined();
      expect(document.paths[`/api/v1/${path}/{id}`].delete).toBeDefined();
    }
  });
});
