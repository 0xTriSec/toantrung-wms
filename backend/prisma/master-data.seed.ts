import { PrismaClient } from '@prisma/client';

// Fictional development data only. Re-running seed never overwrites edited records.
export async function seedMasterData(prisma: PrismaClient) {
  await prisma.material.upsert({
    where: { code: 'VT_DEMO_001' },
    update: {},
    create: {
      code: 'VT_DEMO_001',
      name: 'Vật tư mẫu 001',
      category: 'Thiết bị',
      unit: 'Cái',
      spctCode: 'SPCT_DEMO_001',
    },
  });
  for (const [code, name] of [
    ['KH0012', 'Nhà cung cấp mẫu ABC'],
    ['KH0034', 'Nhà cung cấp mẫu XYZ'],
  ]) {
    await prisma.supplier.upsert({
      where: { code },
      update: {},
      create: { code, name },
    });
  }
  await prisma.projectSite.upsert({
    where: { code: 'CT_DEMO_001' },
    update: {},
    create: { code: 'CT_DEMO_001', name: 'Công trình mẫu 001' },
  });
}
