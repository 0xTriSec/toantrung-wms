/**
 * Kiem chung ket noi FE <-> BE end-to-end (Giai doan 1).
 *
 * Quy uoc repo: dat trong qa/api-tests, khong commit .env, khong in mat khau.
 * Script CHI DOC va GHI vao database tam (toantrung_wms_e2e_test).
 * Script khong tu viết lai logic he thong de tao PASS gia: moi kiem chung
 * deu goi HTTP that va kiem tra ma HTTP + code loi cua backend.
 *
 * Cach chay (PowerShell, mat khau qua bien moi truong tam):
 *   $env:BASE_URL="http://localhost:3000/api/v1"
 *   $env:TT_WH_USER="ketoankho01";    $env:TT_WH_PASS="Password123"
 *   $env:TT_GA_USER="ketoantonghop01";$env:TT_GA_PASS="Password123"
 *   $env:TT_DIR_USER="giamdoc01";     $env:TT_DIR_PASS="Password123"
 *   $env:TT_SALES_USER="kinhdoanh01"; $env:TT_SALES_PASS="Password123"
 *   $env:TT_SUP_USER="ncc-abc01";     $env:TT_SUP_PASS="Password123"
 *   node qa/api-tests/e2e-connection.mjs
 *
 * Bien moi truong:
 *   BASE_URL         mac dinh http://localhost:3000/api/v1
 *   TT_*_USER/PASS   tai khoan cho tung vai tro (5 vai tro)
 *   TT_E2E_INBOUND_DATE  ngay nghiep vu cua phieu nhap (mac dinh 2026-11-02)
 *   TT_E2E_OUTBOUND_DATE ngay nghiep vu cua phieu xuat (mac dinh 2026-11-02)
 *   TT_E2E_SKIP_WRITE  dat "1" de chi doc (bo qua cac buoc ghi chung tu)
 *   TT_E2E_OUT_JSON    duong dan ghi ket qua JSON (mac dinh qa/reports/e2e-connection.json)
 *
 * Nhom kiem chung:
 *   A. Xac thuc + phan quyen (5 vai tro)
 *   B. Doc endpoint theo bang Giai doan 0 (ghi ma HTTP, kich thuoc, thoi gian)
 *   C. Vong doi phieu nhap: tao -> xac nhan -> ton kho -> the kho -> nhat ky
 *   D. Vong doi phieu xuat: tao -> duyet -> xac nhan -> ton kho giam dung
 *   E. Xuat vuot ton (409 INSUFFICIENT_STOCK) + xac nhan hai lan (khong ghi trung)
 *   F. Kiem ke: tao -> dem -> gui duyet -> duyet (khong doi ton)
 *   G. Tro ly AI: trang thai, hoi dap, bao cao, goi y nhap kho, goi y xuat thu hoi
 *   H. Chuong thong bao (password reset pending)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const BASE = (process.env.BASE_URL ?? 'http://localhost:3000/api/v1').replace(/\/$/, '');
const SKIP_WRITE = process.env.TT_E2E_SKIP_WRITE === '1';
const INBOUND_DATE = process.env.TT_E2E_INBOUND_DATE ?? '2026-11-02';
const OUTBOUND_DATE = process.env.TT_E2E_OUTBOUND_DATE ?? '2026-11-02';
const OUT_JSON = resolve(process.env.TT_E2E_OUT_JSON ?? 'qa/reports/e2e-connection.json');

const ROLES = {
  wh: { user: process.env.TT_WH_USER ?? 'ketoankho01', pass: process.env.TT_WH_PASS ?? '', label: 'Ke toan kho' },
  ga: { user: process.env.TT_GA_USER ?? 'ketoantonghop01', pass: process.env.TT_GA_PASS ?? '', label: 'Ke toan tong hop' },
  dir: { user: process.env.TT_DIR_USER ?? 'giamdoc01', pass: process.env.TT_DIR_PASS ?? '', label: 'Giam doc' },
  sales: { user: process.env.TT_SALES_USER ?? 'kinhdoanh01', pass: process.env.TT_SALES_PASS ?? '', label: 'Kinh doanh' },
  sup: { user: process.env.TT_SUP_USER ?? 'ncc-abc01', pass: process.env.TT_SUP_PASS ?? '', label: 'Nha cung cap' },
};

let pass = 0;
let fail = 0;
const results = [];
const measurements = [];

function record(name, ok, detail = '') {
  if (ok) pass += 1; else fail += 1;
  const line = `${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`;
  results.push(line);
  console.log(line);
}

function measure(name, status, ms, bytes, note = '') {
  measurements.push({ name, status, ms, bytes, note });
  console.log(`  [HTTP] ${name} -> ${status} | ${ms}ms | ${bytes} bytes ${note ? `| ${note}` : ''}`);
}

function getSetCookies(res) {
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
async function bodyText(res) {
  try { return await res.text(); } catch { return ''; }
}

/** Goi HTTP that, ghi ma HTTP + thoi gian + kich thuoc phan hoi. */
async function call(name, path, { method = 'GET', token, body, headers = {}, cookie } = {}) {
  const started = Date.now();
  const h = { ...headers };
  if (body !== undefined) h['content-type'] = 'application/json';
  if (token) h.authorization = `Bearer ${token}`;
  if (cookie) h.cookie = cookie;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: h,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const ms = Date.now() - started;
  const text = await bodyText(res);
  const bytes = Buffer.byteLength(text, 'utf8');
  measure(name, res.status, ms, bytes);
  let json = {};
  try { json = text ? JSON.parse(text) : {}; } catch { /* khong phai JSON */ }
  return { res, status: res.status, json, text, bytes, ms, cookies: getSetCookies(res) };
}

async function login(role) {
  const r = await call(`POST /auth/login [${role.label}]`, '/auth/login', {
    method: 'POST',
    body: { username: role.user, password: role.pass },
  });
  return r;
}

/**
 * BE tra kho/NCC theo UUID cho DTO phieu (warehouseId, supplierId la UUID
 * trong CreateOutboundVoucherDto / duoc resolve theo id HOAC code o BE).
 * Lay UUID that tu DB tam de khong doan.
 */
async function resolveUuids(token) {
  const out = { warehouseId: null, warehouseCode: null, supplierId: null, materialCode: null };
  const { execFileSync } = await import('node:child_process');
  const sql = `SELECT
      (SELECT id FROM warehouses WHERE warehouse_code = 'KCTY' LIMIT 1) AS wh_id,
      (SELECT id FROM suppliers ORDER BY created_at LIMIT 1) AS sup_id,
      (SELECT code FROM materials WHERE is_active = true ORDER BY code LIMIT 1) AS mat_code,
      (SELECT id FROM project_sites WHERE is_active = true AND COALESCE(contract_number,'') <> '' ORDER BY created_at LIMIT 1) AS proj_id;
  `;
  const raw = execFileSync(
    'docker',
    ['exec', '-i', 'toantrung-wms-db-1', 'psql', '-U', 'user', '-d', 'toantrung_wms_e2e_test', '-At', '-F', '|', '-c', sql],
    { encoding: 'utf8' },
  ).trim();
  const [whId, supId, matCode, projId] = raw.split('|');
  out.warehouseId = whId && whId !== '' ? whId : null;
  out.warehouseCode = 'KCTY';
  out.supplierId = supId && supId !== '' ? supId : null;
  out.materialCode = matCode && matCode !== '' ? matCode : null;
  out.projectId = projId && projId !== '' ? projId : null;
  void token;
  return out;
}

/** Dam bao co it nhat 1 NCC de tao phieu nhap (DB tam rong NCC). */
async function ensureSupplier(token) {
  const list = await call('GET /suppliers [WH]', '/suppliers?page=1&pageSize=5', { token });
  const existing = list.json?.items?.[0];
  if (existing) return existing.id;
  const code = `E2E-NCC-${Date.now().toString().slice(-6)}`;
  const created = await call('POST /suppliers [GA]', '/suppliers', {
    method: 'POST', token,
    body: { code, name: 'NCC E2E Phase 1', isActive: true },
  });
  record('B0. tao NCC phu thu cho vong doi phieu nhap', created.status === 201,
    `status=${created.status} code=${created.json?.code ?? ''} ${created.json?.message ?? ''}`);
  return created.json?.id ?? null;
}

function permsOf(loginJson) {
  return loginJson?.user?.permissions ?? [];
}

async function main() {
  console.log(`BASE_URL = ${BASE}`);
  console.log(`SKIP_WRITE = ${SKIP_WRITE ? 'YES' : 'NO'}`);
  console.log(`INBOUND_DATE = ${INBOUND_DATE} | OUTBOUND_DATE = ${OUTBOUND_DATE}`);
  console.log('');

  // ---------------------------------------------------------------------
  // A. XAC THUC + PHAN QUYEN (5 VAI TRO)
  // ---------------------------------------------------------------------
  console.log('=== A. XAC THUC + PHAN QUYEN (5 VAI TRO) ===');
  const tokens = {};
  const loginRaw = {};

  for (const [key, role] of Object.entries(ROLES)) {
    if (!role.pass) {
      record(`A.${key} co mat khau trong bien moi truong`, false, `thieu ${key.toUpperCase()}_PASS`);
      continue;
    }
    const r = await login(role);
    loginRaw[key] = r;
    const ok = r.status === 200 && typeof r.json?.accessToken === 'string' && r.json.accessToken.length > 10;
    record(`A.${key} (${role.label}) dang nhap -> 200 + accessToken`, ok, `status=${r.status} code=${r.json?.code ?? ''}`);
    if (ok) {
      tokens[key] = r.json.accessToken;
      const perms = permsOf(r.json);
      console.log(`       quyen: ${perms.join(', ') || '(khong co)'}`);
      console.log(`       mustChangePassword=${r.json?.user?.mustChangePassword} partnerId=${r.json?.user?.partnerId ?? 'null'}`);
    }
  }

  const missing = Object.keys(ROLES).filter((k) => !tokens[k]);
  if (missing.length) {
    console.log(`\nKhong duoc token cho: ${missing.join(', ')}. Dung phan con lai khong co y nghia.`);
  }

  // ---------------------------------------------------------------------
  // B. DOC ENDPOINT THEO BANG GIAI DOAN 0
  // ---------------------------------------------------------------------
  console.log('\n=== B. DOC ENDPOINT (ghi ma HTTP, kich thuoc, thoi gian) ===');
  const READ_ENDPOINTS = [
    { key: 'wh', path: '/inventory-journals?page=1&pageSize=5', name: 'GET /inventory-journals' },
    { key: 'wh', path: '/stock-reports?page=1&pageSize=5', name: 'GET /stock-reports' },
    { key: 'wh', path: '/stock-cards/N_A35?page=1&pageSize=5', name: 'GET /stock-cards/:materialCode' },
    { key: 'wh', path: '/inbound-vouchers?page=1&pageSize=5', name: 'GET /inbound-vouchers' },
    { key: 'wh', path: '/outbound-vouchers?page=1&pageSize=5', name: 'GET /outbound-vouchers' },
    { key: 'wh', path: '/materials?page=1&pageSize=5', name: 'GET /materials' },
    { key: 'wh', path: '/project-sites?page=1&pageSize=5', name: 'GET /project-sites' },
    { key: 'wh', path: '/suppliers?page=1&pageSize=5', name: 'GET /suppliers' },
    { key: 'wh', path: '/stocktakes?page=1&pageSize=5', name: 'GET /stocktakes' },
    { key: 'wh', path: '/outbound-vouchers/recipients', name: 'GET /outbound-vouchers/recipients' },
    { key: 'ga', path: '/users?page=1&pageSize=5', name: 'GET /users (GA)' },
    { key: 'ga', path: '/users/password-reset-requests?status=PENDING', name: 'GET /users/password-reset-requests' },
    { key: 'ga', path: '/roles', name: 'GET /roles' },
    { key: 'ga', path: '/permissions', name: 'GET /permissions' },
    { key: 'wh', path: '/ai/status', name: 'GET /ai/status' },
  ];

  const readResults = {};
  for (const ep of READ_ENDPOINTS) {
    const token = tokens[ep.key];
    if (!token) { record(`B.${ep.name}`, false, 'khong co token'); continue; }
    const r = await call(ep.name, ep.path, { token });
    readResults[ep.name] = r;
    // 200 hoac 503 (adapter chua cau hinh) deu la "endpoint ton tai va tra hop le".
    // 404 = module chua duoc dang ky -> THAT BAI that su.
    const reachable = r.status === 200 || r.status === 503;
    record(`B.${ep.name} -> 200/503`, reachable, `status=${r.status} code=${r.json?.code ?? ''}`);
    if (r.status === 200 && r.json && Array.isArray(r.json.items)) {
      console.log(`       items=${r.json.items.length} total=${r.json.total} page=${r.json.page} pageSize=${r.json.pageSize}`);
    }
  }

  // Phan quyen: SALES khong duoc xem danh muc; SUPPLIER khong duoc tao phieu.
  console.log('\n--- A2. Phan quyen (ky vong 403) ---');
  {
    const t = tokens.sales;
    if (!t) record('A2. SALES GET /materials -> 403', false, 'khong co token SALES');
    else {
      const r = await call('GET /materials [SALES]', '/materials?page=1&pageSize=5', { token: t });
      record('A2. SALES GET /materials -> 403 FORBIDDEN', r.status === 403 && r.json?.code === 'FORBIDDEN', `status=${r.status} code=${r.json?.code ?? ''}`);
    }
  }
  {
    const t = tokens.sup;
    if (!t) record('A2. SUPPLIER POST /inbound-vouchers -> 403', false, 'khong co token SUPPLIER');
    else {
      const r = await call('POST /inbound-vouchers [SUPPLIER]', '/inbound-vouchers', {
        method: 'POST', token: t,
        body: { warehouseId: 'x', receivedDate: INBOUND_DATE, supplierId: 'y', lines: [{ materialId: 'z', quantity: '1' }] },
      });
      record('A2. SUPPLIER POST /inbound-vouchers -> 403 FORBIDDEN', r.status === 403 && r.json?.code === 'FORBIDDEN', `status=${r.status} code=${r.json?.code ?? ''}`);
    }
  }
  {
    // Khong Bearer -> 401
    const r = await call('GET /auth/me [khong Bearer]', '/auth/me');
    record('A2. GET /auth/me khong Bearer -> 401', r.status === 401, `status=${r.status} code=${r.json?.code ?? ''}`);
  }

  // ---------------------------------------------------------------------
  // C. VONG DOI PHAIEU NHAP: tao -> xac nhan -> ton kho -> the kho -> nhat ky
  // ---------------------------------------------------------------------
  console.log('\n=== C. VONG DOI PHAIEU NHAP ===');
  let inboundVoucherId = null;
  let inboundMaterialCode = null;
  let inboundWarehouseCode = null;

  if (SKIP_WRITE) {
    record('C. vong doi phieu nhap', false, 'bi bo qua vi TT_E2E_SKIP_WRITE=1');
  } else {
    const wh = tokens.wh;
    const ga = tokens.ga;
    if (!wh || !ga) {
      record('C. vong doi phieu nhap', false, 'thieu token WH hoac GA');
    } else {
      // Lay danh muc that tu DB de tao phieu nhap co kho + vat tu + ncc thuoc.
      const mats = await call('GET /materials [WH]', '/materials?page=1&pageSize=5', { token: wh });
      const material = Array.isArray(mats.json?.items) ? mats.json.items[0] : null;
      const supplierId = await ensureSupplier(tokens.ga);
      const uuids = await resolveUuids(wh);

      if (!material || !supplierId || !uuids.warehouseId) {
        record('C1. lay danh muc de tao phieu nhap', false,
          `material=${material ? 'ok' : 'khong co'} supplierId=${supplierId ? 'ok' : 'khong co'} warehouseId=${uuids.warehouseId ? 'ok' : 'khong co'}`);
      } else {
        inboundMaterialCode = material.code;
        inboundWarehouseCode = uuids.warehouseCode;
        console.log(`       vat tu: ${material.code} | ${material.name}`);
        console.log(`       ncc uuid: ${supplierId}`);
        console.log(`       kho uuid: ${uuids.warehouseId} (${uuids.warehouseCode})`);

        const createBody = {
          warehouseId: uuids.warehouseId,
          receivedDate: INBOUND_DATE,
          supplierId,
          note: 'E2E connection check',
          lines: [{ materialId: material.code, quantity: '1.000' }],
        };
        const created = await call('POST /inbound-vouchers [WH]', '/inbound-vouchers', {
          method: 'POST', token: wh, body: createBody,
        });
        record('C1. POST /inbound-vouchers -> 201', created.status === 201, `status=${created.status} code=${created.json?.code ?? ''} ${created.json?.message ?? ''}`);

        if (created.status === 201) {
          inboundVoucherId = created.json.id;
          console.log(`       voucherId=${inboundVoucherId} version=${created.json.version} status=${created.json.status}`);
          console.log(`       receiptNumber=${created.json.receiptNumber ?? '(khong co)'}`);
          console.log(`       supplierId=${created.json.supplierId} warehouseId=${created.json.warehouseId}`);

          // C2. Phai co trong danh sach nhat ky
          const list = await call('GET /inbound-vouchers [WH]', '/inbound-vouchers?page=1&pageSize=100', { token: wh });
          const items = list.json?.items ?? [];
          const found = items.some((v) => v.id === inboundVoucherId);
          record('C2. phieu nhap xuat hien trong GET /inbound-vouchers', found, `items=${items.length} total=${list.json?.total ?? '?'}`);

          // C3. Xac nhan phieu -> ghi so vao ton
          const version = created.json.version;
          const confirmed = await call('POST /inbound-vouchers/:id/confirm [WH]', `/inbound-vouchers/${inboundVoucherId}/confirm`, {
            method: 'POST', token: wh, body: { version },
          });
          record('C3. POST /inbound-vouchers/:id/confirm -> 200 + status=CONFIRMED',
            confirmed.status === 200 && confirmed.json?.status === 'CONFIRMED',
            `status=${confirmed.status} voucherStatus=${confirmed.json?.status ?? ''} code=${confirmed.json?.code ?? ''} ${confirmed.json?.message ?? ''}`);

          // C4. Xac nhan LAN 2 -> phai khong ghi trung ton.
          // BE tra 200 idempotent (inbound-voucher.service.ts: `if (before.status ===
          // 'CONFIRMED') return before;`) — nen kiem tra TON khong tang them.
          const beforeC4 = await call('GET /stock-reports truoc xac nhan lan 2', '/stock-reports?page=1&pageSize=100', { token: wh });
          const rowC4Before = (beforeC4.json?.items ?? []).find((i) => i.materialCode === inboundMaterialCode && i.warehouseCode === inboundWarehouseCode);
          const confirm2 = await call('POST /inbound-vouchers/:id/confirm LAN 2 [WH]', `/inbound-vouchers/${inboundVoucherId}/confirm`, {
            method: 'POST', token: wh, body: { version },
          });
          const afterC4 = await call('GET /stock-reports sau xac nhan lan 2', '/stock-reports?page=1&pageSize=100', { token: wh });
          const rowC4After = (afterC4.json?.items ?? []).find((i) => i.materialCode === inboundMaterialCode && i.warehouseCode === inboundWarehouseCode);
          const closingBefore = Number(rowC4Before?.closing ?? 0);
          const closingAfter = Number(rowC4After?.closing ?? 0);
          record('C4. xac nhan lan 2 KHONG ghi trung ton',
            Math.abs(closingAfter - closingBefore) < 0.0001,
            `status=${confirm2.status} code=${confirm2.json?.code ?? ''} statusVoucher=${confirm2.json?.status ?? ''} | ton truoc=${closingBefore} sau=${closingAfter} (idempotent ${confirm2.status === 200 ? '200' : 'khong phai 200'})`);

          // C5. Ton kho phai tang
          const reportAfter = await call('GET /stock-reports [WH] sau xac nhan nhap', '/stock-reports?page=1&pageSize=50', { token: wh });
          const reportItems = reportAfter.json?.items ?? [];
          const row = reportItems.find((i) => i.materialCode === inboundMaterialCode && (!inboundWarehouseCode || i.warehouseCode === inboundWarehouseCode));
          record('C5. ton kho phai co dong vat tu vua nhap', !!row,
            `material=${inboundMaterialCode} warehouse=${inboundWarehouseCode ?? '*'} row=${row ? `inbound=${row.inbound} closing=${row.closing}` : 'KHONG TIM THAY'}`);

          // C6. Nhat ky phai co dong tuong ung (loc theo ma vat tu de tranh tran trang).
          const journal = await call('GET /inventory-journals [WH] sau xac nhan nhap', `/inventory-journals?page=1&pageSize=100&materialCode=${encodeURIComponent(inboundMaterialCode)}`, { token: wh });
          const jItems = journal.json?.items ?? [];
          const jrow = jItems.find((m) => m.materialCode === inboundMaterialCode);
          record('C6. nhat ky co dong ung vat tu vua nhap', !!jrow,
            `items=${jItems.length} total=${journal.json?.total ?? '?'} ${jrow ? `doc=${jrow.documentNumber} type=${jrow.operationType} dir=${jrow.direction} qty=${jrow.quantity} stockType=${jrow.stockType} status=${jrow.status}` : 'KHONG TIM THAY'}`);
          if (jrow) {
            console.log(`       >>> operationType=${jrow.operationType} (FE mong PURCHASE_RECEIPT/...)`);
            console.log(`       >>> direction=${jrow.direction} stockType=${jrow.stockType} warehouse=${jrow.warehouseCode} status=${jrow.status}`);
          }

          // C7. The kho phai phan anh so lieu
          if (inboundMaterialCode) {
            const card = await call('GET /stock-cards/:materialCode [WH]', `/stock-cards/${encodeURIComponent(inboundMaterialCode)}?page=1&pageSize=100`, { token: wh });
            const cItems = card.json?.items ?? [];
            const crows = cItems.filter((m) => m.materialCode === inboundMaterialCode);
            const inboundSum = crows.filter((m) => m.direction === 'IN').reduce((s, m) => s + Number(m.quantity), 0);
            record('C7. the kho co dong nhap tuong ung', crows.length > 0,
              `rows=${crows.length} tongNhap=${inboundSum} opening=${card.json?.opening ?? '?'} closing=${card.json?.closing ?? '?'}`);
          }
        }
      }
    }
  }

  // ---------------------------------------------------------------------
  // D + E. VONG DOI PHAIEU XUAT
  // ---------------------------------------------------------------------
  console.log('\n=== D. VONG DOI PHAIEU XUAT ===');
  let outboundVoucherId = null;

  if (SKIP_WRITE) {
    record('D. vong doi phieu xuat', false, 'bi bo qua vi TT_E2E_SKIP_WRITE=1');
  } else {
    const wh = tokens.wh;
    const ga = tokens.ga;
    const dir = tokens.dir;
    if (!wh || !ga) {
      record('D. vong doi phieu xuat', false, 'thieu token WH hoac GA');
    } else {
      const stockReports = await call('GET /stock-reports [WH] cho xuat', '/stock-reports?page=1&pageSize=50', { token: wh });
      const items = stockReports.json?.items ?? [];
      // Chon mot dong co ton duong de xuat.
      const candidate = items.find((i) => Number(i.closing) > 0);
      if (!candidate) {
        record('D1. co vat tu duong ton de xuat', false, 'khong co dong nao closing>0');
      } else {
        console.log(`       vat tu xuat: ${candidate.materialCode} kho=${candidate.warehouseCode} ton=${candidate.closing}`);

        // Tao doi tuong nhan (can UUID recipientId cho phieu xuat).
        const recipientCode = `E2E-${Date.now().toString().slice(-8)}`;
        const recip = await call('POST /outbound-vouchers/recipients [GA]', '/outbound-vouchers/recipients', {
          method: 'POST', token: ga, body: { code: recipientCode, name: 'E2E doi tuong nhan' },
        });
        const recipientId = recip.json?.id;
        record('D1. POST /outbound-vouchers/recipients -> 201', recip.status === 201, `status=${recip.status} code=${recip.json?.code ?? ''} recipientId=${recipientId ?? 'khong co'}`);

        if (!recipientId) {
          record('D2. tao phieu xuat', false, 'khong lay duoc recipientId');
        } else {
          // Can UUID kho cho phieu xuat (DTO ValidateUUID4).
          // Lay UUID that tu DB tam theo ma kho.
          const uuids = await resolveUuids(wh);
          const warehouseIdForIssue = uuids.warehouseId;
          record('D1b. lay UUID kho tu DB tam', !!warehouseIdForIssue,
            `warehouseId=${warehouseIdForIssue ?? 'khong co'} (code=${uuids.warehouseCode})`);
          const createBody = {
            recipientId,
            issueDate: OUTBOUND_DATE,
            warehouseId: warehouseIdForIssue,
            // BE yeu cau cong trinh co hop dong de cap nhan duyet (approvalDigest).
            ...(uuids.projectId ? { projectId: uuids.projectId } : {}),
            lines: [{ materialCode: candidate.materialCode, quantity: '1.000' }],
          };
          const created = await call('POST /outbound-vouchers [WH]', '/outbound-vouchers', {
            method: 'POST', token: wh, body: createBody,
          });
          record('D2. POST /outbound-vouchers -> 201', created.status === 201, `status=${created.status} code=${created.json?.code ?? ''} ${created.json?.message ?? ''}`);

          if (created.status === 201) {
            outboundVoucherId = created.json.id;
            console.log(`       voucherId=${outboundVoucherId} status=${created.json.status}`);

            // D3. Xac nhan truoc khi duyet -> phai bi chan
            const earlyConfirm = await call('POST /outbound-vouchers/:id/confirm truoc duyet [WH]', `/outbound-vouchers/${outboundVoucherId}/confirm`, {
              method: 'POST', token: wh,
            });
            record('D3. xac nhan phieu chua duyet -> 409 OUTBOUND_NOT_APPROVED',
              earlyConfirm.status === 409 && earlyConfirm.json?.code === 'OUTBOUND_NOT_APPROVED',
              `status=${earlyConfirm.status} code=${earlyConfirm.json?.code ?? ''}`);

            // D4. Tu duyet (nguoi tao) -> phai bi chan
            const selfApprove = await call('POST /outbound-vouchers/:id/approve tu duyet [WH]', `/outbound-vouchers/${outboundVoucherId}/approve`, {
              method: 'POST', token: wh,
            });
            record('D4. tu duyet phieu -> 403', selfApprove.status === 403, `status=${selfApprove.status} code=${selfApprove.json?.code ?? ''} ${selfApprove.json?.message ?? ''}`);

            // D5. Duyet bang vai trong khac (GA hoac DIRECTOR)
            const approverToken = dir || ga;
            const approverLabel = dir ? 'DIR' : 'GA';
            const approved = await call(`POST /outbound-vouchers/:id/approve [${approverLabel}]`, `/outbound-vouchers/${outboundVoucherId}/approve`, {
              method: 'POST', token: approverToken,
            });
            record('D5. duyet phieu xuat -> 200 + status=APPROVED',
              approved.status === 200 && approved.json?.status === 'APPROVED',
              `status=${approved.status} voucherStatus=${approved.json?.status ?? ''} code=${approved.json?.code ?? ''} ${approved.json?.message ?? ''}`);

            // D6. Ton truoc khi xac nhan
            const before = await call('GET /stock-reports truoc xac nhan xuat', '/stock-reports?page=1&pageSize=50', { token: wh });
            const beforeRow = (before.json?.items ?? []).find((i) => i.materialCode === candidate.materialCode && i.warehouseCode === candidate.warehouseCode);
            console.log(`       ton TRUOC: ${beforeRow ? `closing=${beforeRow.closing} outbound=${beforeRow.outbound}` : 'khong tim thay'}`);

            // D7. Xac nhan -> ghi so xuat
            const confirmed = await call('POST /outbound-vouchers/:id/confirm [WH]', `/outbound-vouchers/${outboundVoucherId}/confirm`, {
              method: 'POST', token: wh,
            });
            record('D7. xac nhan phieu xuat -> 200 + status=CONFIRMED',
              confirmed.status === 200 && confirmed.json?.status === 'CONFIRMED',
              `status=${confirmed.status} voucherStatus=${confirmed.json?.status ?? ''} code=${confirmed.json?.code ?? ''} ${confirmed.json?.message ?? ''}`);

            // D8. Ton phai giam dung 1
            const after = await call('GET /stock-reports sau xac nhan xuat', '/stock-reports?page=1&pageSize=50', { token: wh });
            const afterRow = (after.json?.items ?? []).find((i) => i.materialCode === candidate.materialCode && i.warehouseCode === candidate.warehouseCode);
            const delta = beforeRow && afterRow ? Number(beforeRow.closing) - Number(afterRow.closing) : null;
            record('D8. ton giam dung 1.000 sau khi xuat', delta !== null && Math.abs(delta - 1) < 0.0001,
              `truoc=${beforeRow?.closing ?? '?'} sau=${afterRow?.closing ?? '?'} chenh=${delta ?? '?'}`);

            // D9. Xac nhan lan 2 -> phai khong ghi trung ton (idempotent 200).
            const beforeD9 = await call('GET /stock-reports truoc xac nhan lan 2', '/stock-reports?page=1&pageSize=100', { token: wh });
            const rowD9Before = (beforeD9.json?.items ?? []).find((i) => i.materialCode === candidate.materialCode && i.warehouseCode === candidate.warehouseCode);
            const confirm2 = await call('POST /outbound-vouchers/:id/confirm LAN 2 [WH]', `/outbound-vouchers/${outboundVoucherId}/confirm`, {
              method: 'POST', token: wh,
            });
            const afterD9 = await call('GET /stock-reports sau xac nhan lan 2', '/stock-reports?page=1&pageSize=100', { token: wh });
            const rowD9After = (afterD9.json?.items ?? []).find((i) => i.materialCode === candidate.materialCode && i.warehouseCode === candidate.warehouseCode);
            const d9Before = Number(rowD9Before?.closing ?? 0);
            const d9After = Number(rowD9After?.closing ?? 0);
            record('D9. xac nhan xuat lan 2 KHONG ghi trung ton',
              Math.abs(d9After - d9Before) < 0.0001,
              `status=${confirm2.status} code=${confirm2.json?.code ?? ''} | ton truoc=${d9Before} sau=${d9After} (idempotent ${confirm2.status === 200 ? '200' : 'khong phai 200'})`);

            // D10. Nhat ky phai co dong xuat (loc theo ma vat tu).
            const journal = await call('GET /inventory-journals sau xac nhan xuat', `/inventory-journals?page=1&pageSize=100&materialCode=${encodeURIComponent(candidate.materialCode)}`, { token: wh });
            const jrow = (journal.json?.items ?? []).find((m) => m.materialCode === candidate.materialCode && m.direction === 'OUT');
            record('D10. nhat ky co dong xuat tuong ung', !!jrow,
              jrow ? `doc=${jrow.documentNumber} type=${jrow.operationType} qty=${jrow.quantity}` : 'KHONG TIM THAY dong OUT');
          }
        }
      }
    }
  }

  console.log('\n=== E. XUAT VUOT TON (409 INSUFFICIENT_STOCK) ===');
  if (SKIP_WRITE || !tokens.wh || !tokens.ga) {
    record('E1. xuat vuot ton -> 409 INSUFFICIENT_STOCK', false, 'bo qua (SKIP_WRITE hoac thieu token)');
  } else {
    const stockReports = await call('GET /stock-reports cho vuot ton', '/stock-reports?page=1&pageSize=50', { token: tokens.wh });
    const items = stockReports.json?.items ?? [];
    const candidate = items.find((i) => Number(i.closing) >= 0);
    if (!candidate) {
      record('E1. xuat vuot ton -> 409 INSUFFICIENT_STOCK', false, 'khong co dong ton de thu');
    } else {
      const recipientCode = `E2E-OVER-${Date.now().toString().slice(-8)}`;
      const recip = await call('POST /outbound-vouchers/recipients [GA] cho vuot ton', '/outbound-vouchers/recipients', {
        method: 'POST', token: tokens.ga, body: { code: recipientCode, name: 'E2E vuot ton' },
      });
      const recipientId = recip.json?.id;
      if (!recipientId) {
        record('E1. xuat vuot ton -> 409 INSUFFICIENT_STOCK', false, 'khong tao duoc doi tuong nhan');
      } else {
        const huge = (Number(candidate.closing) + 1000000).toFixed(3);
        const overUuids = await resolveUuids(tokens.wh);
        const created = await call('POST /outbound-vouchers vuot ton [WH]', '/outbound-vouchers', {
          method: 'POST', token: tokens.wh,
          body: {
            recipientId, issueDate: OUTBOUND_DATE, warehouseId: overUuids.warehouseId,
            ...(overUuids.projectId ? { projectId: overUuids.projectId } : {}),
            lines: [{ materialCode: candidate.materialCode, quantity: huge }],
          },
        });
        record('E1a. tao phieu xuat vuot ton -> 201', created.status === 201, `status=${created.status} code=${created.json?.code ?? ''} ${created.json?.message ?? ''}`);

        if (created.status === 201) {
          const approver = tokens.dir || tokens.ga;
          await call('POST /outbound-vouchers/:id/approve vuot ton [GA/DIR]', `/outbound-vouchers/${created.json.id}/approve`, {
            method: 'POST', token: approver,
          });
          const confirmed = await call('POST /outbound-vouchers/:id/confirm vuot ton [WH]', `/outbound-vouchers/${created.json.id}/confirm`, {
            method: 'POST', token: tokens.wh,
          });
          record('E1b. xac nhan xuat vuot ton -> 409 INSUFFICIENT_STOCK',
            confirmed.status === 409 && confirmed.json?.code === 'INSUFFICIENT_STOCK',
            `status=${confirmed.status} code=${confirmed.json?.code ?? ''} ${confirmed.json?.message ?? ''}`);
        }
      }
    }
  }

  // ---------------------------------------------------------------------
  // F. Kiem ke: tao -> dem -> gui duyet -> duyet (khong doi ton)
  // ---------------------------------------------------------------------
  console.log('\n=== F. Kiem ke (khong doi ton) ===');
  if (SKIP_WRITE || !tokens.wh) {
    record('F. vong doi kiem ke', false, 'bo qua (SKIP_WRITE hoac thieu token)');
  } else {
    const wh = tokens.wh;
    const stockReports = await call('GET /stock-reports cho kiem ke', '/stock-reports?page=1&pageSize=5', { token: wh });
    const items = stockReports.json?.items ?? [];
    const candidate = items[0];
    if (!candidate) {
      record('F1. tao dot kiem ke', false, 'khong co vat tu nao de kiem ke');
    } else {
      const number = `E2E-ST-${Date.now().toString().slice(-8)}`;
      const stUuids = await resolveUuids(wh);
      const created = await call('POST /stocktakes [WH]', '/stocktakes', {
        method: 'POST', token: wh,
        body: {
          warehouseId: stUuids.warehouseId,
          stockTakeNumber: number,
          stockTakePeriod: INBOUND_DATE.slice(0, 7),
          stockTakeDate: INBOUND_DATE,
          note: 'E2E kiem ke',
          lines: [{ materialCode: candidate.materialCode }],
        },
      });
      record('F1. POST /stocktakes -> 201', created.status === 201, `status=${created.status} code=${created.json?.code ?? ''} ${created.json?.message ?? ''}`);

      if (created.status === 201) {
        const stocktakeId = created.json.id;
        const lines = created.json.lines ?? [];
        console.log(`       stocktakeId=${stocktakeId} lines=${lines.length} status=${created.json.status}`);

        // Ton truoc
        const before = await call('GET /stock-reports truoc duyet kiem ke', '/stock-reports?page=1&pageSize=50', { token: wh });
        const beforeRow = (before.json?.items ?? []).find((i) => i.materialCode === candidate.materialCode);

        // F2. Dem: ghi so luong thuc te = system (khong chenh lech) cho de submit
        const countLines = lines.map((l) => ({
          detailId: l.id,
          actualQuantity: l.systemQuantity,
        }));
        const counted = await call('PATCH /stocktakes/:id/counts [WH]', `/stocktakes/${stocktakeId}/counts`, {
          method: 'PATCH', token: wh, body: { lines: countLines },
        });
        record('F2. PATCH /stocktakes/:id/counts -> 200', counted.status === 200, `status=${counted.status} code=${counted.json?.code ?? ''} ${counted.json?.message ?? ''}`);

        // F3. Dem lan 2 -> bi chan ALREADY_COUNTED
        const counted2 = await call('PATCH /stocktakes/:id/counts LAN 2 [WH]', `/stocktakes/${stocktakeId}/counts`, {
          method: 'PATCH', token: wh, body: { lines: countLines },
        });
        record('F3. dem lan 2 bi chan', counted2.status >= 400,
          `status=${counted2.status} code=${counted2.json?.code ?? ''} ${counted2.json?.message ?? ''}`);

        // F4. Gui duyet
        const submitted = await call('POST /stocktakes/:id/submit [WH]', `/stocktakes/${stocktakeId}/submit`, {
          method: 'POST', token: wh,
        });
        record('F4. POST /stocktakes/:id/submit -> 200 + status=PENDING_APPROVAL',
          submitted.status === 200 && submitted.json?.status === 'PENDING_APPROVAL',
          `status=${submitted.status} voucherStatus=${submitted.json?.status ?? ''} code=${submitted.json?.code ?? ''} ${submitted.json?.message ?? ''}`);

        // F5. Duyet (can stocktake:approve -> DIRECTOR hoac GENERAL_ACCOUNTANT)
        const approver = tokens.ga || tokens.dir;
        const approved = await call('POST /stocktakes/:id/approve [GA]', `/stocktakes/${stocktakeId}/approve`, {
          method: 'POST', token: approver,
        });
        record('F5. POST /stocktakes/:id/approve -> 200 + status=APPROVED',
          approved.status === 200 && approved.json?.status === 'APPROVED',
          `status=${approved.status} voucherStatus=${approved.json?.status ?? ''} code=${approved.json?.code ?? ''} ${approved.json?.message ?? ''}`);

        // F6. Ton KHONG doi
        const after = await call('GET /stock-reports sau duyet kiem ke', '/stock-reports?page=1&pageSize=50', { token: wh });
        const afterRow = (after.json?.items ?? []).find((i) => i.materialCode === candidate.materialCode);
        const same = beforeRow && afterRow && Number(beforeRow.closing) === Number(afterRow.closing);
        record('F6. duyet kiem ke KHONG lam doi ton', !!same,
          `truoc=${beforeRow?.closing ?? '?'} sau=${afterRow?.closing ?? '?'}`);
      }
    }
  }

  // ---------------------------------------------------------------------
  // G. TRO LY AI
  // ---------------------------------------------------------------------
  console.log('\n=== G. TRO LY AI ===');
  {
    const t = tokens.wh;
    if (!t) record('G. tro ly AI', false, 'thieu token WH');
    else {
      const status = await call('GET /ai/status [WH]', '/ai/status', { token: t });
      record('G1. GET /ai/status -> 200', status.status === 200, `status=${status.status} code=${status.json?.code ?? ''} enabled=${status.json?.enabled ?? '?'} docsOnly=${status.json?.docsOnlyMode ?? '?'}`);

      const chat = await call('POST /ai/chat [WH]', '/ai/chat', {
        method: 'POST', token: t, body: { message: 'Ton kho vat tu N_A35 hien tai la bao nhieu?' },
      });
      const chatOk = chat.status === 200 || chat.status === 403;
      record('G2. POST /ai/chat -> 200 hoac 403 (AI tat)', chatOk,
        `status=${chat.status} code=${chat.json?.code ?? ''} refused=${chat.json?.refused ?? '?'} answerLen=${(chat.json?.answer ?? '').length}`);

      const report = await call('POST /ai/reports [WH]', '/ai/reports', {
        method: 'POST', token: t, body: { type: 'monthly', from: '2026-09-01', to: '2026-09-30' },
      });
      record('G3. POST /ai/reports -> 200 hoac 403', report.status === 200 || report.status === 403,
        `status=${report.status} code=${report.json?.code ?? ''} tables=${report.json?.tables?.length ?? '?'}`);

      const lowStock = await call('POST /ai/reports/low-stock [WH]', '/ai/reports/low-stock', {
        method: 'POST', token: t, body: { warehouseCode: 'KCTY' },
      });
      record('G4. POST /ai/reports/low-stock (goi y nhap kho) -> 200 hoac 403', lowStock.status === 200 || lowStock.status === 403,
        `status=${lowStock.status} code=${lowStock.json?.code ?? ''} tables=${lowStock.json?.tables?.length ?? '?'} monthsObserved=${lowStock.json?.monthsObserved ?? '?'}`);
      if (lowStock.status === 200) {
        console.log(`       >>> goi y nhap kho: ${JSON.stringify(lowStock.json?.tables ?? []).slice(0, 600)}`);
      }

      const reusable = await call('POST /ai/reports/reusable [WH]', '/ai/reports/reusable', {
        method: 'POST', token: t, body: { warehouseCode: 'THUHOI' },
      });
      record('G5. POST /ai/reports/reusable (goi y xuat thu hoi) -> 200 hoac 403', reusable.status === 200 || reusable.status === 403,
        `status=${reusable.status} code=${reusable.json?.code ?? ''} tables=${reusable.json?.tables?.length ?? '?'}`);
      if (reusable.status === 200) {
        console.log(`       >>> goi y xuat thu hoi: ${JSON.stringify(reusable.json?.tables ?? []).slice(0, 600)}`);
      }

      const auditSearch = await call('POST /ai/audit/search [WH]', '/ai/audit/search', {
        method: 'POST', token: t, body: { entity: 'goods_issue_note' },
      });
      record('G6. POST /ai/audit/search -> 200 hoac 403', auditSearch.status === 200 || auditSearch.status === 403,
        `status=${auditSearch.status} code=${auditSearch.json?.code ?? ''} items=${auditSearch.json?.items?.length ?? '?'}`);
    }
  }

  // ---------------------------------------------------------------------
  // H. CHUONG THONG BAO
  // ---------------------------------------------------------------------
  console.log('\n=== H. CHUONG THONG BAO ===');
  {
    const t = tokens.ga;
    if (!t) record('H. chuong thong bao', false, 'thieu token GA');
    else {
      const r = await call('GET /users/password-reset-requests?status=PENDING [GA]', '/users/password-reset-requests?status=PENDING', { token: t });
      const ok = r.status === 200 && Array.isArray(r.json);
      record('H1. GET /users/password-reset-requests -> 200 + array', ok,
        `status=${r.status} count=${Array.isArray(r.json) ? r.json.length : '?'} code=${r.json?.code ?? ''}`);
    }
  }

  // ---------------------------------------------------------------------
  // TONG KET
  // ---------------------------------------------------------------------
  console.log('\n=== TONG KET ===');
  console.log(results.join('\n'));
  console.log(`\nTong: ${pass} PASS, ${fail} FAIL`);
  console.log(`\n--- HTTP measurements (${measurements.length}) ---`);
  for (const m of measurements) {
    console.log(`${m.status}\t${m.ms}ms\t${m.bytes}B\t${m.name}${m.note ? `\t${m.note}` : ''}`);
  }

  const summary = {
    baseUrl: BASE,
    skipWrite: SKIP_WRITE,
    generatedAt: new Date().toISOString(),
    pass,
    fail,
    inboundVoucherId,
    outboundVoucherId,
    measurements,
    results,
  };
  try {
    mkdirSync(dirname(OUT_JSON), { recursive: true });
    writeFileSync(OUT_JSON, JSON.stringify(summary, null, 2), 'utf8');
    console.log(`\nDa ghi ket qua JSON: ${OUT_JSON}`);
  } catch (e) {
    console.log(`\nKhong ghi duoc JSON (${e?.message ?? e}). Van co output o tren man hinh.`);
  }

  process.exit(fail ? 1 : 0);
}

main().catch((e) => {
  console.error('Loi script:', e?.message ?? e);
  console.error(e?.stack ?? '');
  process.exit(1);
});
