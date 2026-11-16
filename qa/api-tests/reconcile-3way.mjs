/**
 * Đối chiếu 3 chiều — Giai đoạn 1.
 *
 *   Excel (BẢNG KÊ NHẬP/XUẤT + BÁO CÁO KIỂM KHO)
 *       <-> SQL  (inventory_transactions)
 *       <-> API  (GET /stock-reports, GET /stock-cards/:materialCode)
 *
 * Chỉ đọc, không ghi gì vào database.
 *
 * Mã trong bảng kê / biên bản kiểm kho dùng dạng legacy (N_A35, R_RV908V32_2).
 * Muốn đối chiếu với hệ thống phải ánh xạ về mã danh mục (A35, RV908V32) đúng
 * theo quy tắc resolveMaterial của backend/scripts/data-import/mapping.ts.
 *
 * Cách chạy (PowerShell):
 *   $env:BASE_URL="http://localhost:3000/api/v1"
 *   $env:TT_WH_USER="ketoankho01"; $env:TT_WH_PASS="Password123"
 *   $env:TT_RECON_MAPPING="qa/data/mapping-proposal-test.csv"
 *   node qa/api-tests/reconcile-3way.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const XLSX = require('../../backend/node_modules/xlsx');

const BASE = (process.env.BASE_URL ?? 'http://localhost:3000/api/v1').replace(/\/$/, '');
const OUT_JSON = resolve(process.env.TT_E2E_OUT_JSON ?? 'qa/reports/reconciliation-3way.json');
const DATA_DIR = resolve(process.env.TT_IMPORT_DATA_DIR ?? 'database/import-data/2026-09-24');
const MAPPING_CSV = resolve(process.env.TT_RECON_MAPPING ?? 'qa/data/mapping-proposal-test.csv');
const MIN_SAMPLE = Number(process.env.TT_RECON_MIN ?? 15);
const CUTOFF = process.env.TT_RECON_CUTOFF ?? '2026-09-24';

const LEGACY_PREFIX_PATTERN = /^[NR]_[A-Z0-9]+_\d$/;
const HELD_CODES = new Set(['N_G612C_1']);

const norm = (v) => String(v ?? '').trim();
/** Bo dau de so sanh ten file (tieng Viet). */
const deaccent = (v) => norm(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
const toNum = (v) => {
  if (v === undefined || v === null || norm(v) === '') return null;
  const n = Number(norm(v).replace(/[,\s]/g, ''));
  return Number.isFinite(n) ? n : null;
};

// ---------------------------------------------------------------- danh muc
function readCatalogCodes() {
  const file = fs.readdirSync(DATA_DIR).find((x) => /^DANH MUC/.test(deaccent(x)) && x.endsWith('.xlsx'));
  const wb = XLSX.readFile(path.join(DATA_DIR, file), { dense: true });
  const codes = new Set();
  for (const sn of wb.SheetNames) {
    const m = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: true, blankrows: false });
    let hi = -1;
    for (let r = 0; r < m.length; r += 1) {
      if ((m[r] ?? []).some((c) => norm(c).toLowerCase().includes('mã vật tư'))) { hi = r; break; }
    }
    if (hi < 0) continue;
    const header = (m[hi] ?? []).map((c) => norm(c).toLowerCase());
    const colCode = header.findIndex((h) => h.includes('mã vật tư'));
    for (let r = hi + 1; r < m.length; r += 1) {
      const code = norm((m[r] ?? [])[colCode]).toUpperCase();
      if (code) codes.add(code);
    }
  }
  return codes;
}

// ------------------------------------------------------------ bang anh xa
function readMapping() {
  const text = fs.readFileSync(MAPPING_CSV, 'utf8').replace(/^\uFEFF/, '');
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const split = (line) => {
    const out = []; let cur = ''; let quoted = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        if (quoted && line[i + 1] === '"') { cur += '"'; i += 1; } else quoted = !quoted;
      } else if (ch === ',' && !quoted) { out.push(cur); cur = ''; } else cur += ch;
    }
    out.push(cur);
    return out.map((c) => c.trim());
  };
  const header = split(lines[0]).map((c) => c.toLowerCase());
  const colSource = header.findIndex((h) => h.includes('ledger_code') || h.includes('mã gốc'));
  const colTarget = header.findIndex((h) => h.includes('catalog_code') || h.includes('mã hệ thống'));
  const map = new Map();
  for (const line of lines.slice(1)) {
    const cells = split(line);
    const src = norm(cells[colSource]).toUpperCase();
    const dst = norm(cells[colTarget]).toUpperCase();
    if (src && dst) map.set(src, dst);
  }
  return { map, filled: map.size };
}

// ------------------------------------------------- resolveMaterial (gốc BE)
function resolveMaterial(rawCode, mapping, catalogCodes) {
  const code = norm(rawCode).toUpperCase();
  if (!code) return { code: '', status: 'MISSING_MATERIAL_CODE' };
  if (HELD_CODES.has(code)) return { code: '', status: 'HELD_PENDING_CONFIRMATION' };
  if (catalogCodes.has(code)) return { code, status: 'NORMALIZED' };
  if (mapping.map.has(code)) return { code: mapping.map.get(code), status: 'MAPPED' };
  if (code.includes('/')) return { code: '', status: 'CONTRACT_LIKE_CODE' };
  if (LEGACY_PREFIX_PATTERN.test(code)) {
    const stripped = code.slice(2, -2);
    if (catalogCodes.has(stripped)) return { code: stripped, status: 'LEGACY_PREFIX' };
    if (mapping.map.has(stripped)) return { code: mapping.map.get(stripped), status: 'LEGACY_PREFIX' };
  }
  return { code: '', status: 'UNMATCHED' };
}

// ------------------------------------------------------ doc bang ke nhayp/xuat
/**
 * Gom theo cap (kho, ma vat tu he thong) trong bang ke goc:
 * - so luong nhap / xuat cong don theo tung phieu
 * - doc date va so phieu de dung cho bang ke
 */
function readLedgers(catalogCodes, mapping) {
  const files = fs.readdirSync(DATA_DIR);
  const specs = [
    { dir: 'IN', re: /^BANG KE NHAP/, label: 'NHAP' },
    { dir: 'OUT', re: /^BANG KE XUAT/, label: 'XUAT' },
  ];
  const out = [];
  for (const spec of specs) {
    const file = files.find((x) => spec.re.test(deaccent(x)) && x.endsWith('.xlsx'));
    if (!file) { console.log(`    [WARN] khong tim thay file bang ke ${spec.label}`); continue; }
    const wb = XLSX.readFile(path.join(DATA_DIR, file), { dense: true });
    const m = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, blankrows: false });
    let hi = -1;
    for (let r = 0; r < m.length; r += 1) {
      const cells = (m[r] ?? []).map((c) => norm(c).toLowerCase());
      if (cells.some((c) => c.includes('số lượng'))) { hi = r; break; }
    }
    if (hi < 0) continue;
    const header = (m[hi] ?? []).map((c) => norm(c).toLowerCase());
    const idx = (...needles) => {
      for (const n of needles) {
        const i = header.findIndex((h) => h.includes(n));
        if (i >= 0) return i;
      }
      return -1;
    };
    const colDate = idx('ngày ct');
    const colDoc = idx('số ct');
    const colCode = idx('mã vt');
    const colName = idx('tên vt');
    const colQty = idx('số lượng');
    const colWh = idx('mã kho');
    for (let r = hi + 1; r < m.length; r += 1) {
      const row = m[r] ?? [];
      const code = norm(row[colCode]).toUpperCase();
      const wh = norm(row[colWh]).toUpperCase();
      const qty = toNum(row[colQty]);
      if (!code || !wh || qty === null || qty === 0) continue;
      const resolved = resolveMaterial(code, mapping, catalogCodes);
      out.push({
        direction: spec.dir,
        docDate: norm(row[colDate]),
        docNumber: norm(row[colDoc]),
        excelRow: r + 1,
        ledgerCode: code,
        materialName: norm(row[colName]),
        warehouseCode: wh,
        quantity: qty,
        systemCode: resolved.code,
        resolveStatus: resolved.status,
      });
    }
  }
  return out;
}

// -------------------------------------------------- doc bao cao kiem kho
function readStocktake(catalogCodes, mapping) {
  const file = fs.readdirSync(DATA_DIR).find((x) => /^BAO CAO KIEM KHO/.test(deaccent(x)) && x.endsWith('.xlsx'));
  const wb = XLSX.readFile(path.join(DATA_DIR, file), { dense: true });
  const rows = [];
  for (const sn of wb.SheetNames) {
    const m = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: true, blankrows: false });
    let hi = -1;
    for (let r = 0; r < m.length; r += 1) {
      if ((m[r] ?? []).some((c) => norm(c).toLowerCase().includes('tồn cuối'))) { hi = r; break; }
    }
    if (hi < 0) continue;
    let wh = '';
    for (let r = 0; r < hi; r += 1) {
      for (const cell of m[r] ?? []) {
        const match = /mã kho:\s*\[?([A-Za-z0-9_]+)\]?/i.exec(norm(cell));
        if (match) { wh = match[1].toUpperCase(); break; }
      }
      if (wh) break;
    }
    const header = (m[hi] ?? []).map((c) => norm(c).toLowerCase());
    const idx = (...needles) => {
      for (const n of needles) {
        const i = header.findIndex((h) => h.includes(n));
        if (i >= 0) return i;
      }
      return -1;
    };
    const colCode = idx('mã vt');
    const colName = idx('tên vt');
    const colUnit = idx('đvt');
    const colOpening = idx('tồn đầu');
    const colIn = idx('sl nhập');
    const colOut = idx('sl xuất');
    const colClosing = idx('tồn cuối');
    const colActual = idx('thực kiểm');
    for (let r = hi + 1; r < m.length; r += 1) {
      const row = m[r] ?? [];
      const code = norm(row[colCode]).toUpperCase();
      if (!code || !wh) continue;
      const resolved = resolveMaterial(code, mapping, catalogCodes);
      rows.push({
        sheet: sn, excelRow: r + 1,
        warehouseCode: wh,
        ledgerCode: code,
        systemCode: resolved.code,
        resolveStatus: resolved.status,
        materialName: norm(row[colName]),
        unit: norm(row[colUnit]),
        excelOpening: toNum(row[colOpening]),
        excelInbound: toNum(row[colIn]),
        excelOutbound: toNum(row[colOut]),
        excelClosing: toNum(row[colClosing]),
        excelActual: toNum(row[colActual]),
      });
    }
  }
  return rows;
}

// ------------------------------------------------------------------- SQL
function readSql() {
  const sql = `
    SELECT t.material_code AS code, w.warehouse_code AS wh,
           SUM(CASE WHEN t.transaction_type = 'IN' THEN t.quantity ELSE 0 END)::text AS in_qty,
           SUM(CASE WHEN t.transaction_type = 'OUT' THEN t.quantity ELSE 0 END)::text AS out_qty,
           SUM(CASE WHEN t.transaction_type = 'IN' THEN t.quantity ELSE -t.quantity END)::text AS net_qty,
           COUNT(*)::text AS lines
    FROM inventory_transactions t
    JOIN warehouses w ON w.id = t.warehouse_id
    WHERE t.transaction_date <= ('${CUTOFF}'::date + interval '1 day')
    GROUP BY 1, 2;
  `;
  const out = execFileSync(
    'docker',
    ['exec', '-i', 'toantrung-wms-db-1', 'psql', '-U', 'user', '-d', 'toantrung_wms_e2e_test', '-At', '-F', '|', '-c', sql],
    { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 },
  );
  const map = new Map();
  for (const line of out.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const [code, wh, inQty, outQty, netQty, lines] = line.split('|');
    map.set(`${code}|${wh}`, {
      code, warehouseCode: wh,
      inQty: Number(inQty), outQty: Number(outQty),
      netQty: Number(netQty), lines: Number(lines),
    });
  }
  return map;
}

async function login(user, pass) {
  const res = await fetch(`${BASE}/auth/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: user, password: pass }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.accessToken) throw new Error(`Dang nhap that bai (${res.status}): ${json.message ?? ''}`);
  return json.accessToken;
}

async function getJson(token, p) {
  const res = await fetch(`${BASE}${p}`, { headers: { authorization: `Bearer ${token}` } });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

async function main() {
  console.log(`BASE_URL = ${BASE}`);
  console.log(`DATA_DIR = ${DATA_DIR}`);
  console.log(`MAPPING  = ${MAPPING_CSV}`);
  console.log(`CUTOFF   = ${CUTOFF}\n`);

  const catalogCodes = readCatalogCodes();
  const mapping = readMapping();
  console.log(`[1] Danh muc ${catalogCodes.size} ma | bang anh xa ${mapping.filled} hang da dien.`);

  const ledger = readLedgers(catalogCodes, mapping);
  const ledgerResolved = ledger.filter((l) => l.systemCode);
  console.log(`[2] Bang ke: ${ledger.length} dong doc | ${ledgerResolved.length} dong phan giai duoc ma he thong.`);
  const stCount = new Map();
  for (const l of ledger) stCount.set(l.resolveStatus, (stCount.get(l.resolveStatus) ?? 0) + 1);
  console.log(`    Trang thai: ${[...stCount].map(([s, n]) => `${s}=${n}`).join(', ')}`);

  const stocktake = readStocktake(catalogCodes, mapping);
  console.log(`[3] Bao cao kiem kho: ${stocktake.length} dong doc.`);

  const sqlMap = readSql();
  console.log(`[4] SQL: ${sqlMap.size} cap (kho, vat tu) co phat sinh.`);

  const token = await login(process.env.TT_WH_USER ?? 'ketoankho01', process.env.TT_WH_PASS ?? 'Password123');
  const apiMap = new Map();
  let apiTotal = 0;
  for (let page = 1; page <= 60; page += 1) {
    const r = await getJson(token, `/stock-reports?page=${page}&pageSize=100`);
    if (r.status !== 200) { console.log(`    [API] GET /stock-reports -> ${r.status} ${r.json?.code ?? ''} ${r.json?.message ?? ''}`); break; }
    const items = r.json?.items ?? [];
    apiTotal = r.json?.total ?? apiTotal;
    for (const it of items) {
      apiMap.set(`${it.materialCode}|${it.warehouseCode}`, {
        opening: Number(it.opening ?? 0), inbound: Number(it.inbound ?? 0),
        outbound: Number(it.outbound ?? 0), closing: Number(it.closing ?? 0),
        stockType: it.stockType, unit: it.unit,
      });
    }
    if (items.length === 0 || apiMap.size >= apiTotal) break;
  }
  console.log(`[5] API GET /stock-reports: ${apiMap.size}/${apiTotal} cap.\n`);

  // Gom bang ke theo cap (kho, ma he thong).
  const excelAgg = new Map();
  for (const l of ledgerResolved) {
    const key = `${l.systemCode}|${l.warehouseCode}`;
    const a = excelAgg.get(key) ?? { inQty: 0, outQty: 0, lines: 0, ledgerCodes: new Set() };
    if (l.direction === 'IN') a.inQty += l.quantity; else a.outQty += l.quantity;
    a.lines += 1;
    a.ledgerCodes.add(l.ledgerCode);
    excelAgg.set(key, a);
  }

  // Doi chieu 3 chieu theo cap (kho, ma he thong) co du lieu trong ca 3 nguon.
  const keys = [...new Set([...sqlMap.keys(), ...apiMap.keys()])].filter((k) => excelAgg.has(k));
  console.log(`[6] Cap (kho, ma he thong) co du lieu o ca Excel + SQL + API: ${keys.length}`);
  if (keys.length < MIN_SAMPLE) {
    console.log(`    [CANH BAO] Chi ${keys.length} cap < ${MIN_SAMPLE} mau yeu cau. Ly do: mapping BA con trong.`);
  }
  console.log('');

  console.log(['STT', 'KHO', 'MA_HE_THONG', 'MA_LEDGER', 'EXCEL_NHAP', 'SQL_NHAP', 'EXCEL_XUAT', 'SQL_XUAT', 'SQL_NET', 'API_CLOSING', 'CHENH_LECH', 'KET_LUAN'].join('\t'));

  const rows = [];
  let matched = 0; let mismatched = 0;
  for (const [i, key] of keys.sort().entries()) {
    const [code, wh] = key.split('|');
    const ex = excelAgg.get(key);
    const sql = sqlMap.get(key);
    const api = apiMap.get(key);
    const diffIn = Math.abs(ex.inQty - sql.inQty);
    const diffOut = Math.abs(ex.outQty - sql.outQty);
    const diffNet = Math.abs(api.closing - sql.netQty);
    const ok = diffIn < 0.001 && diffOut < 0.001 && diffNet < 0.001;
    if (ok) matched += 1; else mismatched += 1;
    console.log([
      i + 1, wh, code, [...ex.ledgerCodes].join('/'),
      ex.inQty.toFixed(3), sql.inQty.toFixed(3),
      ex.outQty.toFixed(3), sql.outQty.toFixed(3),
      sql.netQty.toFixed(3), api ? api.closing.toFixed(3) : 'null',
      diffNet.toFixed(3), ok ? 'KHOP' : 'LECH',
    ].join('\t'));
    rows.push({
      stt: i + 1, warehouseCode: wh, systemCode: code,
      ledgerCodes: [...ex.ledgerCodes],
      excelIn: ex.inQty, excelOut: ex.outQty, excelLines: ex.lines,
      sqlIn: sql.inQty, sqlOut: sql.outQty, sqlNet: sql.netQty, sqlLines: sql.lines,
      apiOpening: api?.opening ?? null, apiInbound: api?.inbound ?? null,
      apiOutbound: api?.outbound ?? null, apiClosing: api?.closing ?? null,
      diffIn, diffOut, diffNet, conclusion: ok ? 'KHOP' : 'LECH',
    });
  }

  console.log('');
  console.log('=== KET LUA DOI CHIEU 3 CHIEU (bang ke Excel vs SQL vs API) ===');
  console.log(`  So cap doi chieu : ${rows.length}`);
  console.log(`  Khop ca 3 nguon  : ${matched}`);
  console.log(`  Lech             : ${mismatched}`);
  console.log('');

  // Doi chieu them voi bao cao kiem kho (bien ban thuc te).
  console.log('=== DOI CHIEU VOI BAO CAO KIEM KHO 24.09.2026 ===');
  const stMap = new Map();
  for (const r of stocktake) {
    if (!r.systemCode) continue;
    const key = `${r.systemCode}|${r.warehouseCode}`;
    stMap.set(key, r);
  }
  const stRows = [];
  let stMatch = 0; let stDiff = 0; let stNoSys = 0;
  console.log(['STT', 'KHO', 'MA_LEDGER', 'MA_HE_THONG', 'BB_TON_CUOI', 'HE_THONG_NET', 'LECH', 'KET_LUAN'].join('\t'));
  for (const [i, [key, r]] of [...stMap].sort().entries()) {
    const sql = sqlMap.get(key);
    const api = apiMap.get(key);
    const sysNet = sql ? sql.netQty : null;
    let conclusion; let diff = null;
    if (sysNet === null) { conclusion = 'HE_THONG_KHONG_CO_DU_LIEU'; stNoSys += 1; }
    else {
      diff = Math.abs((r.excelClosing ?? 0) - sysNet);
      if (diff < 0.001) { conclusion = 'KHOP'; stMatch += 1; } else { conclusion = 'LECH'; stDiff += 1; }
    }
    console.log([
      i + 1, r.warehouseCode, r.ledgerCode, r.systemCode,
      (r.excelClosing ?? 0).toFixed(3), sysNet === null ? 'null' : sysNet.toFixed(3),
      diff === null ? 'null' : diff.toFixed(3), conclusion,
    ].join('\t'));
    stRows.push({
      stt: i + 1, sheet: r.sheet, excelRow: r.excelRow,
      warehouseCode: r.warehouseCode, ledgerCode: r.ledgerCode, systemCode: r.systemCode,
      materialName: r.materialName, unit: r.unit,
      excelOpening: r.excelOpening, excelInbound: r.excelInbound, excelOutbound: r.excelOutbound,
      excelClosing: r.excelClosing, excelActual: r.excelActual,
      sqlNet: sysNet, apiClosing: api?.closing ?? null, diff, conclusion,
    });
  }
  console.log(`  Khop: ${stMatch} | Lech: ${stDiff} | He thong chua co du lieu: ${stNoSys}\n`);

  // The kho cho cac mau dau.
  console.log('=== THE KHO (GET /stock-cards/:materialCode) ===');
  const cardChecks = [];
  for (const c of rows.slice(0, 5)) {
    const r = await getJson(token, `/stock-cards/${encodeURIComponent(c.systemCode)}?page=1&pageSize=100`);
    const card = r.json ?? {};
    const cardClosing = card.closing !== undefined ? Number(card.closing) : null;
    const ok = cardClosing !== null && c.apiClosing !== null && Math.abs(cardClosing - c.apiClosing) < 0.001;
    console.log(`  ${c.systemCode} / ${c.warehouseCode}: theKho.closing=${cardClosing ?? 'null'} apiClosing=${c.apiClosing ?? 'null'} -> ${ok ? 'KHOP' : 'LECH'}`);
    cardChecks.push({ materialCode: c.systemCode, warehouseCode: c.warehouseCode, cardClosing, apiClosing: c.apiClosing, ok });
  }

  const summary = {
    baseUrl: BASE, dataDir: DATA_DIR, mappingCsv: MAPPING_CSV, cutoff: CUTOFF,
    generatedAt: new Date().toISOString(),
    counts: {
      catalogCodes: catalogCodes.size, mappingFilled: mapping.filled,
      ledgerRows: ledger.length, ledgerResolved: ledgerResolved.length,
      stocktakeRows: stocktake.length,
      sqlPairs: sqlMap.size, apiPairs: apiMap.size,
      pairsReconciled: rows.length, matched, mismatched,
      stocktakeMatched: stMatch, stocktakeDiff: stDiff, stocktakeNoSystem: stNoSys,
      minSampleRequired: MIN_SAMPLE,
    },
    pairs: rows, stocktakePairs: stRows, cardChecks,
  };
  try {
    mkdirSync(dirname(OUT_JSON), { recursive: true });
    writeFileSync(OUT_JSON, JSON.stringify(summary, null, 2), 'utf8');
    console.log(`\nDa ghi ket qua JSON: ${OUT_JSON}`);
  } catch (e) {
    console.log(`\nKhong ghi duoc JSON (${e?.message ?? e}).`);
  }
}

main().catch((e) => {
  console.error('Loi:', e?.message ?? e);
  console.error(e?.stack ?? '');
  process.exit(1);
});
