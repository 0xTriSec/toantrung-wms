import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PrismaClient } from '@prisma/client';

interface DemoMaterial {
  code: string;
  name: string;
  category: string;
  unit: string;
}

interface DemoWarehouse {
  code: string;
  name: string;
  type: string;
}

interface DemoSupplier {
  code: string;
  name: string;
}

interface DemoProjectSite {
  code: string;
  name: string;
  contractNumber: string | null;
  status: string;
}

interface DemoRecipient {
  code: string;
  name: string;
}

function loadJson<T>(filename: string): T {
  // demo-catalog.ts nam trong backend/prisma/seeds/, JSON nam trong backend/prisma/
  const path = join(__dirname, '..', filename);
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

/**
 * Seed danh muc demo cho VPS (idempotent).
 *
 * Nguon chuan: qa/data/catalog-lookup.csv (287 ma, BA chot A2).
 * Chay lai an toan: upsert theo code, khong ghi de ban ghi da sua tay.
 * Thu tu: warehouse -> material -> supplier -> project-site (khong FK cheo).
 */
export async function seedDemoCatalog(prisma: PrismaClient): Promise<{
  warehouses: number;
  materials: number;
  suppliers: number;
  projectSites: number;
  recipients: number;
}> {
  const warehouses = loadJson<DemoWarehouse[]>('data-warehouses-demo.json');
  const materials = loadJson<DemoMaterial[]>('data-materials-demo.json');
  const suppliers = loadJson<DemoSupplier[]>('data-suppliers-demo.json');
  const projectSites = loadJson<DemoProjectSite[]>('data-project-sites-demo.json');
  const recipients = loadJson<DemoRecipient[]>('data-outbound-recipients-demo.json');

  for (const w of warehouses) {
    await prisma.warehouse.upsert({
      where: { warehouseCode: w.code },
      update: {},
      create: {
        warehouseCode: w.code,
        warehouseName: w.name,
        warehouseType: w.type,
      },
    });
  }

  for (const m of materials) {
    await prisma.material.upsert({
      where: { code: m.code },
      update: {},
      create: {
        code: m.code,
        name: m.name,
        category: m.category,
        unit: m.unit,
        isActive: true,
      },
    });
  }

  for (const s of suppliers) {
    await prisma.supplier.upsert({
      where: { code: s.code },
      update: {},
      create: { code: s.code, name: s.name },
    });
  }

  for (const p of projectSites) {
    await prisma.projectSite.upsert({
      where: { code: p.code },
      update: {},
      create: {
        code: p.code,
        name: p.name,
        contractNumber: p.contractNumber,
        status: p.status,
      },
    });
  }

  for (const r of recipients) {
    await prisma.outboundRecipient.upsert({
      where: { code: r.code },
      update: {},
      create: { code: r.code, name: r.name, isActive: true },
    });
  }

  return {
    warehouses: warehouses.length,
    materials: materials.length,
    suppliers: suppliers.length,
    projectSites: projectSites.length,
    recipients: recipients.length,
  };
}
