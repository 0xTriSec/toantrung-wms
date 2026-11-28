import {
  parseInventoryReadPolicy,
  PrismaInventoryQuerySource,
} from './prisma-inventory-query.source';
import { PrismaService } from '../../common/prisma.service';

describe('Inventory read policy', () => {
  const valid = {
    directions: { RECEIPT: 'IN', ISSUE: 'OUT' },
    stockTypes: { NORMAL: 'MATERIAL' },
    timestampStorage: 'UTC',
    postedLedgerOnly: true,
    openingEntriesInLedger: true,
  };
  it('does not silently activate an unconfirmed ledger', async () => {
    expect(parseInventoryReadPolicy(undefined)).toBeUndefined();
    const source = new PrismaInventoryQuerySource({} as PrismaService);
    await expect(source.read({}, '2026-11-04')).rejects.toMatchObject({
      status: 503,
    });
  });
  it('accepts explicit DB Owner mapping', () => {
    expect(parseInventoryReadPolicy(JSON.stringify(valid))).toEqual(valid);
  });
  it.each([
    'null',
    '[]',
    '{',
    JSON.stringify({ ...valid, directions: {} }),
    JSON.stringify({ ...valid, directions: { RECEIPT: 'GUESS' } }),
    JSON.stringify({ ...valid, stockTypes: { NORMAL: 'GUESS' } }),
    JSON.stringify({ ...valid, timestampStorage: 'SERVER_LOCAL' }),
    JSON.stringify({ ...valid, postedLedgerOnly: false }),
    JSON.stringify({ ...valid, openingEntriesInLedger: false }),
  ])('rejects unsafe/incomplete configuration %s', (raw) => {
    expect(() => parseInventoryReadPolicy(raw)).toThrow(
      'INVENTORY_QUERY_POLICY',
    );
  });
});

/**
 * BA 2026-11-27: cột "Trạng thái" của Nhật ký nhập – xuất phải hiển thị trạng
 * thái vòng đời của PHIẾU GỐC (phiếu nhập / phiếu xuất), không phải nhãn chung
 * "Đã ghi sổ". Vì vậy truy vấn sổ cái phải join thêm trạng thái phiếu gốc.
 *
 * Test ở đây chốt CONTRACT của câu SQL (không đụng DB thật): đúng cột được
 * project ra và mapping sourceType -> nguồn trạng thái là nhất quán.
 */
describe('PrismaInventoryQuerySource: join trạng thái phiếu gốc', () => {
  const policy = parseInventoryReadPolicy(
    JSON.stringify({
      directions: { IN: 'IN', OUT: 'OUT' },
      stockTypes: { NORMAL: 'MATERIAL' },
      timestampStorage: 'UTC',
      postedLedgerOnly: true,
      openingEntriesInLedger: true,
    }),
  )!;

  /** Bắt câu SQL đầu tiên (truy vấn chính) để assert projection. */
  function captureSql() {
    const captured: string[] = [];
    const tx = {
      $queryRaw: jest.fn(async (query: unknown) => {
        // Prisma.Sql giữ câu SQL ở .text và các tham số ở .values.
        const text = (query as { text?: string }).text ?? String(query);
        captured.push(text);
        if (captured.length === 1) return [{ asOf: new Date('2026-11-04T00:00:00Z') }];
        return [];
      }),
      $executeRaw: jest.fn(async () => 0),
    };
    const prisma = {
      $transaction: jest.fn(async (work: (t: unknown) => unknown) =>
        work(tx),
      ),
    } as unknown as PrismaService;
    return { prisma, captured };
  }

  it('project sourceStatus + sourceConfirmedBy và map đúng nguồn theo sourceType', async () => {
    const { prisma, captured } = captureSql();
    const source = new PrismaInventoryQuerySource(prisma, policy);
    await source.read({}, '2026-11-04');
    const sql = captured.join('\n');
    // Cột trạng thái phiếu gốc phải được project ra.
    expect(sql).toContain('"sourceStatus"');
    expect(sql).toContain('"sourceConfirmedBy"');
    // Chọn đúng nguồn theo loại bút toán: nhập -> phiếu nhập, xuất -> phiếu xuất.
    expect(sql).toContain('r.status');
    expect(sql).toContain('g.status');
    expect(sql).toContain('mr.status');
    // Người xác nhận chỉ có ở phiếu nhập.
    expect(sql).toContain('r.confirmed_by_id');
  });

  it('không đổi cột status cũ (vẫn là POSTED) để không phá API cũ', async () => {
    const { prisma, captured } = captureSql();
    const source = new PrismaInventoryQuerySource(prisma, policy);
    await source.read({}, '2026-11-04');
    expect(captured.join('\n')).toContain("'POSTED'::text AS status");
  });
});
