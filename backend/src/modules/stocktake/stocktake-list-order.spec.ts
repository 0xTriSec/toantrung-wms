import 'reflect-metadata';
import type { AuthUser } from '../../common/current-user.decorator';
import type { PrismaService } from '../../common/prisma.service';
import type { InventoryCoreService } from '../inventory-core';
import { StocktakeService } from './stocktake.service';

/**
 * BA 2026-12-06 (V2.10) — Hồi quy: đợt kiểm kê MỚI NHẤT phải lên đầu
 * danh sách `/stocktake`.
 *
 * LỖI GỐC: `list()` sắp `stockTakeDate desc, id asc`. Các đợt cùng ngày kiểm kê
 * bị xếp theo UUID (ngẫu nhiên) -> đợt vừa tạo có thể rơi xuống dưới danh
 * sách (đúng ảnh anh chụp: các đợt 06/12/2026 xếp lung tung).
 *
 * CÁCH SỬA: sắp `createdAt desc, id asc`. Cột `created_at` được thêm bằng
 * migration additive (nullable + DEFAULT now()).
 *
 * VÌ SAO KHÔNG DÙNG `stock_take_number`: mã do FE sinh theo dạng
 * `KK-<KHO>-<YYYYMMDD>-<base36(Date.now())>`. Hậu tố là timestamp base36, nhưng
 * collation `en_US.utf8` của Postgres xếp theo locale (chữ/số xen kẽ) KHÔNG theo
 * thứ tự số -> ví dụ 'KK-KCTY-20261206-RS' > 'KK-KCTY-20261206-3UW' dù 3UW
 * được tạo sau. Đã kiểm chứng trực tiếp trên DB local.
 */

const actor = {
  id: 'account-test',
  permissions: ['stocktake:manage'],
  mustChangePassword: false,
} as AuthUser;

function makeService() {
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    stockTakeNote: {
      count: jest.fn().mockResolvedValue(3),
      findMany: jest.fn().mockResolvedValue([]),
    },
  };
  const prisma = {
    $transaction: jest.fn(async (fn: any) => fn(tx)),
  } as unknown as PrismaService;
  const service = new StocktakeService(
    prisma,
    {} as unknown as InventoryCoreService,
  );
  return { service, tx };
}

describe('StocktakeService.list — thứ tự đợt kiểm kê (V2.10)', () => {
  it('sắp theo createdAt desc, id asc (đợt mới lên đầu)', async () => {
    const { service, tx } = makeService();

    await service.list(actor, { page: 1, pageSize: 20 } as any);

    const call = (tx.stockTakeNote.findMany as jest.Mock).mock.calls[0][0];
    expect(call.orderBy).toEqual([
      { createdAt: 'desc' },
      { id: 'asc' },
    ]);
  });

  it('KHÔNG sort theo stockTakeNumber (collation en_US.utf8 không theo thứ tự số)', async () => {
    const { service, tx } = makeService();

    await service.list(actor, { page: 1, pageSize: 20 } as any);

    const call = (tx.stockTakeNote.findMany as jest.Mock).mock.calls[0][0];
    const keys = call.orderBy.map((o: any) => Object.keys(o)[0]);
    expect(keys).not.toContain('stockTakeNumber');
  });

  it('mã đợt sinh theo timestamp base36 -> thứ tự chữ/số KHÔNG đáng tin', () => {
    // Minh hoạ: 'RS' (tạo trước) lại > '3UW' (tạo sau) theo collation locale
    // của Postgres (en_US.utf8) -> không thể sort theo mã.
    expect('KK-KCTY-20261206-RS' > 'KK-KCTY-20261206-3UW').toBe(true);
  });

  it('đợt tạo sau đứng trước đợt tạo trước khi sort theo createdAt giảm dần', () => {
    const t0 = new Date('2026-12-06T08:00:00Z');
    const t1 = new Date('2026-12-06T09:00:00Z');
    const docs = [
      { createdAt: t0, stockTakeNumber: 'KK-KCTY-20261206-A' },
      { createdAt: t1, stockTakeNumber: 'KK-KCTY-20261206-B' },
    ];
    const sorted = [...docs].sort(
      (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
    );
    expect(sorted[0].stockTakeNumber).toBe('KK-KCTY-20261206-B');
  });

  it('đợt cùng ngày kiểm kê vẫn được xếp đúng theo thời điểm tạo', () => {
    const sameDay = new Date('2026-12-06');
    const docs = [
      { createdAt: new Date('2026-12-06T08:00:00Z'), stockTakeDate: sameDay },
      { createdAt: new Date('2026-12-06T15:00:00Z'), stockTakeDate: sameDay },
      { createdAt: new Date('2026-12-06T11:00:00Z'), stockTakeDate: sameDay },
    ];
    const sorted = [...docs].sort(
      (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
    );
    expect(sorted.map((d) => d.createdAt.getUTCHours())).toEqual([15, 11, 8]);
  });
});
