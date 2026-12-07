import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { Decimal } from '@prisma/client/runtime/library';
import {
  INVENTORY_QUERY_SOURCE,
  InventoryMovement,
  InventoryQuerySource,
  InventoryScope,
} from './inventory-query.ports';
import { InventoryQueryDto, JournalQueryDto } from './inventory-query.dto';
import {
  classifyInboundOperation,
  parseInboundOperationGroup,
} from './inbound-operation-group';

/**
 * BA 2026-12-06: bút toán điều chỉnh kiểm kê KHÔNG được hiện ở Nhật ký
 * Nhập – Xuất (`GET /inventory-journals`).
 *
 * Lý do: Nhật ký Nhập – Xuất là bảng kê theo DÒNG PHIẾU (mỗi dòng = 1 phiếu
 * nhập / phiếu xuất / phiếu thu hồi). Phiếu kiểm kê là thẻ công cụ đối
 * chiếu tồn kho, không phải dòng nhập/xuất; hiện ở đây làm kế toán tưởng
 * bị nhập/xuất ảo (phiếu KK-KCTY-... với số lượng +/- chênh lệch).
 *
 * AN TOÀN — phạm vi lọc:
 * - Chỉ lọc trong `journal()`. `card()` (thẻ kho) và `report()` (báo cáo tồn)
 *   dùng chung `load()` nên GIỮ NGUYÊN bút toán kiểm kê: đó là dòng ghi
 *   sổ THẬT, ảnh hưởng tồn kho và phải phản ánh trong số dư.
 * - Không đổi schema DB, không đổi API contract (chỉ bỏ dòng khỏi danh
 *   sách trả về), không ảnh hưởng module kiểm kê / thẻ kho / báo cáo.
 */
export const STOCKTAKE_JOURNAL_SOURCE_TYPE = 'STOCKTAKE';

/**
 * Bút toán điều chỉnh kiểm kê có `sourceType` = 'STOCKTAKE' (adapter ánh xạ
 * `inventory_transactions.source_type = 'STOCKTAKE_ADJUSTMENT'`).
 */
function isStocktakeMovement(m: InventoryMovement): boolean {
  return (
    (m.sourceType ?? '').trim().toUpperCase() ===
    STOCKTAKE_JOURNAL_SOURCE_TYPE
  );
}

// Avoid Decimal's default 20-significant-digit rounding on ledger aggregates.
const Quantity = Decimal.clone({ precision: 65 });
const decimal = (value = '0') => new Quantity(value);
const delta = (m: InventoryMovement) =>
  m.direction === 'IN' ? decimal(m.quantity) : decimal(m.quantity).negated();

@Injectable()
export class InventoryQueryService {
  constructor(
    @Inject(INVENTORY_QUERY_SOURCE)
    private readonly source: InventoryQuerySource,
  ) {}

  private async load(query: InventoryQueryDto, materialCode?: string) {
    const to =
      query.to ??
      new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Ho_Chi_Minh',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date());
    if (query.from && query.from > to) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'INVALID_PERIOD',
        message: 'from phải nhỏ hơn hoặc bằng to',
      });
    }
    const scope: InventoryScope = {
      materialCode: materialCode ?? query.materialCode,
      lotCode: query.lotCode,
      warehouseCode: query.warehouseCode,
      projectCode: query.projectCode,
      stockType: query.stockType,
    };
    const snapshot = await this.source.read(scope, to);
    // Defensively enforce scope as well as requiring SQL-side filtering in adapters.
    const movements = snapshot.movements
      .filter(
        (m) =>
          m.documentDate <= to &&
          Object.entries(scope).every(([key, value]) => {
            if (value === undefined) return true;
            const actual = m[key as keyof InventoryScope];
            if (actual === undefined || actual === null) return false;
            // BA 2026-11-30: mã vật tư / lô / kho / công trình lọc không phân
            // biệt hoa thường — phải khớp với UPPER() trong SQL adapter.
            if (
              key === 'materialCode' ||
              key === 'lotCode' ||
              key === 'warehouseCode' ||
              key === 'projectCode'
            ) {
              return (
                String(actual).toLocaleUpperCase('vi') ===
                String(value).toLocaleUpperCase('vi')
              );
            }
            return actual === value;
          }),
      )
      .slice()
      .sort(
        (a, b) =>
          a.documentDate.localeCompare(b.documentDate) ||
          decimal(a.sequence).comparedTo(decimal(b.sequence)) ||
          a.id.localeCompare(b.id),
      );
    return { movements, asOf: snapshot.asOf, from: query.from ?? null, to };
  }

  private page<T>(items: T[], query: InventoryQueryDto) {
    const start = (query.page - 1) * query.pageSize;
    return {
      items: items.slice(start, start + query.pageSize),
      total: items.length,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async journal(query: JournalQueryDto) {
    const { movements, ...period } = await this.load(query);
    const normalizedQ = query.q?.trim().toLocaleLowerCase('vi');
    const items = movements.filter((m) => {
      // BA 2026-12-06: loại bút toán điều chỉnh kiểm kê khỏi Nhật ký
      // Nhập – Xuất (xem STOCKTAKE_JOURNAL_SOURCE_TYPE). Chỉ ở journal();
      // thẻ kho + báo cáo vẫn giữ đủ dòng để số dư khớp sổ cái.
      if (isStocktakeMovement(m)) return false;
      if (query.from && m.documentDate < query.from) return false;
      if (query.operationType) {
        const baGroup = parseInboundOperationGroup(query.operationType);
        if (baGroup) {
          // BA 2026-11-30: nhóm BA (prefix BA:) suy từ nhiều field -> lọc ở BE
          // để tổng + phân trang khớp. Mã thô của client cũ vẫn đi nhánh dưới.
          if (classifyInboundOperation(m) !== baGroup) return false;
        } else if (m.operationType !== query.operationType) return false;
      }
      if (query.direction && m.direction !== query.direction) return false;
      if (normalizedQ) {
        const haystack = [
          m.documentNumber,
          m.sourceId,
          m.materialCode,
          m.materialName,
          m.lotCode,
          m.lotId,
          m.partnerCode,
          m.spctCode,
          m.projectCode,
          m.description,
          m.operationType,
        ]
          .filter(Boolean)
          .join(' ')
          .toLocaleLowerCase('vi');
        if (!haystack.includes(normalizedQ)) return false;
      }
      return true;
    });
    // UX nhật ký: mới nhất lên đầu để phiếu vừa xác nhận hiện ngay trang 1,
    // không phải lật tới trang cuối. `load()` vẫn giữ thứ tự tăng dần để
    // tính số dư thẻ kho/báo cáo nhất quán; ở đây chỉ đảo thứ tự hiển thị.
    const newestFirst = items.slice().reverse();
    return { ...period, ...this.page(newestFirst, query) };
  }

  async card(materialCode: string, query: InventoryQueryDto) {
    const { movements, ...period } = await this.load(query, materialCode);
    let opening = decimal();
    let inbound = decimal();
    let outbound = decimal();
    let balance = decimal();
    const rows = [];
    for (const m of movements) {
      balance = balance.plus(delta(m));
      if (query.from && m.documentDate < query.from) {
        opening = balance;
        continue;
      }
      if (m.direction === 'IN') inbound = inbound.plus(m.quantity);
      else outbound = outbound.plus(m.quantity);
      rows.push({ ...m, balance: balance.toFixed() });
    }
    return {
      ...period,
      materialCode,
      scope: query.projectCode ? 'PROJECT_MOVEMENTS' : 'STOCK',
      opening: opening.toFixed(),
      inbound: inbound.toFixed(),
      outbound: outbound.toFixed(),
      closing: balance.toFixed(),
      ...this.page(rows, query),
    };
  }

  async report(query: InventoryQueryDto) {
    const { movements, ...period } = await this.load(query);
    const groups = new Map<
      string,
      {
        materialCode: string;
        materialName: string;
        unit: string;
        warehouseCode: string;
        lotCode: string | null;
        lotId?: string | null;
        stockType: InventoryMovement['stockType'];
        opening: Decimal;
        inbound: Decimal;
        outbound: Decimal;
      }
    >();
    for (const m of movements) {
      const key = JSON.stringify([
        m.stockType,
        m.warehouseCode,
        m.materialCode,
        m.lotId ?? m.lotCode,
      ]);
      let g = groups.get(key);
      if (!g) {
        g = {
          materialCode: m.materialCode,
          materialName: m.materialName,
          unit: m.unit,
          warehouseCode: m.warehouseCode,
          lotCode: m.lotCode,
          lotId: m.lotId,
          stockType: m.stockType,
          opening: decimal(),
          inbound: decimal(),
          outbound: decimal(),
        };
        groups.set(key, g);
      }
      if (query.from && m.documentDate < query.from)
        g.opening = g.opening.plus(delta(m));
      else if (m.direction === 'IN') g.inbound = g.inbound.plus(m.quantity);
      else g.outbound = g.outbound.plus(m.quantity);
    }
    const items = [...groups.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, g]) => ({
        ...g,
        opening: g.opening.toFixed(),
        inbound: g.inbound.toFixed(),
        outbound: g.outbound.toFixed(),
        closing: g.opening.plus(g.inbound).minus(g.outbound).toFixed(),
      }));
    return {
      ...period,
      scope: query.projectCode ? 'PROJECT_MOVEMENTS' : 'STOCK',
      ...this.page(items, query),
    };
  }
}
