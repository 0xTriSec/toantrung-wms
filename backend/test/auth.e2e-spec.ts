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
      .send({ roleCode: 'DIRECTOR', reason: 'Chuyen cong tac sang giam doc', currentPassword: 'Password123' });
    expect(patch.status).toBe(200);
    expect(patch.body.role).toBe('DIRECTOR');

    // Hoàn trả về SALES để các test sau idempotent (seed giữ kinhdoanh01 là SALES).
    const revert = await request(app.getHttpServer())
      .patch(`/api/v1/users/${target.id}`)
      .set('Authorization', `Bearer ${adminAccess}`)
      .send({ roleCode: 'SALES', reason: 'Hoan tra vai tro kinh doanh', currentPassword: 'Password123' });
    expect(revert.status).toBe(200);
    expect(revert.body.role).toBe('SALES');
  });

  it('doi vai tro thieu ly do tra 400, sai step-up tra 403 STEP_UP_FAILED', async () => {
    const list = await request(app.getHttpServer())
      .get('/api/v1/users?q=kinhdoanh01')
      .set('Authorization', `Bearer ${adminAccess}`);
    expect(list.status).toBe(200);
    const target = (list.body.items as any[]).find((u) => u.username === 'kinhdoanh01');
    expect(target).toBeDefined();

    const noReason = await request(app.getHttpServer())
      .patch(`/api/v1/users/${target.id}`)
      .set('Authorization', `Bearer ${adminAccess}`)
      .send({ roleCode: 'DIRECTOR' });
    expect(noReason.status).toBe(400);
    expect(noReason.body.code).toBe('VALIDATION_ERROR');

    const badStepUp = await request(app.getHttpServer())
      .patch(`/api/v1/users/${target.id}`)
      .set('Authorization', `Bearer ${adminAccess}`)
      .send({ roleCode: 'DIRECTOR', reason: 'Chuyen cong tac sang giam doc', currentPassword: 'SaiMatKhau123' });
    expect(badStepUp.status).toBe(403);
    expect(badStepUp.body.code).toBe('STEP_UP_FAILED');
  });

  it('tu doi vai tro bi chan 403 CANNOT_CHANGE_OWN_ROLE', async () => {
    const me = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${adminAccess}`);
    expect(me.status).toBe(200);
    const selfId = me.body.user.id;
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/users/${selfId}`)
      .set('Authorization', `Bearer ${adminAccess}`)
      .send({ roleCode: 'SALES', reason: 'Tu doi vai tro cua minh' });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('CANNOT_CHANGE_OWN_ROLE');
  });

  it('doi SUPPLIER sang noi bo bi chan 409 ROLE_CHANGE_NOT_ALLOWED', async () => {
    const list = await request(app.getHttpServer())
      .get('/api/v1/users?q=ncc-abc01')
      .set('Authorization', `Bearer ${adminAccess}`);
    expect(list.status).toBe(200);
    const target = (list.body.items as any[]).find((u) => u.username === 'ncc-abc01');
    expect(target).toBeDefined();
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/users/${target.id}`)
      .set('Authorization', `Bearer ${adminAccess}`)
      .send({ roleCode: 'SALES', reason: 'Chuyen nha cung cap sang noi bo' });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('ROLE_CHANGE_NOT_ALLOWED');
  });

  it('vai tro khong co user:manage bi chan 403 khi goi /users', async () => {
    const khoLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ username: 'ketoankho01', password: 'Password123' });
    expect(khoLogin.status).toBe(200);
    const khoList = await request(app.getHttpServer())
      .get('/api/v1/users?page=1&pageSize=5')
      .set('Authorization', `Bearer ${khoLogin.body.accessToken}`);
    expect(khoList.status).toBe(403);
    expect(khoList.body.code).toBe('FORBIDDEN');

    const nccLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ username: 'ncc-abc01', password: 'Password123' });
    expect(nccLogin.status).toBe(200);
    const nccList = await request(app.getHttpServer())
      .get('/api/v1/users?page=1&pageSize=5')
      .set('Authorization', `Bearer ${nccLogin.body.accessToken}`);
    expect(nccList.status).toBe(403);
    expect(nccList.body.code).toBe('FORBIDDEN');
  });

  it('vong doi lock/unlock/disable/enable va sai ma tran 409', async () => {
    const list = await request(app.getHttpServer())
      .get('/api/v1/users?q=kinhdoanh01')
      .set('Authorization', `Bearer ${adminAccess}`);
    expect(list.status).toBe(200);
    const target = (list.body.items as any[]).find((u) => u.username === 'kinhdoanh01');
    expect(target).toBeDefined();
    const id = target.id as string;

    // Sai ma tran: unlock khi dang ACTIVE -> 409, enable khi dang ACTIVE -> 409
    const unlockActive = await request(app.getHttpServer())
      .post(`/api/v1/users/${id}/unlock`)
      .set('Authorization', `Bearer ${adminAccess}`);
    expect(unlockActive.status).toBe(409);
    expect(unlockActive.body.code).toBe('INVALID_STATUS_TRANSITION');

    const enableActive = await request(app.getHttpServer())
      .post(`/api/v1/users/${id}/enable`)
      .set('Authorization', `Bearer ${adminAccess}`);
    expect(enableActive.status).toBe(409);
    expect(enableActive.body.code).toBe('INVALID_STATUS_TRANSITION');

    // ACTIVE -> LOCKED
    const lock = await request(app.getHttpServer())
      .post(`/api/v1/users/${id}/lock`)
      .set('Authorization', `Bearer ${adminAccess}`);
    expect(lock.status).toBe(200);
    expect(lock.body.status).toBe('LOCKED');

    // Dang LOCKED ma lock lai -> 409
    const lockAgain = await request(app.getHttpServer())
      .post(`/api/v1/users/${id}/lock`)
      .set('Authorization', `Bearer ${adminAccess}`);
    expect(lockAgain.status).toBe(409);
    expect(lockAgain.body.code).toBe('INVALID_STATUS_TRANSITION');

    // Tai khoan LOCKED dang nhap dung mat khau van 403 ACCOUNT_LOCKED
    const lockedLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ username: 'kinhdoanh01', password: 'Password123' });
    expect(lockedLogin.status).toBe(403);
    expect(lockedLogin.body.code).toBe('ACCOUNT_LOCKED');

    // LOCKED -> ACTIVE
    const unlock = await request(app.getHttpServer())
      .post(`/api/v1/users/${id}/unlock`)
      .set('Authorization', `Bearer ${adminAccess}`);
    expect(unlock.status).toBe(200);
    expect(unlock.body.status).toBe('ACTIVE');

    // ACTIVE -> DISABLED (SALES khong nhay cam nen chi can reason)
    const disable = await request(app.getHttpServer())
      .post(`/api/v1/users/${id}/disable`)
      .set('Authorization', `Bearer ${adminAccess}`)
      .send({ reason: 'Nghi viec het han su dung' });
    expect(disable.status).toBe(200);
    expect(disable.body.status).toBe('DISABLED');

    const disabledLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ username: 'kinhdoanh01', password: 'Password123' });
    expect(disabledLogin.status).toBe(403);
    expect(disabledLogin.body.code).toBe('ACCOUNT_LOCKED');

    // DISABLED -> ACTIVE (phuc hoi de khong anh huong seed)
    const enable = await request(app.getHttpServer())
      .post(`/api/v1/users/${id}/enable`)
      .set('Authorization', `Bearer ${adminAccess}`);
    expect(enable.status).toBe(200);
    expect(enable.body.status).toBe('ACTIVE');

    const okLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ username: 'kinhdoanh01', password: 'Password123' });
    expect(okLogin.status).toBe(200);
    void adminCookie;
  });
});
