import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(__dirname, '..', '..', '..');

describe('SALES read-only permissions (BA 2026-11-30)', () => {
  it('seed MATRIX grants exactly outbound:view + the three read permissions', () => {
    const seed = readFileSync(join(root, 'prisma', 'seed.ts'), 'utf8');
    const line = seed.split('\n').find((l) => l.trim().startsWith('SALES:'));
    expect(line).toBeDefined();
    const codes = Array.from(line!.matchAll(/'([a-z]+:[a-z-]+)'/g)).map((m) => m[1]).sort();
    expect(codes).toEqual([
      'catalog:view',
      'journal:view',
      'outbound:view',
      'stock:view',
    ]);
  });

  it('migration is additive and idempotent, scoped to ROLE SALES', () => {
    const sql = readFileSync(
      join(root, 'prisma', 'migrations', '20261130010000_sales_read_permissions', 'migration.sql'),
      'utf8',
    );
    expect(sql).toContain("r.\"code\" = 'SALES'");
    expect(sql).toContain("'catalog:view', 'journal:view', 'stock:view'");
    expect(sql).toContain('NOT EXISTS');
    expect(sql).toMatch(/INSERT INTO "role_permissions"/);
    // Không được đụng bảng/quyền khác.
    expect(sql).not.toMatch(/DELETE|UPDATE|DROP|ALTER|DIRECTOR|GENERAL_ACCOUNTANT/);
  });
});
