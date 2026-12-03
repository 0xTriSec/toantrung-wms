import {
  BadRequestException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Decimal } from '@prisma/client/runtime/library';
import {
  INVENTORY_QUERY_SOURCE,
  InventoryMovement,
  InventoryQuerySource,
  InventoryScope,
} from './inventory-query.ports';
import {
  InventoryQueryDto,
  JournalQueryDto,
  StockReportQueryDto,
} from './inventory-query.dto';
import {
  classifyInboundOperation,
  parseInboundOperationGroup,
} from './inbound-operation-group';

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
      materialGroup: query.materialGroup,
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
    // không phải lật tới trang cuối. Đây chỉ là thứ tự hiển thị; tổng kỳ
    // độc lập thứ tự và chưa trả số dư từng dòng khi Core chưa có posting order.
    const newestFirst = items.slice().reverse();
    return { ...period, ...this.page(newestFirst, query) };
  }

  async card(materialCode: string, query: InventoryQueryDto) {
    const { movements, ...period } = await this.load(query, materialCode);
    let opening = decimal();
    let inbound = decimal();
    let outbound = decimal();
    const rows = [];
    for (const m of movements) {
      if (query.from && m.documentDate < query.from) {
        opening = opening.plus(delta(m));
        continue;
      }
      if (m.direction === 'IN') inbound = inbound.plus(m.quantity);
      else outbound = outbound.plus(m.quantity);
      // A display rank is not evidence of successful posting chronology.
      // Do not expose a fabricated per-movement balance, even for one-row pages.
      rows.push({ ...m, balance: null });
    }
    return {
      ...period,
      materialCode,
      scope: query.projectCode ? 'PROJECT_MOVEMENTS' : 'STOCK',
      opening: opening.toFixed(),
      inbound: inbound.toFixed(),
      outbound: outbound.toFixed(),
      closing: opening.plus(inbound).minus(outbound).toFixed(),
      runningBalanceStatus: 'UNAVAILABLE_PENDING_POSTING_ORDER' as const,
      orderStatus: 'DISPLAY_ONLY' as const,
      ...this.page(rows, query),
    };
  }

  async reportRows(query: StockReportQueryDto) {
    const { movements, ...period } = await this.load(query);
    const groups = new Map<
      string,
      {
        materialCode: string;
        materialName: string;
        materialGroup: string | null;
        originalCode?: string;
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
        m.unit,
        m.materialGroup ?? null,
      ]);
      let g = groups.get(key);
      if (!g) {
        g = {
          materialCode: m.materialCode,
          materialName: m.materialName,
          materialGroup: m.materialGroup ?? null,
          originalCode: m.originalCode,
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
    let items = [...groups.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, g]) => ({
        ...g,
        opening: g.opening.toFixed(),
        inbound: g.inbound.toFixed(),
        outbound: g.outbound.toFixed(),
        closing: g.opening.plus(g.inbound).minus(g.outbound).toFixed(),
      }));
    if (query.groupOriginal) {
      const grouped = new Map<
        string,
        (typeof items)[number] & { details: typeof items }
      >();
      for (const item of items) {
        if (!item.originalCode)
          throw new ServiceUnavailableException({
            statusCode: 503,
            code: 'INVENTORY_ORIGINAL_CODES_UNAVAILABLE',
            message:
              'Configure approved originalCodes in INVENTORY_QUERY_POLICY before grouping original material codes',
          });
        const key = JSON.stringify([
          item.stockType,
          item.warehouseCode,
          item.materialGroup,
          item.unit,
          item.originalCode,
        ]);
        const previous = grouped.get(key);
        if (!previous)
          grouped.set(key, {
            ...item,
            materialCode: item.originalCode,
            lotId: null,
            lotCode: null,
            details: [item],
          });
        else {
          previous.details.push(item);
          for (const field of ['opening', 'inbound', 'outbound'] as const)
            previous[field] = decimal(previous[field])
              .plus(item[field])
              .toFixed();
          previous.closing = decimal(previous.opening)
            .plus(previous.inbound)
            .minus(previous.outbound)
            .toFixed();
        }
      }
      items = [...grouped.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([, row]) => row);
    }
    return {
      ...period,
      // Count on the full result, independently of the requested page.
      negativeCount: items.filter((item) => decimal(item.closing).isNegative())
        .length,
      scope: query.projectCode ? 'PROJECT_MOVEMENTS' : 'STOCK',
      items,
    };
  }

  async report(query: StockReportQueryDto) {
    const { items, ...metadata } = await this.reportRows(query);
    return { ...metadata, ...this.page(items, query) };
  }
}
