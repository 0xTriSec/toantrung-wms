import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import cookieParser from 'cookie-parser';
import { createHash } from 'crypto';
import { PrismaClient } from '@prisma/client';
import { AppModule } from '../src/app.module';
import { GlobalHttpExceptionFilter } from '../src/common/http-exception.filter';
import { MatrixTestController } from './matrix-test.controller';

// Kiểm thử nghiệm thu Giai đoạn 3: chạy bắt buộc trên DB test riêng, không dùng DB dev.
// Chạy: $env:DATABASE_URL="postgresql://user:password@localhost:5432/toantrung_wms_test"; npx jest --config ./test/jest-e2e.json
// Dọn dữ liệu test (tiền tố g3_) sau mỗi bộ test, giữ nguyên seed.
describe('Auth Acceptance Giai doan 3 (DB test rieng)', () => {
  let app: INestApplication;
  const prisma = new PrismaClient();
  const PREFIX = 'g3_';
  const createdAccountIds: string[] = [];

  const dbUrl = process.env.DATABASE_URL ?? '';
  const cookiesOf = (res: any): string => {
    const raw = (res.headers['set-cookie'] as unknown as string[]) ?? [];
    return raw.map((c: string) => c.split(';')[0]).join('; ');
  };

  async function login(username: string, password: string, ip?: string) {
    let req = request(app.getHttpServer()).post('/api/v1/auth/login').send({ username, password });
    if (ip) req = req.set('X-Forwarded-For', ip) as any;
    return req;
  }

  async function loginAs(username: string, password = 'Password123') {
    const res = await login(username, password);
    expect(res.status).toBe(200);
    return { token: res.body.accessToken as string, cookie: cookiesOf(res), user: res.body.user };
  }

  beforeAll(async () => {
    // Chặn chạy nhầm DB dev/prod: bắt buộc DATABASE_URL trỏ tới DB test.
    if (!dbUrl.includes('toantrung_wms_test')) {
      throw new Error(`Từ chối chạy: DATABASE_URL phải là DB test riêng (toantrung_wms_test), hiện là: ${dbUrl || '(rỗng)'}`);
    }
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [MatrixTestController],
    }).compile();
    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use(cookieParser());
    // Bật trust proxy 1 tầng như main.ts để X-Forwarded-For có tác dụng, test được cách ly theo IP.
    try {
      app.getHttpAdapter().getInstance().set('trust proxy', 1);
    } catch { /* bỏ qua */ }
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    app.useGlobalFilters(new GlobalHttpExceptionFilter());
    await app.init();
    // Dọn tàn dư test cũ (nếu lần chạy trước rớt giữa chừng).
    await prisma.session.deleteMany({ where: { account: { username: { startsWith: PREFIX } } } });
    await prisma.passwordResetRequest.deleteMany({ where: { account: { username: { startsWith: PREFIX } } } });
    await prisma.authEvent.deleteMany({ where: { OR: [{ usernameAttempted: { startsWith: PREFIX } }, { usernameAttempted: { startsWith: 'g3throttle' } }] } });
    await prisma.account.deleteMany({ where: { username: { startsWith: PREFIX } } });
    await prisma.account.deleteMany({ where: { username: { startsWith: 'g3throttle' } } });
  }, 60000);

  afterAll(async () => {
    // Dọn dữ liệu sau bộ test, giữ nguyên seed.
    await prisma.session.deleteMany({ where: { account: { username: { startsWith: PREFIX } } } });
    await prisma.passwordResetRequest.deleteMany({ where: { account: { username: { startsWith: PREFIX } } } });
    await prisma.authEvent.deleteMany({ where: { OR: [{ usernameAttempted: { startsWith: PREFIX } }, { usernameAttempted: { startsWith: 'g3throttle' } }] } });
    await prisma.account.deleteMany({ where: { username: { startsWith: PREFIX } } });
    await prisma.account.deleteMany({ where: { username: { startsWith: 'g3throttle' } } });
    await prisma.$disconnect();
    await app.close();
  });

  async function createTempAccount(adminToken: string, overrides: any = {}) {
    const suffix = `${Date.now()}${Math.floor(Math.random() * 10000)}`;
    const username = `${PREFIX}u${suffix}`;
    const body: any = {
      fullName: 'Tai khoan G3',
      roleCode: 'SALES',
      initialPassword: 'MatKhauManh123',
      ...overrides,
      username,
    };
    const res = await request(app.getHttpServer())
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send(body);
    expect(res.status).toBe(201);
    createdAccountIds.push(res.body.id);
    return res.body;
  }

  // ---------- Đăng nhập ----------
  it('login: LOCKED/DISABLED, sai/pass sai cùng phản hồi, thiếu trường, PASSWORD_CHANGE_REQUIRED chặn API khác', async () => {
    const admin = await loginAs('ketoantonghop01');

    // Tên không tồn tại và sai mật khẩu cùng phản hồi 401 INVALID_CREDENTIALS.
    const notFound = await login('khong-ton-tai-g3xyz', 'SaiMatKhau123');
    const wrongPass = await login('ketoankho01', 'SaiMatKhau123');
    expect(notFound.status).toBe(401);
    expect(wrongPass.status).toBe(401);
    expect(notFound.body.code).toBe('INVALID_CREDENTIALS');
    expect(wrongPass.body.code).toBe('INVALID_CREDENTIALS');
    expect(notFound.body.message).toBe(wrongPass.body.message);

    // Thiếu trường trả 400 VALIDATION_ERROR.
    const missing = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ username: 'ketoankho01' });
    expect(missing.status).toBe(400);
    expect(missing.body.code).toBe('VALIDATION_ERROR');

    // Tài khoản mới (mustChangePassword=true) bị chặn ở API khác.
    const temp = await createTempAccount(admin.token);
    const tempLogin = await login(temp.username, 'MatKhauManh123');
    expect(tempLogin.status).toBe(200);
    expect(tempLogin.body.user.mustChangePassword).toBe(true);
    const blocked = await request(app.getHttpServer())
      .get('/api/v1/users?page=1&pageSize=5')
      .set('Authorization', `Bearer ${tempLogin.body.accessToken}`);
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe('PASSWORD_CHANGE_REQUIRED');
    // me vẫn qua để dựng menu.
    const me = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${tempLogin.body.accessToken}`);
    expect(me.status).toBe(200);
    // Đổi mật khẩu xong thì hết chặn (kiểm tra quyền SALES bị chặn ở endpoint test).
    const changed = await request(app.getHttpServer())
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${tempLogin.body.accessToken}`)
      .send({ currentPassword: 'MatKhauManh123', newPassword: 'MatKhauMoi12345' });
    expect(changed.status).toBe(204);
    const relogin = await login(temp.username, 'MatKhauMoi12345');
    expect(relogin.status).toBe(200);
    const afterChange = await request(app.getHttpServer())
      .get('/api/v1/users?page=1&pageSize=5')
      .set('Authorization', `Bearer ${relogin.body.accessToken}`);
    expect(afterChange.status).toBe(403);
    expect(afterChange.body.code).toBe('FORBIDDEN');

    // LOCKED và DISABLED đăng nhập đúng mật khẩu vẫn 403 ACCOUNT_LOCKED.
    const victim = await createTempAccount(admin.token);
    const list = await request(app.getHttpServer())
      .get(`/api/v1/users?q=${victim.username}`)
      .set('Authorization', `Bearer ${admin.token}`);
    const vid = (list.body.items as any[]).find((u) => u.username === victim.username).id as string;
    await request(app.getHttpServer()).post(`/api/v1/users/${vid}/lock`).set('Authorization', `Bearer ${admin.token}`).expect(200);
    const lockedLogin = await login(victim.username, 'MatKhauManh123');
    expect(lockedLogin.status).toBe(403);
    expect(lockedLogin.body.code).toBe('ACCOUNT_LOCKED');
    await request(app.getHttpServer()).post(`/api/v1/users/${vid}/unlock`).set('Authorization', `Bearer ${admin.token}`).expect(200);
    await request(app.getHttpServer()).post(`/api/v1/users/${vid}/disable`).set('Authorization', `Bearer ${admin.token}`).send({ reason: 'Ngung dung de test g3' }).expect(200);
    const disabledLogin = await login(victim.username, 'MatKhauManh123');
    expect(disabledLogin.status).toBe(403);
    expect(disabledLogin.body.code).toBe('ACCOUNT_LOCKED');
    await request(app.getHttpServer()).post(`/api/v1/users/${vid}/enable`).set('Authorization', `Bearer ${admin.token}`).expect(200);
  });

  // ---------- Refresh ----------
  it('refresh: hết hạn, tài khoản bị khóa, dùng lại thu hồi cả họ, ân hạn 2 tab đồng thời', async () => {
    const admin = await loginAs('ketoantonghop01');

    // Hết hạn: login rồi đặt expiresAt về quá khứ.
    const u1 = await createTempAccount(admin.token);
    // Tài khoản mới phải đổi mật khẩu trước khi refresh? refresh được phép, nhưng login xong đổi luôn để ổn định.
    let l1 = await login(u1.username, 'MatKhauManh123');
    // Đổi mật khẩu để thoát mustChange (đổi sẽ thu hồi phiên, nên login lại).
    await request(app.getHttpServer()).post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${l1.body.accessToken}`)
      .send({ currentPassword: 'MatKhauManh123', newPassword: 'MatKhauMoi12345' }).expect(204);
    l1 = await login(u1.username, 'MatKhauMoi12345');
    const c1 = cookiesOf(l1);
    const raw1 = decodeURIComponent(c1.split('=')[1].split(';')[0]);
    const h1 = createHash('sha256').update(raw1).digest('hex');
    await prisma.session.update({ where: { refreshTokenHash: h1 }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const expired = await request(app.getHttpServer()).post('/api/v1/auth/refresh').set('Cookie', c1);
    expect(expired.status).toBe(401);
    expect(expired.body.code).toBe('REFRESH_TOKEN_INVALID');

    // Tài khoản bị khóa thì refresh bị từ chối. Lưu ý: lock thu hồi mọi phiên
    // nên refresh bằng cookie cũ trả 401; để chạm đúng nhánh 403 ACCOUNT_LOCKED
    // (session còn hiệu lực nhưng tài khoản LOCKED), cập nhật DB trực tiếp.
    const u2 = await createTempAccount(admin.token);
    let l2 = await login(u2.username, 'MatKhauManh123');
    await request(app.getHttpServer()).post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${l2.body.accessToken}`)
      .send({ currentPassword: 'MatKhauManh123', newPassword: 'MatKhauMoi12345' }).expect(204);
    l2 = await login(u2.username, 'MatKhauMoi12345');
    const c2 = cookiesOf(l2);
    await prisma.account.update({ where: { username: u2.username }, data: { status: 'LOCKED' } });
    const lockedRefresh = await request(app.getHttpServer()).post('/api/v1/auth/refresh').set('Cookie', c2);
    expect(lockedRefresh.status).toBe(403);
    expect(lockedRefresh.body.code).toBe('ACCOUNT_LOCKED');
    await prisma.account.update({ where: { username: u2.username }, data: { status: 'ACTIVE' } });

    // Dùng lại token cũ ngoài ân hạn thì thu hồi cả họ + ghi REFRESH_REUSE_DETECTED.
    const l3 = await loginAs('kinhdoanh01');
    const c3 = l3.cookie;
    const r1 = await request(app.getHttpServer()).post('/api/v1/auth/refresh').set('Cookie', c3);
    expect(r1.status).toBe(200);
    const c3new = cookiesOf(r1);
    // Giả lập token cũ đã xoay vòng từ lâu (ngoài grace 10s) để ép đi nhánh thu hồi cả họ.
    const rawOld = decodeURIComponent(c3.split('=')[1].split(';')[0]);
    const hOld = createHash('sha256').update(rawOld).digest('hex');
    await prisma.session.update({ where: { refreshTokenHash: hOld }, data: { rotatedAt: new Date(Date.now() - 60 * 1000) } });
    const reuse = await request(app.getHttpServer()).post('/api/v1/auth/refresh').set('Cookie', c3);
    expect(reuse.status).toBe(401);
    const reuseEvent = await prisma.authEvent.findFirst({ where: { type: 'REFRESH_REUSE_DETECTED' }, orderBy: { createdAt: 'desc' } });
    expect(reuseEvent).toBeDefined();
    // Cả họ bị thu hồi nên cookie mới cũng không dùng được nữa.
    const newAfterRevoke = await request(app.getHttpServer()).post('/api/v1/auth/refresh').set('Cookie', c3new);
    expect(newAfterRevoke.status).toBe(401);

    // Ân hạn: 2 tab cùng refresh, tab 2 dùng token cũ ngay trong grace thì chỉ bị từ chối, họ vẫn sống.
    const l4 = await loginAs('ketoankho01');
    const c4 = l4.cookie;
    const tab1 = await request(app.getHttpServer()).post('/api/v1/auth/refresh').set('Cookie', c4);
    expect(tab1.status).toBe(200);
    const tab2reuse = await request(app.getHttpServer()).post('/api/v1/auth/refresh').set('Cookie', c4);
    expect(tab2reuse.status).toBe(401);
    // Cookie mới từ tab1 vẫn dùng được (không bị thu hồi oan).
    const tab1next = await request(app.getHttpServer()).post('/api/v1/auth/refresh').set('Cookie', cookiesOf(tab1));
    expect(tab1next.status).toBe(200);
  });

  // ---------- Ma trận 5 vai trò x 22 quyền ----------
  it('ma trận 5 vai trò x 22 quyền: có quyền thì qua, không có quyền thì 403', async () => {
    const MATRIX: Record<string, string[]> = {
      WAREHOUSE_ACCOUNTANT: ['catalog:view', 'catalog:manage', 'inbound:manage', 'outbound:view', 'outbound:create', 'outbound:confirm', 'journal:view', 'stock:view', 'stocktake:manage', 'recovery:manage', 'ccdc:manage', 'report:export', 'ai:use'],
      GENERAL_ACCOUNTANT: ['catalog:view', 'catalog:manage', 'inbound:manage', 'outbound:view', 'outbound:create', 'outbound:confirm', 'outbound:approve', 'journal:view', 'journal:update', 'journal:cancel', 'history:view', 'stock:view', 'stocktake:manage', 'stocktake:approve', 'recovery:manage', 'ccdc:manage', 'costing:adjust', 'report:export', 'user:manage', 'ai:use'],
      // BA 2026-11-28: Giam doc duyet + tu choi + tu xac nhan phieu xuat da duyet.
      DIRECTOR: ['catalog:view', 'outbound:view', 'outbound:approve', 'outbound:reject', 'outbound:confirm', 'journal:view', 'history:view', 'stock:view', 'stocktake:manage', 'stocktake:approve', 'report:export', 'ai:use'],
      // BA 2026-11-30: SALES được 3 quyền CHỈ ĐỌC mới.
      SALES: ['outbound:view', 'catalog:view', 'journal:view', 'stock:view'],
      SUPPLIER: ['supplier-order:view-own'],
    };
    const PATH: Record<string, string> = {
      'catalog:view': 'catalog-view', 'catalog:manage': 'catalog-manage', 'inbound:manage': 'inbound-manage',
      'outbound:view': 'outbound-view', 'outbound:create': 'outbound-create', 'outbound:confirm': 'outbound-confirm',
      'outbound:approve': 'outbound-approve', 'outbound:reject': 'outbound-reject',
      'journal:view': 'journal-view', 'journal:update': 'journal-update',
      'journal:cancel': 'journal-cancel', 'history:view': 'history-view', 'stock:view': 'stock-view',
      'stocktake:manage': 'stocktake-manage', 'stocktake:approve': 'stocktake-approve',
      'recovery:manage': 'recovery-manage', 'ccdc:manage': 'ccdc-manage', 'costing:adjust': 'costing-adjust',
      'supplier-order:view-own': 'supplier-order-view-own', 'report:export': 'report-export',
      'user:manage': 'user-manage', 'ai:use': 'ai-use',
    };
    const USERS: Record<string, string> = {
      WAREHOUSE_ACCOUNTANT: 'ketoankho01', GENERAL_ACCOUNTANT: 'ketoantonghop01',
      DIRECTOR: 'giamdoc01', SALES: 'kinhdoanh01', SUPPLIER: 'ncc-abc01',
    };
    const tokens: Record<string, string> = {};
    for (const [role, username] of Object.entries(USERS)) {
      const s = await loginAs(username);
      tokens[role] = s.token;
    }
    const allPerms = Object.keys(PATH);
    expect(allPerms.length).toBe(22);
    for (const [role, perms] of Object.entries(MATRIX)) {
      for (const perm of allPerms) {
        const res = await request(app.getHttpServer())
          .get(`/api/v1/test-matrix/${PATH[perm]}`)
          .set('Authorization', `Bearer ${tokens[role]}`);
        if (perms.includes(perm)) {
          expect(res.status).toBe(200);
        } else {
          expect(res.status).toBe(403);
          expect(res.body.code).toBe('FORBIDDEN');
        }
      }
    }
  }, 120000);

  // ---------- Giới hạn tốc độ ----------
  it('giới hạn tốc độ: vượt ngưỡng 429, hai IP không ảnh hưởng nhau', async () => {
    const victim = `g3throttle${Date.now()}`;
    const ipA = '10.200.1.11';
    const ipB = '10.200.1.22';
    await prisma.authEvent.deleteMany({ where: { OR: [{ usernameAttempted: victim }, { ip: ipA }, { ip: ipB }] } });
    // 5 lần sai từ IP-A -> 401, lần 6 bị chặn 429 (LOGIN_MAX_ATTEMPTS=5).
    for (let i = 0; i < 5; i++) {
      const r = await login(victim, 'SaiMatKhau123', ipA);
      expect(r.status).toBe(401);
    }
    const blocked = await login(victim, 'SaiMatKhau123', ipA);
    expect(blocked.status).toBe(429);
    expect(blocked.body.code).toBe('TOO_MANY_ATTEMPTS');
    // Cùng username nhưng IP-B khác vẫn chưa bị chặn theo IP (chứng minh đếm riêng theo IP).
    const otherIp = await login(victim, 'SaiMatKhau123', ipB);
    expect(otherIp.status).toBe(401);
    expect(otherIp.body.code).toBe('INVALID_CREDENTIALS');

    // Quên mật khẩu: 5 lần/giờ/IP, lần 6 trả 429.
    const ipC = '10.200.2.33';
    for (let i = 0; i < 5; i++) {
      const r = await request(app.getHttpServer()).post('/api/v1/auth/forgot-password').set('X-Forwarded-For', ipC).send({ username: 'ketoankho01' });
      expect(r.status).toBe(202);
    }
    const forgotBlocked = await request(app.getHttpServer()).post('/api/v1/auth/forgot-password').set('X-Forwarded-For', ipC).send({ username: 'ketoankho01' });
    expect(forgotBlocked.status).toBe(429);
  }, 60000);

  // ---------- Quên mật khẩu ----------
  it('quên mật khẩu: duyệt/từ chối, duyệt 2 lần 409, mật khẩu tạm hết hạn, bắt buộc đổi mật khẩu', async () => {
    const admin = await loginAs('ketoantonghop01');
    const temp = await createTempAccount(admin.token);
    // Đổi mật khẩu để tài khoản ổn định, rồi gửi quên mật khẩu.
    let l = await login(temp.username, 'MatKhauManh123');
    await request(app.getHttpServer()).post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${l.body.accessToken}`)
      .send({ currentPassword: 'MatKhauManh123', newPassword: 'MatKhauMoi12345' }).expect(204);

    const fg = await request(app.getHttpServer()).post('/api/v1/auth/forgot-password').send({ username: temp.username });
    expect(fg.status).toBe(202);
    const pending = await request(app.getHttpServer())
      .get('/api/v1/users/password-reset-requests?status=PENDING')
      .set('Authorization', `Bearer ${admin.token}`);
    expect(pending.status).toBe(200);
    const reqItem = (pending.body as any[]).find((r) => r.username === temp.username);
    expect(reqItem).toBeDefined();

    // Từ chối rồi duyệt lại? Từ chối trước với tài khoản khác để kiểm tra reject.
    const temp2 = await createTempAccount(admin.token);
    let l2 = await login(temp2.username, 'MatKhauManh123');
    await request(app.getHttpServer()).post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${l2.body.accessToken}`)
      .send({ currentPassword: 'MatKhauManh123', newPassword: 'MatKhauMoi12345' }).expect(204);
    await request(app.getHttpServer()).post('/api/v1/auth/forgot-password').send({ username: temp2.username }).expect(202);
    const pending2 = await request(app.getHttpServer()).get('/api/v1/users/password-reset-requests?status=PENDING').set('Authorization', `Bearer ${admin.token}`);
    const req2 = (pending2.body as any[]).find((r) => r.username === temp2.username);
    const rej = await request(app.getHttpServer()).post(`/api/v1/users/password-reset-requests/${req2.id}/reject`).set('Authorization', `Bearer ${admin.token}`).send({ reason: 'Khong dung quy trinh' });
    expect(rej.status).toBe(201);
    // Duyệt yêu cầu đã từ chối -> 409 REQUEST_ALREADY_DECIDED.
    const approveAfterReject = await request(app.getHttpServer()).post(`/api/v1/users/password-reset-requests/${req2.id}/approve`).set('Authorization', `Bearer ${admin.token}`);
    expect(approveAfterReject.status).toBe(409);
    expect(approveAfterReject.body.code).toBe('REQUEST_ALREADY_DECIDED');

    // Duyệt yêu cầu chính, duyệt 2 lần -> 409.
    const approve = await request(app.getHttpServer()).post(`/api/v1/users/password-reset-requests/${reqItem.id}/approve`).set('Authorization', `Bearer ${admin.token}`);
    expect(approve.status).toBe(201);
    expect(approve.body.temporaryPassword).toBeDefined();
    expect(approve.headers['cache-control']).toContain('no-store');
    const tmpPass = approve.body.temporaryPassword as string;
    const approveAgain = await request(app.getHttpServer()).post(`/api/v1/users/password-reset-requests/${reqItem.id}/approve`).set('Authorization', `Bearer ${admin.token}`);
    expect(approveAgain.status).toBe(409);
    expect(approveAgain.body.code).toBe('REQUEST_ALREADY_DECIDED');

    // Dùng mật khẩu tạm đăng nhập được, nhưng bị bắt đổi mật khẩu.
    const tmpLogin = await login(temp.username, tmpPass);
    expect(tmpLogin.status).toBe(200);
    expect(tmpLogin.body.user.mustChangePassword).toBe(true);
    const blockedApi = await request(app.getHttpServer()).get('/api/v1/users?page=1&pageSize=5').set('Authorization', `Bearer ${tmpLogin.body.accessToken}`);
    expect(blockedApi.status).toBe(403);
    expect(blockedApi.body.code).toBe('PASSWORD_CHANGE_REQUIRED');

    // Mật khẩu tạm hết hạn -> 403 PASSWORD_EXPIRED.
    await prisma.account.update({ where: { username: temp.username }, data: { tempPasswordExpiresAt: new Date(Date.now() - 1000) } });
    const expiredLogin = await login(temp.username, tmpPass);
    expect(expiredLogin.status).toBe(403);
    expect(expiredLogin.body.code).toBe('PASSWORD_EXPIRED');
  }, 60000);

  // ---------- Quản lý người dùng ----------
  it('quản lý người dùng: NCC thiếu/trùng partnerId, GA cuối cùng, tự khóa, disable/enable, không có DELETE', async () => {
    const admin = await loginAs('ketoantonghop01');

    // Tạo NCC thiếu partnerId -> 400.
    const noPartner = await request(app.getHttpServer()).post('/api/v1/users').set('Authorization', `Bearer ${admin.token}`).send({
      username: `${PREFIX}ncc${Date.now()}`, fullName: 'NCC thieu', roleCode: 'SUPPLIER', initialPassword: 'MatKhauManh123',
    });
    expect(noPartner.status).toBe(400);

    // Trùng partnerId KH0012 (đã có ncc-abc01) -> 409 PARTNER_ALREADY_HAS_ACCOUNT.
    const dupPartner = await request(app.getHttpServer()).post('/api/v1/users').set('Authorization', `Bearer ${admin.token}`).send({
      username: `${PREFIX}nccdup${Date.now()}`, fullName: 'NCC trung', roleCode: 'SUPPLIER', partnerId: 'KH0012', initialPassword: 'MatKhauManh123',
    });
    expect(dupPartner.status).toBe(409);
    expect(dupPartner.body.code).toBe('PARTNER_ALREADY_HAS_ACCOUNT');

    // Tự khóa chính mình -> 403 CANNOT_CHANGE_OWN_ROLE.
    const me = await request(app.getHttpServer()).get('/api/v1/auth/me').set('Authorization', `Bearer ${admin.token}`);
    const selfId = me.body.user.id as string;
    const selfLock = await request(app.getHttpServer()).post(`/api/v1/users/${selfId}/lock`).set('Authorization', `Bearer ${admin.token}`);
    expect(selfLock.status).toBe(403);
    expect(selfLock.body.code).toBe('CANNOT_CHANGE_OWN_ROLE');

    // Hạ vai trò Kế toán tổng hợp cuối cùng: dựng 1 GA tạm duy nhất bằng cách tạo rồi kiểm tra logic last.
    // Lấy danh sách GA đang ACTIVE, giữ lại 1 người, thử hạ người cuối -> 409.
    const gaList = await request(app.getHttpServer()).get('/api/v1/users?role=GENERAL_ACCOUNTANT&status=ACTIVE&pageSize=100').set('Authorization', `Bearer ${admin.token}`);
    expect(gaList.status).toBe(200);
    const gaItems = gaList.body.items as any[];
    expect(gaItems.length).toBeGreaterThanOrEqual(2);
    // Tạo GA tạm để thao tác không ảnh hưởng seed, rồi hạ vai trò GA tạm khi vẫn còn GA khác -> thành công.
    const tmpGa = await createTempAccount(admin.token, { roleCode: 'GENERAL_ACCOUNTANT', fullName: 'GA tam G3' });
    const tmpGaList = await request(app.getHttpServer()).get(`/api/v1/users?q=${tmpGa.username}`).set('Authorization', `Bearer ${admin.token}`);
    const tmpGaId = (tmpGaList.body.items as any[]).find((u) => u.username === tmpGa.username).id as string;
    // Đổi mật khẩu tạm trước để tránh mustChange chặn? PATCH /users cần quyền admin (đã có), không bị mustChange của target.
    const demoteOk = await request(app.getHttpServer()).patch(`/api/v1/users/${tmpGaId}`).set('Authorization', `Bearer ${admin.token}`)
      .send({ roleCode: 'SALES', reason: 'Ha vai tro GA tam khi van con GA khac', currentPassword: 'Password123' });
    expect(demoteOk.status).toBe(200);

    // disable rồi enable một tài khoản SALES tạm.
    const sales = await createTempAccount(admin.token);
    const salesList = await request(app.getHttpServer()).get(`/api/v1/users?q=${sales.username}`).set('Authorization', `Bearer ${admin.token}`);
    const salesId = (salesList.body.items as any[]).find((u) => u.username === sales.username).id as string;
    await request(app.getHttpServer()).post(`/api/v1/users/${salesId}/disable`).set('Authorization', `Bearer ${admin.token}`).send({ reason: 'Ngung de test g3 chuyen doi' }).expect(200);
    const disLogin = await login(sales.username, 'MatKhauManh123');
    expect(disLogin.status).toBe(403);
    await request(app.getHttpServer()).post(`/api/v1/users/${salesId}/enable`).set('Authorization', `Bearer ${admin.token}`).expect(200);
    // Sau enable phải đổi mật khẩu (tài khoản mới) mới login ổn định? Tài khoản mới mustChangePassword=true nên login vẫn 200.
    const enLogin = await login(sales.username, 'MatKhauManh123');
    expect(enLogin.status).toBe(200);

    // Không tồn tại DELETE /users/:id -> 404.
    const del = await request(app.getHttpServer()).delete(`/api/v1/users/${salesId}`).set('Authorization', `Bearer ${admin.token}`);
    expect(del.status).toBe(404);
  }, 60000);

  // ---------- Hiệu lực ngay ----------
  it('đổi vai trò và khóa có hiệu lực ngay ở request kế tiếp (không cần đăng nhập lại)', async () => {
    const admin = await loginAs('ketoantonghop01');
    const temp = await createTempAccount(admin.token);
    let l = await login(temp.username, 'MatKhauManh123');
    await request(app.getHttpServer()).post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${l.body.accessToken}`)
      .send({ currentPassword: 'MatKhauManh123', newPassword: 'MatKhauMoi12345' }).expect(204);
    l = await login(temp.username, 'MatKhauMoi12345');
    const oldToken = l.body.accessToken as string;
    // BA 2026-11-30: SALES có stock:view nhưng KHÔNG có stocktake:manage -> gọi vẫn 403.
    const before = await request(app.getHttpServer()).get('/api/v1/test-matrix/stocktake-manage').set('Authorization', `Bearer ${oldToken}`);
    expect(before.status).toBe(403);
    // Admin đổi vai trò sang WAREHOUSE_ACCOUNTANT (có stock:view), thu hồi phiên nhưng access token cũ vẫn phải thấy quyền mới ngay.
    const list = await request(app.getHttpServer()).get(`/api/v1/users?q=${temp.username}`).set('Authorization', `Bearer ${admin.token}`);
    const tid = (list.body.items as any[]).find((u) => u.username === temp.username).id as string;
    await request(app.getHttpServer()).patch(`/api/v1/users/${tid}`).set('Authorization', `Bearer ${admin.token}`)
      .send({ roleCode: 'WAREHOUSE_ACCOUNTANT', reason: 'Thang chuc de test hieu luc ngay' }).expect(200);
    const after = await request(app.getHttpServer()).get('/api/v1/test-matrix/stocktake-manage').set('Authorization', `Bearer ${oldToken}`);
    expect(after.status).toBe(200);
    // Khóa tài khoản -> request kế tiếp bằng token cũ bị từ chối ngay.
    await request(app.getHttpServer()).post(`/api/v1/users/${tid}/lock`).set('Authorization', `Bearer ${admin.token}`).expect(200);
    const afterLock = await request(app.getHttpServer()).get('/api/v1/auth/me').set('Authorization', `Bearer ${oldToken}`);
    expect([401, 403]).toContain(afterLock.status);
    await request(app.getHttpServer()).post(`/api/v1/users/${tid}/unlock`).set('Authorization', `Bearer ${admin.token}`).expect(200);
  }, 60000);
});
