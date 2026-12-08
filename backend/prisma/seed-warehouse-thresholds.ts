/**
 * H3 (BA 2026-12-06, câu 40) — NẠP NGƯỠNG CẢNH BÁO THEO KHO.
 *
 * VI SAO LÀ FILE RIÊNG (không nhúng vào migration):
 *   Ngưỡng của BA là DỮ LIỆU, không phải luật điều khiển. Migration chỉ tạo
 *   bảng `warehouse_thresholds`; việc đánh dấu 180 dòng ngưỡng phải là script
 *   seed idempotent để cập nhật được khi BA chốt danh sách.
 *
 * AN TOÀN:
 *   - Mặc định DRY-RUN: chỉ báo cáo, KHÔNG ghi DB. Muốn ghi thật phải truyền
 *     `--apply` (hoặc SEED_WAREHOUSE_THRESHOLDS_APPLY=true).
 *   - Idempotent: dùng `upsert` theo (warehouseId, materialCode) — chạy lại
 *     cho kết quả như nhau, không tạo bản ghi trùng.
 *   - CHI ghi cho mã có THỰC trong `materials` VÀ kho có THỰC trong
 *     `warehouses`. Mã chưa map -> báo ra để BA duyệt, KHÔNG tự tạo vật tư.
 *   - Ngưỡng nhập tay chỉ ghi khi file BA có số ở cột "Ngưỡng nhập tay".
 *
 * NGUỒN:
 *   File BA `Nguong_canh_bao_nhap_kho.xlsx` (sheet "Ngưỡng cảnh báo") — 180 dòng,
 *   cột: B Kho, C Nhóm vật tư, D Mã VT, P Nhóm ngưỡng, Q Tháng dự phòng,
 *   S Ngưỡng nhập tay.
 *   Ánh xạ mã ERP (`N_*`, `R_*`) -> mã danh mục 287 mã bằng quy tắc chuẩn hoá
 *   đã có (`scripts/material-mapping/normalize.ts`).
 *
 * CÁCH CHẠY:
 *   npx tsx prisma/seed-warehouse-thresholds.ts                     # dry-run
 *   npx tsx prisma/seed-warehouse-thresholds.ts --apply             # ghi thật
 *   npx tsx prisma/seed-warehouse-thresholds.ts --data-dir "E:/UTH-2026/HKDN/DSCV"
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as XLSX from 'xlsx';
import { PrismaClient } from '@prisma/client';
import {
  buildCatalog,
  suggestCatalogCode,
  type CatalogEntry,
} from '../scripts/material-mapping/normalize';
import { normalizeGroupCode } from '../src/common/warehouse-threshold';

const prisma = new PrismaClient();

const DEFAULT_DATA_DIR = process.env.BA_DATA_DIR ?? 'E:/UTH-2026/HKDN/DSCV';
const THRESHOLD_FILE = 'Nguong_canh_bao_nhap_kho.xlsx';
const THRESHOLD_SHEET = 'Ngưỡng cảnh báo';

/**
 * Đường dẫn tới `qa/data/catalog-lookup.csv` (đã commit).
 *
 * Script chạy từ `backend/` nên đường dẫn tương đối là `../qa/data/...`.
 * Cho phép ghi đè bằng `CATALOG_LOOKUP_CSV` khi chạy từ thư mục khác.
 */
function resolveCatalogCsv(): string {
  const explicit = process.env.CATALOG_LOOKUP_CSV;
  if (explicit) return explicit;
  const candidates = [
    join('..', 'qa', 'data', 'catalog-lookup.csv'),
    join('qa', 'data', 'catalog-lookup.csv'),
    join(__dirname, '..', '..', 'qa', 'data', 'catalog-lookup.csv'),
  ];
  const found = candidates.find((path) => existsSync(path));
  if (!found) {
    throw new Error(
      `Khong tim thay file danh muc. Da thu: ${candidates.join(', ')}. ` +
        'Dat bien CATALOG_LOOKUP_CSV de chi dinh duong dan.',
    );
  }
  return found;
}

const APPLY =
  process.argv.includes('--apply') ||
  process.env.SEED_WAREHOUSE_THRESHOLDS_APPLY === 'true';

/** Chỉ số cột trong sheet "Ngưỡng cảnh báo" (1-based trong Python -> 0-based ở đây). */
const COL = {
  warehouse: 1, // B — Kho
  materialGroup: 2, // C — Nhóm vật tư
  materialCode: 3, // D — Mã VT
  groupCode: 15, // P — Nhóm ngưỡng
  safetyMonths: 16, // Q — Tháng dự phòng
  manualThreshold: 18, // S — Ngưỡng nhập tay
} as const;

/** Tên kho trong file BA -> mã kho trong hệ thống. */
const WAREHOUSE_BY_BA_NAME: Record<string, string> = {
  'kho cty': 'KCTY',
  'kho thu hồi': 'THUHOI',
  'kho thu hoi': 'THUHOI',
};

interface ThresholdRow {
  excelRow: number;
  baWarehouse: string;
  materialGroup: string;
  ledgerCode: string;
  groupCode: string | null;
  safetyMonths: number | null;
  manualThreshold: number | null;
}

/** Đọc danh mục 287 mã chuẩn từ CSV đã commit. */
function loadCatalog(csvPath: string): CatalogEntry[] {
  if (!existsSync(csvPath)) {
    throw new Error(`Khong tim thay file danh muc ${csvPath}`);
  }
  const lines = readFileSync(csvPath, 'utf8')
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0);
  const rows = lines.slice(1).map((line) => {
    const parts = line.split(',');
    return {
      code: (parts[0] ?? '').trim(),
      name: (parts[1] ?? '').trim(),
      category: (parts[2] ?? '').trim(),
    };
  });
  return buildCatalog(rows);
}

/** Đọc sheet ngưỡng của file BA. */
function readThresholdRows(filePath: string): ThresholdRow[] {
  const workbook = XLSX.readFile(filePath, { cellDates: false, dense: true });
  const sheet = workbook.Sheets[THRESHOLD_SHEET];
  if (!sheet) {
    throw new Error(
      `Khong tim thay sheet "${THRESHOLD_SHEET}" trong ${filePath}. ` +
        `Cac sheet co: ${workbook.SheetNames.join(', ')}`,
    );
  }
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    blankrows: false,
    defval: null,
    raw: true,
  });

  const result: ThresholdRow[] = [];
  for (let i = 3; i < rows.length; i += 1) {
    const row = rows[i] ?? [];
    const ledgerCode = String(row[COL.materialCode] ?? '').trim().toUpperCase();
    if (!ledgerCode) continue;

    const safetyRaw = row[COL.safetyMonths];
    const manualRaw = row[COL.manualThreshold];

    result.push({
      excelRow: i + 1,
      baWarehouse: String(row[COL.warehouse] ?? '').trim(),
      materialGroup: String(row[COL.materialGroup] ?? '').trim(),
      ledgerCode,
      groupCode: normalizeGroupCode(String(row[COL.groupCode] ?? '')),
      safetyMonths:
        safetyRaw === null || safetyRaw === undefined || safetyRaw === ''
          ? null
          : Number(safetyRaw),
      manualThreshold:
        manualRaw === null || manualRaw === undefined || manualRaw === ''
          ? null
          : Number(manualRaw),
    });
  }
  return result;
}

async function main() {
  const dataDir = process.argv.includes('--data-dir')
    ? process.argv[process.argv.indexOf('--data-dir') + 1]
    : DEFAULT_DATA_DIR;
  const thresholdPath = join(dataDir, THRESHOLD_FILE);
  if (!existsSync(thresholdPath)) {
    throw new Error(
      `Khong tim thay file nguon ${thresholdPath}. ` +
        'Chi dinh thu muc du lieu BA bang --data-dir hoac bien BA_DATA_DIR.',
    );
  }

  console.log(
    `H3 — nap nguong canh bao THEO KHO ` +
      `(${APPLY ? 'APPLY (ghi DB)' : 'DRY-RUN (khong ghi)'})`,
  );
  console.log(`Nguon: ${thresholdPath}`);

  const rows = readThresholdRows(thresholdPath);
  console.log(`Doc ${rows.length} dong nguong tu sheet "${THRESHOLD_SHEET}".`);

  const catalog = loadCatalog(resolveCatalogCsv());
  console.log(`Danh muc chuan: ${catalog.length} ma.`);

  // Kho trong DB (theo mã).
  const warehouses = await prisma.warehouse.findMany({
    select: { id: true, warehouseCode: true, warehouseName: true, warehouseType: true },
  });
  const warehouseByCode = new Map(
    warehouses.map((w) => [w.warehouseCode.trim().toUpperCase(), w]),
  );

  // Vật tư trong DB (mã -> có tồn tại không).
  // Mã cần tra là MÃ DANH MỤC sau khi ánh xạ (không phải mã ERP `N_*`).
  const materialCodes = [...new Set(rows.map((r) => r.ledgerCode))];
  const materialExists = new Set<string>();
  {
    const catalogCodes = [
      ...new Set(
        rows
          .map((r) => suggestCatalogCode(r.ledgerCode, catalog).catalogCode)
          .filter((code) => Boolean(code)),
      ),
    ];
    if (catalogCodes.length) {
      const materials = await prisma.material.findMany({
        where: { code: { in: catalogCodes } },
        select: { code: true },
      });
      for (const m of materials) {
        materialExists.add(m.code.trim().toUpperCase());
      }
    }
  }

  interface Resolved {
    row: ThresholdRow;
    warehouseCode: string | null;
    warehouseId: string | null;
    catalogCode: string | null;
    rule: string;
    action: 'nap' | 'bo_qua' | 'can_ba';
    note: string;
  }

  const resolved: Resolved[] = [];
  const unresolved: Resolved[] = [];

  for (const row of rows) {
    const warehouseCode =
      WAREHOUSE_BY_BA_NAME[row.baWarehouse.toLowerCase()] ?? null;
    const warehouse = warehouseCode ? warehouseByCode.get(warehouseCode) : undefined;

    // Mã ERP -> mã danh mục (quy tắc chuẩn hoá đã có).
    const suggestion = suggestCatalogCode(row.ledgerCode, catalog);
    const catalogCode = suggestion.catalogCode || null;

    const materialExists2 =
      catalogCode !== null && materialExists.has(catalogCode.toUpperCase());

    if (!warehouse) {
      unresolved.push({
        row,
        warehouseCode,
        warehouseId: null,
        catalogCode,
        rule: suggestion.rule,
        action: 'can_ba',
        note: `Khong tim thay kho "${row.baWarehouse}" trong DB`,
      });
      continue;
    }
    if (!catalogCode) {
      unresolved.push({
        row,
        warehouseCode,
        warehouseId: warehouse.id,
        catalogCode: null,
        rule: suggestion.rule,
        action: 'can_ba',
        note: `Ma ERP "${row.ledgerCode}" chua map duoc ve ma danh muc`,
      });
      continue;
    }
    if (!materialExists2) {
      unresolved.push({
        row,
        warehouseCode,
        warehouseId: warehouse.id,
        catalogCode,
        rule: suggestion.rule,
        action: 'can_ba',
        note: `Ma "${catalogCode}" chua co trong danh muc vat tu`,
      });
      continue;
    }

    resolved.push({
      row,
      warehouseCode,
      warehouseId: warehouse.id,
      catalogCode,
      rule: suggestion.rule,
      action: 'nap',
      note: '',
    });
  }

  console.log(`\n--- SAP NAP (${resolved.length}) ---`);
  for (const item of resolved) {
    const r = item.row;
    console.log(
      `  ${item.warehouseCode!.padEnd(8)} ${item.catalogCode!.padEnd(14)} ` +
        `nhom=${(r.groupCode ?? '-').padEnd(2)} ` +
        `thangDP=${(r.safetyMonths ?? '-').toString().padEnd(4)} ` +
        `nguongTay=${(r.manualThreshold ?? '-').toString().padEnd(6)} ` +
        `(${item.rule})`,
    );
  }

  console.log(`\n--- CHO BA XAC NHAN (${unresolved.length}) ---`);
  for (const item of unresolved) {
    console.log(
      `  ${item.row.ledgerCode.padEnd(18)} ${item.row.baWarehouse.padEnd(14)} ${item.note}`,
    );
  }

  if (!APPLY) {
    console.log('\nDRY-RUN: khong ghi DB. Chay lai voi --apply de ghi that.');
    return;
  }

  let changed = 0;
  for (const item of resolved) {
    const r = item.row;
    await prisma.warehouseThreshold.upsert({
      where: {
        warehouseId_materialCode: {
          warehouseId: item.warehouseId!,
          materialCode: item.catalogCode!,
        },
      },
      create: {
        warehouseId: item.warehouseId!,
        materialCode: item.catalogCode!,
        groupCode: r.groupCode,
        safetyMonths: r.safetyMonths,
        manualThreshold: r.manualThreshold,
      },
      update: {
        groupCode: r.groupCode,
        safetyMonths: r.safetyMonths,
        manualThreshold: r.manualThreshold,
      },
    });
    changed += 1;
  }
  console.log(`\nAPPLY: da nap ${changed} dong nguong theo kho.`);

  const verify = await prisma.warehouseThreshold.count();
  console.log(`APPLY: tong so dong nguong theo kho trong DB = ${verify}.`);
}

main()
  .catch((error) => {
    console.error('Seed nguong theo kho that bai:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
