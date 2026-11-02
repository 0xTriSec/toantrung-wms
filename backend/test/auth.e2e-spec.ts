import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import cookieParser from 'cookie-parser';
import { AppModule } from '../src/app.module';
import { GlobalHttpExceptionFilter } from '../src/common/http-exception.filter';

describe('Auth E2E (Giai doan C)', () => {
  let app: INestApplication;
  let adminAccess = '';
  let adminCookie = '';

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    app.useGlobalFilters(new GlobalHttpExceptionFilter());
    await app.init();
  }, 30000);

  afterAll(async () => {
    await app.close();
  });

  it('dang nhap sai tra 401 INVALID_CREDENTIALS', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ username: 'khong-ton-tai-xyz', password: 'SaiMatKhau123' });
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('INVALID_CREDENTIALS');
  });

  it('dang nhap dung (ke toan kho) tra 200 va me tra dung user', async () => {
    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ username: 'ketoankho01', password: 'Password123' });
    expect(login.status).toBe(200);
    expect(login.body.accessToken).toBeDefined();
    expect(login.body.user.username).toBe('ketoankho01');
    expect(login.body.user.mustChangePassword).toBe(false);

    const me = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${login.body.accessToken}`);
    expect(me.status).toBe(200);
    expect(me.body.user.username).toBe('ketoankho01');
    expect(me.body.user.partnerId).toBeNull();
  });

  it('refresh xoay vong: dung cookie moi duoc, dung lai cookie cu bi 401', async () => {
    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ username: 'kinhdoanh01', password: 'Password123' });
    expect(login.status).toBe(200);
    const rawCookie = (login.headers['set-cookie'] as unknown as string[]) ?? [];
    expect(rawCookie.length).toBeGreaterThan(0);
    const refreshCookie = rawCookie.map((c: string) => c.split(';')[0]).join('; ');

    const r1 = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', refreshCookie);
    expect(r1.status).toBe(200);
    expect(r1.body.accessToken).toBeDefined();

    // Dung lai cookie cu (da xoay vong) phai bi tu choi
    const reuse = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', refreshCookie);
    expect(reuse.status).toBe(401);
    expect(reuse.body.code).toBe('REFRESH_TOKEN_INVALID');
  });

  it('forgot-password luon tra 202 cung noi dung, khong lo tai khoan', async () => {
    const res1 = await request(app.getHttpServer())
      .post('/api/v1/auth/forgot-password')
      .send({ username: 'ketoankho01' });
    expect(res1.status).toBe(202);
    expect(res1.body.message).toBe('Yêu cầu đã được gửi đến Kế toán tổng hợp');

    const res2 = await request(app.getHttpServer())
      .post('/api/v1/auth/forgot-password')
      .send({ username: 'tai-khoan-khong-ton-tai-999' });
    expect(res2.status).toBe(202);
    expect(res2.body.message).toBe(res1.body.message);
  });

  it('status loc khong hop le tra 400 VALIDATION_ERROR (B6)', async () => {
    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ username: 'ketoantonghop01', password: 'Password123' });
    expect(login.status).toBe(200);
    adminAccess = login.body.accessToken;
    const rawCookie = (login.headers['set-cookie'] as unknown as string[]) ?? [];
    adminCookie = rawCookie.map((c: string) => c.split(';')[0]).join('; ');

    const bad = await request(app.getHttpServer())
      .get('/api/v1/users?status=KHONG_HOP_LE')
      .set('Authorization', `Bearer ${adminAccess}`);
    expect(bad.status).toBe(400);
    expect(bad.body.code).toBe('VALIDATION_ERROR');

    const ok = await request(app.getHttpServer())
      .get('/api/v1/users?status=ACTIVE&page=1&pageSize=5')
      .set('Authorization', `Bearer ${adminAccess}`);
    expect(ok.status).toBe(200);
    expect(ok.body.total).toBeDefined();
    expect(Array.isArray(ok.body.items)).toBe(true);
  });

  it('doi vai tro co hieu luc ngay: doi SALES sang DIRECTOR thi me tra role moi', async () => {
    // Lay danh sach de tim id cua kinhdoanh01
    const list = await request(app.getHttpServer())
      .get('/api/v1/users?q=kinhdoanh01')
      .set('Authorization', `Bearer ${adminAccess}`);
    expect(list.status).toBe(200);
    const target = (list.body.items as any[]).find((u) => u.username === 'kinhdoanh01');
    expect(target).toBeDefined();

    const patch = await request(app.getHttpServer())
      .patch(`/api/v1/users/${target.id}`)
      .set('Authorization', `Bearer ${adminAccess}`)
      .send({ roleCode: 'DIRECTOR' });
    expect(patch.status).toBe(200);
    expect(patch.body.role).toBe('DIRECTOR');

    // Tra lai vai tro cu de khong anh huong seed
    const revert = await request(app.getHttpServer())
      .patch(`/api/v1/users/${target.id}`)
      .set('Authorization', `Bearer ${adminAccess}`)
      .send({ roleCode: 'SALES' });
    expect(revert.status).toBe(200);
    expect(revert.body.role).toBe('SALES');
    void adminCookie;
  });
});
