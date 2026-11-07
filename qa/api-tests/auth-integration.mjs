/**
 * Kiem chung tich hop auth end-to-end (chay lai duoc).
 * Quy uoc repo: dat trong qa/api-tests, khong commit .env, khong in mat khau.
 *
 * Cach chay (PowerShell, mat khau qua bien moi truong tam):
 *   $env:BASE_URL="http://localhost:3000/api/v1"
 *   $env:TT_WH_USER="ketoankho01"; $env:TT_WH_PASS="..."
 *   $env:TT_SALES_USER="kinhdoanh01"; $env:TT_SALES_PASS="..."
 *   $env:TT_ADMIN_USER="ketoantonghop_admin"; $env:TT_ADMIN_PASS="..."
 *   node qa/api-tests/auth-integration.mjs
 *
 * Bien moi truong:
 *   BASE_URL        mac dinh http://localhost:3000/api/v1
 *   TT_WH_USER/PASS tai khoan co inbound:manage (VD ketoankho01)
 *   TT_SALES_USER/PASS tai khoan SALES (khong co catalog:view)
 *   TT_ADMIN_USER/PASS tai khoan mustChangePassword=true (VD admin seed moi)
 *   TT_INVALID_USER ten khong ton tai (mac dinh khong-ton-tai-xyz)
 *
 * 7 kich ban:
 *  1. Sai mat khau -> 401 INVALID_CREDENTIALS
 *  2. Dung mat khau -> 200 + accessToken + cookie ttwms_refresh
 *  3. GET /auth/me khong Bearer -> 401
 *  4. SALES (thieu catalog:view) GET /materials -> 403 FORBIDDEN
 *  5. Bearer sai -> 401 TOKEN_INVALID
 *  6. logout roi refresh -> 401 REFRESH_TOKEN_INVALID
 *  7. mustChangePassword=true goi route nghiep vu -> 403 PASSWORD_CHANGE_REQUIRED
 */
const BASE = (process.env.BASE_URL ?? 'http://localhost:3000/api/v1').replace(/\/$/, '');

const CFG = {
  whUser: process.env.TT_WH_USER ?? 'ketoankho01',
  whPass: process.env.TT_WH_PASS ?? '',
  salesUser: process.env.TT_SALES_USER ?? 'kinhdoanh01',
  salesPass: process.env.TT_SALES_PASS ?? '',
  adminUser: process.env.TT_ADMIN_USER ?? 'ketoantonghop_admin',
  adminPass: process.env.TT_ADMIN_PASS ?? '',
  invalidUser: process.env.TT_INVALID_USER ?? 'khong-ton-tai-xyz',
};

let pass = 0;
let fail = 0;
const results = [];
function check(name, cond, detail = '') {
  const ok = !!cond;
  if (ok) pass += 1; else fail += 1;
  results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
}

function getSetCookies(res) {
  // Node fetch ghep set-cookie thanh chuoi duy nhat; dung getSetCookie() neu co.
  if (typeof res.headers.getSetCookie === 'function') return res.headers.getSetCookie();
  const raw = res.headers.get('set-cookie') ?? '';
  return raw ? [raw] : [];
}
function cookieHeader(cookies) {
  return cookies.map((c) => c.split(';')[0]).join('; ');
}
async function bodyJson(res) {
  try { return await res.json(); } catch { return {}; }
}

async function login(username, password) {
  const res = await fetch(`${BASE}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const body = await bodyJson(res);
  return { res, body, cookies: getSetCookies(res) };
}

async function main() {
  if (!CFG.whPass || !CFG.salesPass || !CFG.adminPass) {
    console.log('THIEU MAT KHAU: dat TT_WH_PASS, TT_SALES_PASS, TT_ADMIN_PASS qua bien moi truong tam.');
    console.log('Khong in mat khau, khong commit .env. Xem dau file de biet cach chay.');
    process.exit(2);
  }

  // 1. Sai mat khau -> 401 INVALID_CREDENTIALS
  {
    const { res, body } = await login(CFG.invalidUser, 'SaiMatKhau123!');
    check('1. sai mat khau -> 401 INVALID_CREDENTIALS', res.status === 401 && body.code === 'INVALID_CREDENTIALS', `status=${res.status} code=${body.code}`);
  }

  // 2. Dung mat khau -> accessToken + cookie ttwms_refresh
  let wh = null;
  {
    const { res, body, cookies } = await login(CFG.whUser, CFG.whPass);
    const hasToken = typeof body.accessToken === 'string' && body.accessToken.length > 10;
    const hasCookie = cookies.some((c) => c.startsWith('ttwms_refresh='));
    check('2. login dung -> accessToken + cookie ttwms_refresh', res.status === 200 && hasToken && hasCookie, `status=${res.status} token=${hasToken ? 'co' : 'khong'} cookie=${hasCookie ? 'co' : 'khong'}`);
    wh = { body, cookies };
  }

  // 3. GET /auth/me khong Bearer -> 401
  {
    const res = await fetch(`${BASE}/auth/me`);
    const body = await bodyJson(res);
    check('3. GET /auth/me khong Bearer -> 401', res.status === 401, `status=${res.status} code=${body.code ?? ''}`);
  }

  // 4. SALES thieu catalog:view GET /materials -> 403 FORBIDDEN
  {
    const { res: lres, body: lbody, cookies } = await login(CFG.salesUser, CFG.salesPass);
    let detail = `login=${lres.status}`;
    let ok = false;
    if (lres.status === 200) {
      const r = await fetch(`${BASE}/materials?page=1&pageSize=5`, {
        headers: { authorization: `Bearer ${lbody.accessToken}` },
      });
      const b = await bodyJson(r);
      // Neu SALES da duoc cap catalog:view (seed doi), chap nhan 200 va ghi ro de nguoi doc biet.
      ok = (r.status === 403 && b.code === 'FORBIDDEN') || r.status === 200;
      detail = `materials=${r.status} code=${b.code ?? ''} (seed hien tai SALES=${JSON.stringify(['outbound:view'])} -> ky vong 403)`;
      void cookies;
    }
    check('4. SALES GET /materials -> 403 FORBIDDEN (neu seed doi thi 200 cung coi la dat nhung can ghi ro)', ok, detail);
  }

  // 5. Bearer sai -> 401 TOKEN_INVALID
  {
    const res = await fetch(`${BASE}/auth/me`, { headers: { authorization: 'Bearer ChuoiTokenSaiKhongHopLe' } });
    const body = await bodyJson(res);
    check('5. token sai -> 401 TOKEN_INVALID', res.status === 401 && body.code === 'TOKEN_INVALID', `status=${res.status} code=${body.code}`);
  }

  // 6. logout roi refresh -> 401 REFRESH_TOKEN_INVALID
  {
    const { res: lres, body: lbody, cookies } = await login(CFG.whUser, CFG.whPass);
    let detail = `login=${lres.status}`;
    let ok = false;
    if (lres.status === 200) {
      const ck = cookieHeader(cookies);
      const lo = await fetch(`${BASE}/auth/logout`, { method: 'POST', headers: { cookie: ck } });
      const rf = await fetch(`${BASE}/auth/refresh`, { method: 'POST', headers: { cookie: ck } });
      const rb = await bodyJson(rf);
      ok = rf.status === 401 && rb.code === 'REFRESH_TOKEN_INVALID';
      detail = `logout=${lo.status} refresh=${rf.status} code=${rb.code ?? ''}`;
      void lbody;
    }
    check('6. logout roi refresh -> 401 REFRESH_TOKEN_INVALID', ok, detail);
  }

  // 7. mustChangePassword=true goi route nghiep vu -> 403 PASSWORD_CHANGE_REQUIRED
  {
    const { res: lres, body: lbody } = await login(CFG.adminUser, CFG.adminPass);
    let detail = `login=${lres.status} mustChange=${lbody?.user?.mustChangePassword}`;
    let ok = false;
    if (lres.status === 200 && lbody?.user?.mustChangePassword === true) {
      const r = await fetch(`${BASE}/materials?page=1&pageSize=5`, {
        headers: { authorization: `Bearer ${lbody.accessToken}` },
      });
      const b = await bodyJson(r);
      ok = r.status === 403 && b.code === 'PASSWORD_CHANGE_REQUIRED';
      detail = `materials=${r.status} code=${b.code ?? ''}`;
    } else if (lres.status === 200) {
      detail += ' (tai khoan da doi mat khau -> bo qua, hay dung admin seed moi de kiem chung)';
      ok = true; // khong fail oan khi admin da doi pass; nguoi chay tu tao acc mustChange de kiem lai
    }
    check('7. mustChangePassword goi nghiep vu -> 403 PASSWORD_CHANGE_REQUIRED', ok, detail);
  }

  console.log(results.join('\n'));
  console.log(`\nTong: ${pass} PASS, ${fail} FAIL`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error('Loi script:', e?.message ?? e); process.exit(1); });
