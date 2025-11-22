import { readFileSync } from 'node:fs';
import { join } from 'node:path';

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

function loadJson<T>(filename: string): T {
  return JSON.parse(
    readFileSync(join(__dirname, '..', '..', 'prisma', filename), 'utf8'),
  ) as T;
}

describe('demo seed data (VPS reproducible)', () => {
  it('dong bo so luong nguon chuan: 287 materials / 5 warehouses / 2 suppliers / 1 project-site', () => {
    const materials = loadJson<DemoMaterial[]>('data-materials-demo.json');
    const warehouses = loadJson<DemoWarehouse[]>('data-warehouses-demo.json');
    const suppliers = loadJson<DemoSupplier[]>('data-suppliers-demo.json');
    const projectSites =
      loadJson<DemoProjectSite[]>('data-project-sites-demo.json');

    expect(materials).toHaveLength(287);
    expect(warehouses).toHaveLength(5);
    expect(suppliers).toHaveLength(2);
    expect(projectSites).toHaveLength(1);
  });

  it('khong trung ma va khong thieu truong bat buoc', () => {
    const materials = loadJson<DemoMaterial[]>('data-materials-demo.json');
    const warehouses = loadJson<DemoWarehouse[]>('data-warehouses-demo.json');
    const suppliers = loadJson<DemoSupplier[]>('data-suppliers-demo.json');
    const projectSites =
      loadJson<DemoProjectSite[]>('data-project-sites-demo.json');

    const uniq = (codes: string[]): boolean =>
      new Set(codes).size === codes.length;
    expect(
      uniq(materials.map((m) => m.code)),
    ).toBe(true);
    expect(uniq(warehouses.map((w) => w.code))).toBe(true);
    expect(uniq(suppliers.map((s) => s.code))).toBe(true);
    expect(uniq(projectSites.map((p) => p.code))).toBe(true);

    for (const m of materials) {
      expect(m.code.trim().length).toBeGreaterThan(0);
      expect(m.name.trim().length).toBeGreaterThan(0);
      expect(m.category.trim().length).toBeGreaterThan(0);
      expect(m.unit.trim().length).toBeGreaterThan(0);
      expect(m.code.length).toBeLessThanOrEqual(50);
      expect(m.name.length).toBeLessThanOrEqual(200);
      expect(m.category.length).toBeLessThanOrEqual(100);
      expect(m.unit.length).toBeLessThanOrEqual(50);
    }
    for (const w of warehouses) {
      expect(w.code.trim().length).toBeGreaterThan(0);
      expect(w.name.trim().length).toBeGreaterThan(0);
      expect(['NORMAL', 'TOOLS', 'RETURNS']).toContain(w.type);
    }
  });

  it('giữ mã kho theo BA Q4 và mã NCC cho tài khoản SUPPLIER dev', () => {
    const warehouses = loadJson<DemoWarehouse[]>('data-warehouses-demo.json');
    const suppliers = loadJson<DemoSupplier[]>('data-suppliers-demo.json');

    expect(warehouses.map((w) => w.code).sort()).toEqual(
      ['KCTY', 'KHAC', 'KHOBH', 'KHOTP', 'THUHOI'].sort(),
    );
    expect(
      warehouses.find((w) => w.code === 'THUHOI')?.type,
    ).toBe('RETURNS');

    const supplierCodes = suppliers.map((s) => s.code);
    expect(supplierCodes).toContain('KH0012');
    expect(supplierCodes).toContain('KH0034');
  });
});
