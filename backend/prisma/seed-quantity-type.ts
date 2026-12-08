/**
 * H1 (BA 2026-12-06) — Nap `materials.quantity_type` cho 20 ma vat tu thap phan.
 *
 * VI SAO LA FILE RIENG (khong nhung vao migration):
 *   Danh muc BA la DU LIEU, khong phai luoc do. Migration chi them cot; viec
 *   danh dau 20 ma la thap phan phai la script seed idempotent (chay lai khong
 *   nhan doi) de co the cap nhat khi BA chot danh sach.
 *
 * AN TOAN:
 *   - Mac dinh DRY-RUN: chi bao cao, KHONG ghi DB. Muon ghi that phai truyen
 *     `--apply` (hoac SEED_QUANTITY_TYPE_APPLY=true).
 *   - Idempotent: dung `updateMany` theo `code` — chay lai van cho ket qua
 *     nhu nhau, khong tao ban ghi trung.
 *   - CHI set `quantityType` cho ma co trong danh sach. Khong dung ma khac.
 *   - Khong TAO vat tu moi: 20 ma BA chua co trong danh muc thi bao "thieu",
 *     chi cho BA duyet (khong tu y tao).
 *
 * CACH CHAY:
 *   npx tsx prisma/seed-quantity-type.ts            # dry-run (mac dinh)
 *   npx tsx prisma/seed-quantity-type.ts --apply    # ghi that
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

/**
 * 20 ma vat tu BA xac dinh nhap/xuat bang SO THAP PHAN.
 * Nguon: `qa/data/review/e-vat-tu-thap-phan.csv` (cot ledger_code).
 *
 * GHI CHU: `NHÔMTHANH` (Nhom thanh 96) dang CHO BA chot la co cung vat tu voi
 * `NHOMTHANH` khong (cau 11.5). Vi vay 2 ma nay duoc danh dau `pending` —
 * script KHONG tu set cho chung, chi bao de BA quyet.
 */
const DECIMAL_MATERIALS: Array<{
  code: string;
  name: string;
  catalogCode: string | null;
  status: 'ready' | 'pending';
}> = [
  { code: 'ALU 0.07', name: 'Alu lưng 0.07', catalogCode: 'VT020', status: 'ready' },
  { code: 'BSTDDEN', name: 'Bột sơn tĩnh điện màu đen', catalogCode: 'VT006', status: 'ready' },
  { code: 'BSTDTRANG', name: 'Bột sơn tĩnh điện màu trắng', catalogCode: 'VT006', status: 'ready' },
  { code: 'BSTDXAM', name: 'Bột sơn tĩnh điện màu xám', catalogCode: 'VT006', status: 'ready' },
  { code: 'CAP1.5DENLION', name: 'Dây cáp điện Vcm 1.5 màu đen Lion', catalogCode: null, status: 'pending' },
  { code: 'CAP1.5DOLION', name: 'Dây cáp điện Vcm 1.5 màu đỏ Lion', catalogCode: null, status: 'pending' },
  { code: 'CAP2.5DEN', name: 'Dây cáp điện CV2.5 màu đen Cadivi', catalogCode: null, status: 'pending' },
  { code: 'CAP2.5MAUDO', name: 'Dây cáp điện đơn 2.5 màu đỏ Cadivi', catalogCode: null, status: 'pending' },
  { code: 'CAP2.5MAUTE', name: 'Dây cáp điện CV2.5 màu Te Cadivi', catalogCode: null, status: 'pending' },
  { code: 'CAP2.5VANG', name: 'Dây cáp điện đơn 2.5 màu vàng', catalogCode: null, status: 'pending' },
  { code: 'CAP2.5XANH', name: 'Dây cáp điện đơn 2.5 màu xanh', catalogCode: null, status: 'pending' },
  { code: 'DAYBUS', name: 'Dây Bus Be 16TH', catalogCode: null, status: 'pending' },
  { code: 'INOXHOP304', name: 'Inox hộp 304', catalogCode: null, status: 'pending' },
  { code: 'MANGPE', name: 'Màng căng công nghiệp PE', catalogCode: 'VT008', status: 'ready' },
  // CHO BA CHOT: NHÔMTHANH vs NHOMTHANH (cau 11.5).
  { code: 'NHOMTHANH', name: 'Nhôm thanh', catalogCode: 'VT012', status: 'pending' },
  { code: 'NHÔMTHANH', name: 'Nhôm thanh 96', catalogCode: 'VT012', status: 'pending' },
  { code: 'ONGTEO', name: 'Ống teo 3M bóng', catalogCode: null, status: 'pending' },
  { code: 'SH20X20X1', name: 'Sắt hộp 20x20x1', catalogCode: 'VT002', status: 'ready' },
  { code: 'TOL1MM_1', name: 'Tole 1 ly_1', catalogCode: null, status: 'pending' },
  { code: 'TOLE0.6MM', name: 'Tole 0.6 ly', catalogCode: null, status: 'pending' },
  { code: 'TOLE1MM', name: 'Tole 1 ly', catalogCode: null, status: 'pending' },
];

const APPLY =
  process.argv.includes('--apply') ||
  process.env.SEED_QUANTITY_TYPE_APPLY === 'true';

async function main() {
  console.log(
    `H1 — nap quantity_type cho ${DECIMAL_MATERIALS.length} ma thap phan ` +
      `(${APPLY ? 'APPLY (ghi DB)' : 'DRY-RUN (khong ghi)'})`,
  );

  const ready = DECIMAL_MATERIALS.filter((m) => m.status === 'ready');
  const pending = DECIMAL_MATERIALS.filter((m) => m.status === 'pending');

  const found: Array<{
    code: string;
    name: string;
    catalogCode: string | null;
    quantityType: string;
  }> = [];
  const missing: typeof ready = [];

  for (const item of ready) {
    // Tim theo ma chinh xac, KHONG fuzzy (ma BA co dau cach: `ALU 0.07`).
    const rows = await prisma.material.findMany({
      where: { code: item.code },
      select: { code: true, quantityType: true },
    });
    if (rows.length === 0) missing.push(item);
    else found.push({ ...item, quantityType: rows[0].quantityType });
  }

  console.log(`\n--- SAN SANG SET (${found.length}) ---`);
  for (const item of found) {
    const before = item.quantityType;
    const action = before === 'DECIMAL' ? 'da DECIMAL (giu nguyen)' : 'can set DECIMAL';
    console.log(`  ${item.code.padEnd(16)} ${item.name.padEnd(34)} ${before.padEnd(8)} -> ${action}`);
  }

  if (missing.length) {
    console.log(`\n--- THIEU TRONG DANH MUC (${missing.length}) — khong tu tao, cho BA ---`);
    for (const item of missing) {
      console.log(`  ${item.code.padEnd(16)} ${item.name} (nhom goi y: ${item.catalogCode ?? 'chua co'})`);
    }
  }

  console.log(`\n--- CHO BA CHOT (${pending.length}) — chua set ---`);
  for (const item of pending) {
    console.log(`  ${item.code.padEnd(16)} ${item.name}`);
  }

  if (!APPLY) {
    console.log('\nDRY-RUN: khong ghi DB. Chay lai voi --apply de ghi that.');
    return;
  }

  // Ghi that: updateMany theo `code` -> idempotent (chay lai khong nhan doi).
  let changed = 0;
  for (const item of found) {
    const res = await prisma.material.updateMany({
      where: { code: item.code },
      data: { quantityType: 'DECIMAL' },
    });
    changed += res.count;
  }
  console.log(`\nAPPLY: da set DECIMAL cho ${changed} ma.`);

  // Dem lai de chung minh idempotent.
  const verify = await prisma.material.count({ where: { quantityType: 'DECIMAL' } });
  console.log(`APPLY: tong so vat tu DECIMAL trong danh muc = ${verify}.`);
}

main()
  .catch((error) => {
    console.error('Seed quantity_type that bai:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
