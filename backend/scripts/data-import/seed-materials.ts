/**
 * Tao vat tu trong he thong tu danh muc Excel cua BA.
 *
 * Quyet dinh A2: giu 287 ma cu cua danh muc, khong xoa ma nao.
 * Vat tu duoc danh dau "chua su dung" khi khong co phat sinh.
 *
 * Chi dung khi can mot danh muc de chay thu cong. Import that khong
 * tu tao vat tu: ma khong co trong danh muc phai bi bao loi de BA quyet dinh.
 */
import { PrismaClient } from '@prisma/client';
import { join } from 'node:path';
import { resolveSourceFiles, readCatalog } from './excel-reader';

async function main(): Promise<void> {
  const dataDir = process.argv[2] ?? join(process.cwd(), '..', 'database', 'import-data', '2026-09-24');
  const files = resolveSourceFiles(dataDir);
  const catalog = readCatalog(join(dataDir, files.catalog));

  const prisma = new PrismaClient();
  try {
    let created = 0;
    let existing = 0;
    for (const [code, entry] of catalog) {
      const found = await prisma.material.findUnique({ where: { code }, select: { id: true } });
      if (found) {
        existing += 1;
        continue;
      }
      await prisma.material.create({
        data: {
          code,
          name: entry.name || code,
          category: entry.category || 'CHUNG',
          // Danh muc Excel khong co cot don vi; don vi lay tu bang ke khi ghi so.
          unit: 'Cai',
          isActive: true,
        },
      });
      created += 1;
    }
    console.log(`Da tao ${created} vat tu moi, ${existing} da ton tai.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
