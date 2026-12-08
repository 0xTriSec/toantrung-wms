/**
 * Cong cu nhap du lieu that — CLI.
 *
 * Che do mac dinh la KHO (dry-run): chi doc, khong ghi gi vao database.
 * Chi khi co --apply moi ghi so, va chi khi database dich duoc chi dinh ro
 * + co xac nhan bang tham so --confirm.
 *
 * Vi du:
 *   npm run import:real -- --data-dir database/import-data/2026-09-24
 *   npm run import:real -- --data-dir ... --apply --database toantrung_wms_import_test --confirm IMPORT
 *
 * Hoan tac (theo thiet ke muc 10.3):
 *   npm run import:real -- --rollback all --database toantrung_wms_import_test --confirm ROLLBACK
 *   npm run import:real -- --rollback voucher --source-id OUT:2026-01-05:PXK2601001:KHAC ...
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import {
  assertSourceFilesPresent,
  readCatalog,
  readLedger,
  readStocktake,
  resolveSourceFiles,
  verifyChecksums,
} from './excel-reader';
import { readMappingTable } from './mapping';
import { readCcdc, summarizeCcdc } from './ccdc';
import { DEFAULT_CUTOFF, ImportPlan, buildImportPlan, resolveWarehouseType, summarizePlan } from './plan-builder';
import { PartnersProjectsPlan, planPartnersProjects, seedPartnersProjects } from './partners-projects';
import { ApplyResult, applyImportPlan } from './apply-plan';
import { buildReconciliationReport } from './reconciliation';
import { writeImportReport } from './report-writer';
import { ImportRunAudit, summarizeErrorCodes, writeImportAudit } from './audit-log';
import { RollbackScope, rollbackImport } from './rollback';

interface CliOptions {
  dataDir: string;
  mappingPath: string;
  cutoff: string;
  openingWarehouse: string;
  apply: boolean;
  database: string;
  confirm: string;
  actor: string;
  reportDir: string;
  skipOpeningBalance: boolean;
  verify: boolean;
  /** Pham vi hoan tac: 'all' | 'voucher' | rong (khong hoan tac). */
  rollback: string;
  /** sourceId cu the khi hoan tac mot phieu. */
  sourceId: string;
}

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    dataDir: process.env.BA_IMPORT_DATA_DIR ?? '',
    mappingPath: '',
    cutoff: DEFAULT_CUTOFF,
    openingWarehouse: 'KCTY',
    apply: false,
    database: '',
    confirm: '',
    actor: process.env.BA_IMPORT_ACTOR ?? '',
    reportDir: 'qa/reports/import',
    skipOpeningBalance: false,
    verify: false,
    rollback: '',
    sourceId: '',
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = (): string => {
      const value = argv[i + 1];
      if (value === undefined) throw new Error(`Thieu gia tri cho tham so ${arg}`);
      i += 1;
      return value;
    };
    switch (arg) {
      case '--data-dir': options.dataDir = next(); break;
      case '--mapping': options.mappingPath = next(); break;
      case '--cutoff': options.cutoff = next(); break;
      case '--opening-warehouse': options.openingWarehouse = next().toUpperCase(); break;
      case '--apply': options.apply = true; break;
      case '--database': options.database = next(); break;
      case '--confirm': options.confirm = next(); break;
      case '--actor': options.actor = next(); break;
      case '--report-dir': options.reportDir = next(); break;
      case '--skip-opening-balance': options.skipOpeningBalance = true; break;
      case '--verify': options.verify = true; break;
      case '--rollback': options.rollback = next(); break;
      case '--source-id': options.sourceId = next(); break;
      case '--help':
      case '-h':
        printHelp();
        process.exit(0);
        break;
      default:
        throw new Error(`Tham so khong ho tro: ${arg}`);
    }
  }

  return options;
}

/**
 * Xac dinh pham vi hoan tac tu tham so CLI.
 *
 * - `all`    : xoa moi movement cua cong cu nha.
 * - `voucher`: xoa movement cua mot `sourceId` (can `--source-id`).
 */
function parseRollbackScope(options: CliOptions): RollbackScope | null {
  if (!options.rollback) return null;
  if (options.rollback === 'all') return { kind: 'all' };
  if (options.rollback === 'voucher') {
    if (!options.sourceId) {
      throw new Error('Che do --rollback voucher yeu cau them --source-id <source-id>.');
    }
    return { kind: 'voucher', sourceId: options.sourceId };
  }
  throw new Error(`Pham vi hoan tac khong hop le: "${options.rollback}". Chi ho tro "all" hoac "voucher".`);
}

function printHelp(): void {
  console.log(`
Cong cu nhap du lieu that (import:real)

  Che do mac dinh: KHO (dry-run) — chi doc, khong ghi gi.

  Tham so:
    --data-dir <duong-dan>       Thu muc chua 5 file Excel + CHECKSUMS.txt
    --mapping <duong-dan>       File CSV bang anh xa ma do BA dien
    --cutoff <YYYY-MM-DD>       Ngay chot (mac dinh ${DEFAULT_CUTOFF})
    --opening-warehouse <ma>    Kho ghi ton dau (mac dinh KCTY)
    --skip-opening-balance      Khong ghi movement OPENING_BALANCE
    --report-dir <duong-dan>    Thu muc ghi bao cao tong hop
    --apply                     Ghi so that (can them database + confirm)
    --database <ten-db>         Ten database dich (bat buoc khi --apply)
    --confirm <chuoi>           Xac nhan, phai la "IMPORT"
    --actor <username>          Tai khoan ghi nhat ky
    --verify                    Bao cao doi chieu voi bao cao kiem kho

  Hoan tac (chi khi --rollback, xem thiet ke muc 10.3):
    --rollback all              Xoa moi movement cua cong cu nha
    --rollback voucher          Xoa movement cua mot phieu
    --source-id <source-id>     SourceId cu the (dung voi --rollback voucher)
    --confirm ROLLBACK          Xac nhan cho che do hoan tac

  Bien moi truong:
    BA_IMPORT_DATA_DIR          Thay the --data-dir
    BA_IMPORT_ACTOR             Thay the --actor
`);
}

/** Kiem tra database dich co an toan khong. */
function assertSafeDatabase(database: string): void {
  if (!database) {
    throw new Error(
      'Che do --apply yeu cau --database. Phai chi dinh ro database dich, '
      + 'vi du --database toantrung_wms_import_test.',
    );
  }
  if (database === 'toantrung_wms') {
    throw new Error(
      'Tu choi ghi vao database dev "toantrung_wms". '
      + 'Moi truong thu nghiem phai dung database rieng ket thuc bang "_test".',
    );
  }
  if (!database.endsWith('_test')) {
    throw new Error(
      `Tu choi ghi vao "${database}". Database thu nghiem phai ket thuc bang "_test".`,
    );
  }
}

function buildDatabaseUrl(database: string): string {
  const base = process.env.DATABASE_URL ?? '';
  if (!base) {
    throw new Error('Thieu DATABASE_URL trong moi truong');
  }
  const url = new URL(base);
  url.pathname = `/${database}`;
  return url.toString();
}

/**
 * H1 (BA 2026-12-07): doc `quantity_type` cua danh muc vat tu de loai DONG co
 * so luong thap phan o vat tu `INTEGER`.
 *
 * Vì sao doc tu DB (khong hardcode): cot `materials.quantity_type` la noi
 * su that duy nhat — cung bo voi muc tieu ghi so (inventory-core) va API.
 *
 * Neu khong doc duoc (DB khong truy cap / cot chua co) -> tra map rong -> MOI
 * duong co phan le deu duoc xem la hop le (khong loai gi) -> an toan cho
 * lich su cua du lieu, va muc do chet theo co `ENFORCE_QUANTITY_TYPE` se lo
 * dong do o tang ghi so.
 */
async function loadQuantityTypes(
  database: string,
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  // Che do kho thuong khong chi dinh --database -> bo qua (khong loai dong nao).
  if (!database) return map;
  let prisma: PrismaClient;
  try {
    prisma = new PrismaClient({
      datasources: { db: { url: buildDatabaseUrl(database) } },
    });
  } catch {
    return map;
  }
  try {
    const rows = await prisma.material.findMany({
      select: { code: true, quantityType: true },
    });
    for (const row of rows) map.set(row.code, row.quantityType);
  } catch {
    // Khong doc duoc -> bo qua (khong loai dong nao).
    return new Map<string, string>();
  } finally {
    await prisma.$disconnect();
  }
  return map;
}

/**
 * Ghi nhat ky cho che do kho (dry-run) ra file JSON.
 *
 * Che do kho khong ket noi database nen nhat ky duoc ghi ra file trong thu
 * muc bao cao. Cac lan chay khi do van co the doi chieu lai nhau.
 */
function writeDryRunAudit(
  options: CliOptions,
  plan: ImportPlan,
  checksumFilesVerified: number,
  partnersProjects?: PartnersProjectsPlan,
  ccdc?: { totalRows: number; distinctCodes: number; groups: number; inCatalog: number; inStocktake: number; inLedger: number },
): void {
  const reportDir = resolve(options.reportDir);
  const timestamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  const auditPath = join(reportDir, `import-audit-${timestamp}.json`);

  const byStatus: Record<string, number> = {};
  for (const line of [...plan.rejected, ...plan.openingRejected]) {
    byStatus[line.status] = (byStatus[line.status] ?? 0) + 1;
  }

  const record = {
    timestamp: new Date().toISOString(),
    mode: 'dry-run',
    actorName: options.actor || '(khong chi dinh)',
    database: options.database || '(khong chi dinh)',
    dataDir: resolve(options.dataDir),
    cutoff: options.cutoff,
    mappingPath: options.mappingPath || null,
    checksumFilesVerified,
    openingWarehouse: options.openingWarehouse,
    includeOpeningBalance: !options.skipOpeningBalance,
    readLines: plan.stats.readLines,
    plannedLines: plan.stats.plannedLines,
    rejectedLines: plan.stats.rejectedLines,
    openingRejectedLines: plan.openingRejected.length,
    plannedVouchers: plan.stats.plannedVouchers,
    skippedVouchers: plan.skippedVouchers,
    afterCutoffLines: plan.afterCutoffLines,
    lowConfidenceLines: plan.lowConfidenceLines,
    rejectedByStatus: byStatus,
    supplierCodes: partnersProjects?.stats.supplierCodes ?? 0,
    projectSiteCodes: partnersProjects?.stats.projectSiteCodes ?? 0,
    vouchersWithPartner: partnersProjects?.stats.vouchersWithPartner ?? 0,
    vouchersWithProject: partnersProjects?.stats.vouchersWithProject ?? 0,
    ccdcTotalRows: ccdc?.totalRows ?? 0,
    ccdcDistinctCodes: ccdc?.distinctCodes ?? 0,
    ccdcGroups: ccdc?.groups ?? 0,
    ccdcInCatalog: ccdc?.inCatalog ?? 0,
    ccdcInStocktake: ccdc?.inStocktake ?? 0,
    ccdcInLedger: ccdc?.inLedger ?? 0,
  };

  try {
    mkdirSync(reportDir, { recursive: true });
    writeFileSync(auditPath, `${JSON.stringify(record, null, 2)}\n`, 'utf8');
    console.log(`  Nhat ky kiem toan: ${auditPath}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`  CANH BAO: khong ghi duoc nhat ky kiem toan: ${message}`);
  }
}

/**
 * Chay che do hoan tac.
 *
 * An toan theo thiet ke muc 10.3:
 * - Chi chay tren database thu nghiem (ten ket thuc bang `_test`).
 * - Can xac nhan `--confirm ROLLBACK`.
 * - Moi lan chay ghi nhat ky kiem toan.
 * - Chay trong MOT transaction: fail thi khong xoa gi.
 */
async function runRollback(options: CliOptions, scope: RollbackScope): Promise<void> {
  console.log(`  Che do          : HOAN TAC (${scope.kind})`);
  console.log('');

  assertSafeDatabase(options.database);
  if (options.confirm !== 'ROLLBACK') {
    throw new Error(
      'Thieu xac nhan. Them --confirm ROLLBACK de chay che do hoan tac.',
    );
  }
  if (!options.actor) {
    throw new Error('Thieu --actor (tai khoan ghi nhat ky) cho che do hoan tac.');
  }

  const databaseUrl = buildDatabaseUrl(options.database);
  console.log(`  Database dich  : ${options.database}`);
  console.log(`  Tai khoan ghi  : ${options.actor}`);
  if (scope.kind === 'voucher') {
    console.log(`  Phieu          : ${scope.sourceId}`);
  } else {
    console.log('  Pham vi        : tat ca movement cua cong cu nha');
  }
  console.log('');

  const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  const started = Date.now();
  try {
    const actor = await prisma.account.findFirst({
      where: { username: options.actor, status: 'ACTIVE' },
      select: { id: true, username: true },
    });
    if (!actor) {
      throw new Error(
        `Khong tim thay tai khoan ACTIVE "${options.actor}" trong database dich`,
      );
    }

    const result = await rollbackImport({ prisma, scope });

    console.log('');
    console.log('  KET QUA HOAN TAC');
    console.log('  ' + '-'.repeat(50));
    console.log(`  Movement xoa   : ${result.deletedTransactions}`);
    console.log(`  Ton kho tinh lai: ${result.recalculatedBalances}`);
    console.log(`  Thoi gian      : ${(result.durationMs / 1000).toFixed(2)}s`);
    if (result.affectedSourceIds.length) {
      const preview = result.affectedSourceIds.slice(0, 5).join(', ');
      const extra = result.affectedSourceIds.length > 5
        ? ` (+${result.affectedSourceIds.length - 5} nua)`
        : '';
      console.log(`  SourceId xoa   : ${preview}${extra}`);
    }
    console.log('');

    const audit: ImportRunAudit = {
      actorId: actor.id,
      actorName: actor.username,
      mode: 'rollback',
      database: options.database,
      dataDir: '',
      cutoff: options.cutoff,
      mappingPath: options.mappingPath || null,
      checksumFilesVerified: 0,
      openingWarehouse: options.openingWarehouse,
      includeOpeningBalance: !options.skipOpeningBalance,
      readLines: 0,
      postedLines: 0,
      rejectedLines: 0,
      postedVouchers: 0,
      replayedVouchers: 0,
      failedVouchers: 0,
      durationMs: Date.now() - started,
      errorCodes: [],
      deletedTransactions: result.deletedTransactions,
      recalculatedBalances: result.recalculatedBalances,
    };
    await writeImportAudit(prisma, audit);
  } finally {
    await prisma.$disconnect();
  }
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const rollbackScope = parseRollbackScope(options);

  console.log('='.repeat(72));
  console.log('CONG CU NHAP DU LIEU THAT');
  console.log('='.repeat(72));

  // Che do hoan tac: khong can file Excel nguon, chi can database.
  if (rollbackScope) {
    await runRollback(options, rollbackScope);
    return;
  }

  if (!options.dataDir) {
    throw new Error('Thieu --data-dir (hoac bien moi truong BA_IMPORT_DATA_DIR)');
  }
  const dataDir = resolve(options.dataDir);
  if (!existsSync(dataDir)) {
    throw new Error(`Thu muc du lieu khong ton tai: ${dataDir}`);
  }

  console.log(`  Thu muc du lieu : ${dataDir}`);
  console.log(`  Che do          : ${options.apply ? 'GHI SO (apply)' : 'KHO (dry-run)'}`);
  console.log(`  Ngay chot      : ${options.cutoff}`);
  console.log('');

  // 1. Kiem tra CHECKSUMS truoc khi doc.
  console.log('[1/6] Kiem tra CHECKSUMS ...');
  const checksums = await verifyChecksums(dataDir);
  if (!checksums.ok) {
    console.error('  HASH KHOP KHONG — dung lai.');
    if (checksums.missing.length) {
      console.error(`  File thieu: ${checksums.missing.join(', ')}`);
    }
    for (const mismatch of checksums.mismatched) {
      console.error(`  File lech hash: ${mismatch.name}`);
      console.error(`    expected ${mismatch.expected}`);
      console.error(`    actual   ${mismatch.actual}`);
    }
    process.exit(1);
  }
  console.log(`  OK — ${checksums.checked} file khop hash.`);
  assertSourceFilesPresent(dataDir);

  // 2. Doc Excel.
  console.log('[2/6] Doc file Excel ...');
  const sourceFiles = resolveSourceFiles(dataDir);
  for (const [key, name] of Object.entries(sourceFiles)) {
    console.log(`  ${key.padEnd(10)} : ${name}`);
  }
  const inboundResult = readLedger(join(dataDir, sourceFiles.inbound), 'IN');
  const outboundResult = readLedger(join(dataDir, sourceFiles.outbound), 'OUT');
  const catalog = readCatalog(join(dataDir, sourceFiles.catalog));
  const stocktake = readStocktake(join(dataDir, sourceFiles.stocktake));
  console.log(`  Bang ke nhap   : ${inboundResult.vouchers.length} phieu`);
  console.log(`  Bang ke xuat   : ${outboundResult.vouchers.length} phieu`);
  console.log(`  Danh muc       : ${catalog.size} ma`);
  console.log(`  Bao cao kiem kho: ${stocktake.length} dong`);

  // Baseline dot 2 (Q5): doi soat 49 ma CCDC voi danh muc + kiem kho + bang ke.
  // File CCDC ton tai theo SOURCE_FILES.ccdc; doc loi thi canh bao, khong chan dry-run.
  let ccdcSummary: { totalRows: number; distinctCodes: number; groups: number; inCatalog: number; inStocktake: number; inLedger: number } | undefined;
  try {
    const ccdcRows = readCcdc(join(dataDir, sourceFiles.ccdc));
    const ledgerCodes = new Set<string>();
    for (const voucher of [...inboundResult.vouchers, ...outboundResult.vouchers]) {
      for (const line of voucher.lines) ledgerCodes.add(line.materialCode);
    }
    ccdcSummary = summarizeCcdc(
      ccdcRows,
      new Set(catalog.keys()),
      new Set(stocktake.map((row) => row.materialCode)),
      ledgerCodes,
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`  CANH BAO: khong doc duoc file CCDC: ${message}`);
  }
  if (ccdcSummary) {
    console.log('  CCDC (Q5 — ton dau = 0, cho kiem ke rieng)');
    console.log('  ' + '-'.repeat(50));
    console.log(`  Tong dong       : ${ccdcSummary.totalRows}`);
    console.log(`  Ma distinct     : ${ccdcSummary.distinctCodes}`);
    console.log(`  Nhom phan loai  : ${ccdcSummary.groups}`);
    console.log(`  Trong danh muc  : ${ccdcSummary.inCatalog}`);
    console.log(`  Trong kiem kho  : ${ccdcSummary.inStocktake}`);
    console.log(`  Co trong bang ke: ${ccdcSummary.inLedger}`);
    console.log('');
  }

  // 3. Doc bang anh xa.
  console.log('[3/6] Doc bang anh xa ...');
  const mappingPath = options.mappingPath
    ? resolve(options.mappingPath)
    : join(process.cwd(), 'qa/data/mapping-priority-stocktake.csv');
  if (!existsSync(mappingPath)) {
    throw new Error(`Khong tim thay file bang anh xa: ${mappingPath}`);
  }
  const mapping = readMappingTable(mappingPath);
  console.log(`  File           : ${mappingPath}`);
  console.log(`  Hang da dien   : ${mapping.filled}`);
  console.log(`  Hang con trong : ${mapping.empty}`);
  if (mapping.empty > 0) {
    console.log(
      `  CANH BAO: ${mapping.empty} ma chua duoc BA anh xa se bi loai khi import.`,
    );
  }

  // 4. Lap ke hoach.
  console.log('[4/6] Lap ke hoach import ...');
  // H1 (BA 2026-12-07): doc `quantity_type` de loai DONG co so luong thap phan
  // o vat tu INTEGER (khong lam hong ca file). Khong doc duoc -> bo qua.
  const quantityTypeByCode = await loadQuantityTypes(options.database);
  console.log(`  Loai SL da doc: ${quantityTypeByCode.size} ma vat tu`);
  const plan: ImportPlan = buildImportPlan({
    inbound: inboundResult.vouchers,
    outbound: outboundResult.vouchers,
    stocktake,
    mapping,
    catalogCodes: new Set(catalog.keys()),
    quantityTypeByCode,
    cutoff: options.cutoff,
    openingWarehouseCode: options.openingWarehouse,
    includeOpeningBalance: !options.skipOpeningBalance,
  });

  console.log('');
  console.log('  TONG HOP KE HOACH');
  console.log('  ' + '-'.repeat(50));
  console.log(`  Dong doc       : ${plan.stats.readLines}`);
  console.log(`  Dong se ghi    : ${plan.stats.plannedLines}`);
  console.log(`  Phieu se ghi   : ${plan.stats.plannedVouchers}`);
  console.log(`  Trong do nhap  : ${plan.stats.inboundLines}`);
  console.log(`  Trong do xuat  : ${plan.stats.outboundLines}`);
  console.log(`  Dong bi loai   : ${plan.stats.rejectedLines}`);
  console.log(`  Phieu bi loai  : ${plan.skippedVouchers}`);
  console.log(`  Sau cutoff     : ${plan.afterCutoffLines}`);
  console.log(`  Khop mo (canh bao): ${plan.lowConfidenceLines}`);
  console.log('');
  const byStatus = summarizePlan(plan);
  if (Object.keys(byStatus).length) {
    console.log('  Ly do bi loai:');
    for (const [status, count] of Object.entries(byStatus).sort((a, b) => b[1] - a[1])) {
      console.log(`    ${status.padEnd(28)} ${count}`);
    }
    console.log('');
  }

  // P1.4: gom NCC (Ma KH) + cong trinh (Ma SPCT/Ma HD) tu 2 bang ke.
  const partnersProjects = planPartnersProjects(
    inboundResult.vouchers,
    outboundResult.vouchers,
  );
  console.log('  DOI TAC / CONG TRINH (P1.4)');
  console.log('  ' + '-'.repeat(50));
  console.log(`  Ma NCC distinct : ${partnersProjects.stats.supplierCodes}`);
  console.log(`  Ma cong trinh   : ${partnersProjects.stats.projectSiteCodes}`);
  console.log(`  Phieu co Ma KH  : ${partnersProjects.stats.vouchersWithPartner}`);
  console.log(`  Phieu co SPCT/HD: ${partnersProjects.stats.vouchersWithProject}`);
  console.log('');

  // 5. Bao cao.
  console.log('[5/6] Ghi bao cao tong hop ...');
  console.log(`  Thu muc bao cao: ${options.reportDir}`);
  console.log(`  (xem file bao cao de xem chi tiet theo dong)`);

  // 6. Ghi so.
  console.log('[6/6] Ghi so ...');
  if (!options.apply) {
    console.log('');
    console.log('  CHE DO KHO — KHONG GHI GI VAO DATABASE.');
    console.log('  De ghi that, them --apply --database <db>_test --confirm IMPORT');
    console.log('');

    // Nhat ky kiem toan cho che do kho: ghi ra file (khong can DB).
    // Yeu cau muc 11 la "moi lan chay ghi" - ca che do kho cung la mot lan chay.
    writeDryRunAudit(options, plan, checksums.checked, partnersProjects, ccdcSummary);
    return;
  }

  assertSafeDatabase(options.database);
  if (options.confirm !== 'IMPORT') {
    throw new Error(
      'Thieu xac nhan. Them --confirm IMPORT de chay che do ghi that.',
    );
  }
  if (!options.actor) {
    throw new Error('Thieu --actor (tai khoan ghi nhat ky) cho che do ghi.');
  }

  const databaseUrl = buildDatabaseUrl(options.database);
  console.log(`  Database dich  : ${options.database}`);
  console.log(`  Tai khoan ghi  : ${options.actor}`);

  const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  try {
    const actor = await prisma.account.findFirst({
      where: { username: options.actor, status: 'ACTIVE' },
      select: { id: true, username: true },
    });
    if (!actor) {
      throw new Error(
        `Khong tim thay tai khoan ACTIVE "${options.actor}" trong database dich`,
      );
    }

    // Tao kho trong he thong neu chua co, theo ma kho trong Excel.
    const warehouseCodes = new Set<string>();
    for (const voucher of plan.vouchers) {
      for (const line of voucher.lines) warehouseCodes.add(line.warehouseCode);
    }
    const warehouseByCode = new Map<string, string>();
    for (const code of warehouseCodes) {
      if (!code) continue;
      const existing = await prisma.warehouse.findUnique({
        where: { warehouseCode: code },
        select: { id: true },
      });
      if (existing) {
        warehouseByCode.set(code, existing.id);
        continue;
      }
      const created = await prisma.warehouse.create({
        data: {
          warehouseCode: code,
          warehouseName: `Kho ${code}`,
          // Q4 da chot: KCTY/KHOTP/KHAC/KHOBH la kho vat tu (NORMAL -> MATERIAL),
          // THUHOI la kho thu hoi (RETURNS -> RECOVERED). Cot warehouse_type
          // trong DB chi nhan NORMAL/TOOLS/RETURNS, khong phai MATERIAL/RECOVERED.
          warehouseType: resolveWarehouseType(code),
        },
        select: { id: true },
      });
      warehouseByCode.set(code, created.id);
      console.log(`  Da tao kho moi: ${code}`);
    }

    // P1.4: seed danh muc NCC + cong trinh truoc khi ghi so, de API
    // GET /suppliers va GET /project-sites co du lieu that.
    console.log('  Seed doi tac / cong trinh (P1.4) ...');
    const seeded = await seedPartnersProjects(prisma, partnersProjects);
    console.log(`  NCC moi       : ${seeded.suppliersCreated} (dung lai ${seeded.suppliersReused})`);
    console.log(`  Cong trinh moi: ${seeded.projectSitesCreated} (dung lai ${seeded.projectSitesReused})`);
    if (seeded.projectSitesContractFilled > 0) {
      console.log(`  Fill contractNumber: ${seeded.projectSitesContractFilled}`);
    }

    const result: ApplyResult = await applyImportPlan(plan, {
      prisma,
      performedById: actor.id,
      warehouseByCode,
    });

    console.log('');
    console.log('  KET QUA GHI SO');
    console.log('  ' + '-'.repeat(50));
    console.log(`  Phieu thu     : ${result.attempted}`);
    console.log(`  Phieu ghi moi : ${result.posted}`);
    console.log(`  Phieu replay  : ${result.replayed}`);
    console.log(`  Phieu that bai : ${result.failed}`);
    console.log(`  Dong ghi so   : ${result.linesPosted}`);
    console.log(`  Thoi gian     : ${(result.durationMs / 1000).toFixed(2)}s`);
    if (result.errors.length) {
      console.log('');
      console.log('  LOI:');
      const grouped = new Map<string, number>();
      for (const error of result.errors) {
        grouped.set(error.code, (grouped.get(error.code) ?? 0) + 1);
      }
      for (const [code, count] of grouped) {
        console.log(`    ${code.padEnd(28)} ${count}`);
      }
      console.log('');
      console.log('  Chi tiet 10 loi dau:');
      for (const error of result.errors.slice(0, 10)) {
        console.log(`    ${error.sourceId} — ${error.code}: ${error.message}`);
      }
    }
    console.log('');



    // 7. Bao cao doi chieu (neu co --verify).

    if (options.verify) {

      console.log('[7/7] Bao cao doi chieu voi bao cao kiem kho ...');

      const report = await buildReconciliationReport(prisma, dataDir, options.cutoff, mappingPath);

      console.log(`  Cutoff        : ${report.cutoff}`);

      console.log(`  Tong so dong  : ${report.total}`);

      console.log(`  Khop          : ${report.matched}`);

      console.log(`  Khong khop    : ${report.mismatched}`);

      console.log(`  He thong thieu: ${report.missingInSystem}`);

      console.log(`  Ton am        : ${report.negativeStock.length} lan (tong ${report.negativeTotalQuantity})`);



      if (report.mismatched) {

        console.log('');

        console.log('  10 dong khong khop dau:');

        for (const row of report.rows.filter((r) => !r.matched).slice(0, 10)) {

          console.log(`    ${row.warehouseCode}/${row.materialCode}: he thong ${row.systemClosing} vs bien ban ${row.expectedClosing} (lech ${row.difference})`);

        }

      }

      if (report.negativeStock.length) {

        console.log('');

        console.log('  10 lan ton am dau:');

        for (const row of report.negativeStock.slice(0, 10)) {

          console.log(`    ${row.transactionDate} ${row.warehouseCode}/${row.materialCode}: ${row.quantity} (${row.sourceId})`);

        }

      }



      const timestamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');

      const files = writeImportReport({

        reportDir: resolve(options.reportDir),

        plan,

        reconciliation: report,

        timestamp,

      });

      console.log('');
      console.log('  File bao cao:');
      for (const file of files) console.log(`    ${file}`);
    }

    // 8. Nhat ky kiem toan (thiet ke muc 11).
    const audit: ImportRunAudit = {
      actorId: actor.id,
      actorName: actor.username,
      mode: 'apply',
      database: options.database,
      dataDir,
      cutoff: options.cutoff,
      mappingPath: options.mappingPath || null,
      checksumFilesVerified: checksums.checked,
      openingWarehouse: options.openingWarehouse,
      includeOpeningBalance: !options.skipOpeningBalance,
      readLines: plan.stats.readLines,
      postedLines: result.linesPosted,
      rejectedLines: plan.stats.rejectedLines,
      openingRejectedLines: plan.openingRejected.length,
      postedVouchers: result.posted,
      replayedVouchers: result.replayed,
      failedVouchers: result.failed,
      durationMs: result.durationMs,
      errorCodes: summarizeErrorCodes(result.errors),
    };
    await writeImportAudit(prisma, audit);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error('');
  console.error('LOI:', error instanceof Error ? error.message : String(error));
  process.exit(1);
});
