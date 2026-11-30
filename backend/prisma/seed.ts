import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { seedDemoCatalog } from './seeds/demo-catalog';

const prisma = new PrismaClient();

const ROLES = [
  { code: 'WAREHOUSE_ACCOUNTANT', name: 'Kế toán kho' },
  { code: 'GENERAL_ACCOUNTANT', name: 'Kế toán tổng hợp' },
  { code: 'DIRECTOR', name: 'Giám đốc' },
  { code: 'SALES', name: 'Bộ phận kinh doanh' },
  { code: 'SUPPLIER', name: 'Nhà cung cấp' },
];

const PERMISSIONS = [
  { code: 'catalog:view', resource: 'catalog', action: 'view', description: 'Xem danh mục vật tư, lô, thành phẩm' },
  { code: 'catalog:manage', resource: 'catalog', action: 'manage', description: 'Thêm, sửa, xóa danh mục' },
  { code: 'inbound:manage', resource: 'inbound', action: 'manage', description: 'Tạo đơn nhập, ghi nhập, cập nhật trạng thái' },
  { code: 'outbound:view', resource: 'outbound', action: 'view', description: 'Xem đơn và phiếu xuất' },
  { code: 'outbound:create', resource: 'outbound', action: 'create', description: 'Tạo phiếu xuất (tự tạo)' },
  { code: 'outbound:confirm', resource: 'outbound', action: 'confirm', description: 'Xác nhận xuất kho theo phiếu đã duyệt (KTT, KHO, Giám đốc)' },
  { code: 'outbound:approve', resource: 'outbound', action: 'approve', description: 'Duyệt lệnh xuất (chờ xác nhận Q25,26)' },
  { code: 'outbound:reject', resource: 'outbound', action: 'reject', description: 'Từ chối phiếu xuất kèm lý do (Giám đốc)' },
  { code: 'journal:view', resource: 'journal', action: 'view', description: 'Xem và tra cứu nhật ký' },
  { code: 'journal:update', resource: 'journal', action: 'update', description: 'Sửa dòng nhật ký' },
  { code: 'journal:cancel', resource: 'journal', action: 'cancel', description: 'Hủy dòng nhật ký' },
  { code: 'history:view', resource: 'history', action: 'view', description: 'Xem lịch sử thay đổi' },
  { code: 'stock:view', resource: 'stock', action: 'view', description: 'Xem tồn kho, thẻ kho' },
  { code: 'stocktake:manage', resource: 'stocktake', action: 'manage', description: 'Nhập thực kiểm, xác nhận chênh lệch' },
  { code: 'stocktake:approve', resource: 'stocktake', action: 'approve', description: 'Duyệt yêu cầu chênh lệch' },
  { code: 'recovery:manage', resource: 'recovery', action: 'manage', description: 'Quản lý vật tư thu hồi' },
  { code: 'ccdc:manage', resource: 'ccdc', action: 'manage', description: 'Quản lý CCDC, cấp phát' },
  { code: 'costing:adjust', resource: 'costing', action: 'adjust', description: 'Điều chỉnh giá (chờ xác nhận)' },
  { code: 'supplier-order:view-own', resource: 'supplier-order', action: 'view-own', description: 'Xem đơn nhập của chính mình' },
  { code: 'report:export', resource: 'report', action: 'export', description: 'Xuất báo cáo Excel' },
  { code: 'user:manage', resource: 'user', action: 'manage', description: 'Quản lý tài khoản' },
  { code: 'ai:use', resource: 'ai', action: 'use', description: 'Hỏi đáp AI' },
];

const MATRIX: Record<string, string[]> = {
  WAREHOUSE_ACCOUNTANT: ['catalog:view','catalog:manage','inbound:manage','outbound:view','outbound:create','outbound:confirm','journal:view','stock:view','stocktake:manage','recovery:manage','ccdc:manage','report:export','ai:use'],
  GENERAL_ACCOUNTANT: ['catalog:view','catalog:manage','inbound:manage','outbound:view','outbound:create','outbound:confirm','outbound:approve','journal:view','journal:update','journal:cancel','history:view','stock:view','stocktake:manage','stocktake:approve','recovery:manage','ccdc:manage','costing:adjust','report:export','user:manage','ai:use'],
  DIRECTOR: ['catalog:view','outbound:view','outbound:approve','outbound:reject','outbound:confirm','journal:view','history:view','stock:view','stocktake:manage','stocktake:approve','report:export','ai:use'],
  SALES: ['outbound:view', 'catalog:view', 'journal:view', 'stock:view'],
  SUPPLIER: ['supplier-order:view-own'],
};

async function main() {
  for (const r of ROLES) {
    await prisma.role.upsert({ where: { code: r.code }, update: { name: r.name }, create: r });
  }
  for (const p of PERMISSIONS) {
    await prisma.permission.upsert({
      where: { code: p.code },
      update: { resource: p.resource, action: p.action, description: p.description },
      create: p,
    });
  }
  for (const [roleCode, perms] of Object.entries(MATRIX)) {
    const role = await prisma.role.findUniqueOrThrow({ where: { code: roleCode } });
    // Xóa và tạo lại ma trận trong một transaction để tránh dở dang
    await prisma.$transaction(async (tx) => {
      await tx.rolePermission.deleteMany({ where: { roleId: role.id } });
      for (const code of perms) {
        const perm = await tx.permission.findUniqueOrThrow({ where: { code } });
        await tx.rolePermission.create({ data: { roleId: role.id, permissionId: perm.id } });
      }
    });
  }

  const adminUser = process.env.SEED_ADMIN_USERNAME ?? '';
  const adminPass = process.env.SEED_ADMIN_PASSWORD ?? '';
  const weakDefaults = new Set(['', 'replace-with-strong-password', 'Password123', 'password', '123456']);
  const nodeEnv = process.env.NODE_ENV ?? '';
  // Danh sách cho phép: chỉ development, test hoặc SEED_DEV_ACCOUNTS=true mới được tạo tài khoản thử.
  // NODE_ENV rỗng, lạ, staging, production đều coi như môi trường thật.
  const allowDevAccounts =
    nodeEnv === 'development' || nodeEnv === 'test' || process.env.SEED_DEV_ACCOUNTS === 'true';
  if (!allowDevAccounts) {
    if (!adminUser || !adminPass) {
      throw new Error('Seed từ chối chạy ở môi trường thật khi thiếu SEED_ADMIN_USERNAME/SEED_ADMIN_PASSWORD');
    }
    if (weakDefaults.has(adminPass) || adminPass.length < 10) {
      throw new Error('Seed từ chối chạy vì SEED_ADMIN_PASSWORD quá yếu hoặc là giá trị mặc định');
    }
  }
  if (adminUser && adminPass) {
    const role = await prisma.role.findUniqueOrThrow({ where: { code: 'GENERAL_ACCOUNTANT' } });
    await prisma.account.upsert({
      where: { username: adminUser.trim().toLowerCase() },
      update: {},
      create: {
        username: adminUser.trim().toLowerCase(),
        passwordHash: await argon2.hash(adminPass, { type: argon2.argon2id }),
        fullName: 'Kế toán tổng hợp',
        roleId: role.id,
        mustChangePassword: true,
      },
    });
  }

  if (allowDevAccounts) {
    const devAccounts = [
      { username: 'ketoankho01', fullName: 'Kế toán kho 01', roleCode: 'WAREHOUSE_ACCOUNTANT', partnerId: null },
      { username: 'ketoantonghop01', fullName: 'Kế toán tổng hợp 01', roleCode: 'GENERAL_ACCOUNTANT', partnerId: null },
      { username: 'giamdoc01', fullName: 'Giám đốc 01', roleCode: 'DIRECTOR', partnerId: null },
      { username: 'kinhdoanh01', fullName: 'Kinh doanh 01', roleCode: 'SALES', partnerId: null },
      { username: 'ncc-abc01', fullName: 'NCC ABC', roleCode: 'SUPPLIER', partnerId: 'KH0012' },
      { username: 'ncc-xyz01', fullName: 'NCC XYZ', roleCode: 'SUPPLIER', partnerId: 'KH0034' },
    ];
    for (const d of devAccounts) {
      const role = await prisma.role.findUniqueOrThrow({ where: { code: d.roleCode } });
      await prisma.account.upsert({
        where: { username: d.username },
        update: {},
        create: {
          username: d.username,
          passwordHash: await argon2.hash('Password123', { type: argon2.argon2id }),
          fullName: d.fullName,
          roleId: role.id,
          partnerId: d.partnerId,
          mustChangePassword: false,
        },
      });
    }
  }
  console.log('Seed OK: 5 roles, 22 permissions. Chạy lại seed sẽ đặt lại toàn bộ ma trận quyền theo seed.ts');
  const demo = await seedDemoCatalog(prisma);
  console.log(
    `Seed demo catalog OK: ${demo.materials} materials, ${demo.warehouses} warehouses, ${demo.suppliers} suppliers, ${demo.projectSites} project-sites, ${demo.recipients} recipients. Chạy lại seed không tạo trùng (upsert theo code).`,
  );
  if (!allowDevAccounts) {
    console.log('Seed môi trường thật: chỉ tạo vai trò, quyền và tài khoản Kế toán tổng hợp đầu tiên, không tạo tài khoản thử');
  }
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
