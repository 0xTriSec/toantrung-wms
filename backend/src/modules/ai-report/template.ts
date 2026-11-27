import { Decimal } from '@prisma/client/runtime/library';
const quantity = (value: string) => new Decimal(value);
/** GĐ AI-report optimize: diễn giải code-first 0 token (pure, dễ test).
 * Không gọi LLM, không bịa số. Chỉ diễn giải số đã tổng hợp.
 */
export interface PeriodGroupLike {
  materialCode: string;
  materialName?: string;
  warehouseCode: string;
  opening: string;
  inbound: string;
  outbound: string;
  closing: string;
}

export function fmtVn(n: number): string {
  return n.toLocaleString('vi-VN');
}

export function buildPeriodHighlights(
  groups: PeriodGroupLike[],
  period: { from: string; to: string },
): string[] {
  const highlights: string[] = [];
  highlights.push(`Kỳ ${period.from}..${period.to}: ${groups.length} dòng (kho × mã) có phát sinh.`);
  if (!groups.length) return highlights;
  const byInbound = [...groups].sort((a, b) => quantity(b.inbound).comparedTo(a.inbound));
  const byOutbound = [...groups].sort((a, b) => quantity(b.outbound).comparedTo(a.outbound));
  if (byInbound[0] && quantity(byInbound[0].inbound).gt(0)) {
    highlights.push(
      `Nhập nhiều nhất: ${byInbound[0].materialCode} (${byInbound[0].warehouseCode}) nhập ${byInbound[0].inbound}.`,
    );
  }
  if (byOutbound[0] && quantity(byOutbound[0].outbound).gt(0)) {
    highlights.push(
      `Xuất nhiều nhất: ${byOutbound[0].materialCode} (${byOutbound[0].warehouseCode}) xuất ${byOutbound[0].outbound}.`,
    );
  }
  const negative = groups.filter((g) => quantity(g.closing).lt(0));
  if (negative.length) {
    highlights.push(
      `Cảnh báo: ${negative.length} dòng tồn cuối âm, ví dụ ${negative[0].materialCode} (${negative[0].warehouseCode}) tồn ${negative[0].closing}.`,
    );
  } else {
    highlights.push('Không có dòng tồn cuối âm trong bảng dữ liệu.');
  }
  return highlights;
}

export function buildPeriodNarrative(
  groups: PeriodGroupLike[],
  period: { from: string; to: string },
): string {
  if (!groups.length) {
    return (
      `Đã kiểm tra số liệu kho thật (kỳ ${period.from}..${period.to}) từ bảng inventories / inventory_transactions: ` +
      `chưa có phát sinh nhập xuất tồn phù hợp trong kỳ này. ` +
      `Nếu đã có phiếu nhập/xuất đã duyệt, hãy kiểm tra lại kỳ, kho hoặc mã vật tư.`
    );
  }
  const lines = buildPeriodHighlights(groups, period);
  const byOutbound = [...groups].sort((a, b) => quantity(b.outbound).comparedTo(a.outbound)).slice(0, 5);
  const top = byOutbound
    .filter((g) => quantity(g.outbound).gt(0))
    .map((g) => `${g.materialCode} (${g.warehouseCode}) xuất ${g.outbound}`)
    .join('; ');
  return (
    `Đã kiểm tra số liệu kho thật kỳ ${period.from}..${period.to}: ` +
    `${groups.length} dòng phát sinh. ` +
    lines.slice(1).join(' ') +
    (top ? ` Top xuất: ${top}.` : '') +
    ` Công thức: Tồn cuối = Tồn đầu + Nhập − Xuất.`
  );
}

export interface RestockItemLike {
  materialCode: string;
  warehouseCode: string;
  closing: string;
  avgOutboundPerMonth: string;
  groupCode: string;
  threshold: string;
  shortage: string;
  status: string;
  actualCountDate?: string | null;
}

export function buildRestockHighlights(
  items: RestockItemLike[],
  monthsObserved: string,
): string[] {
  const below = items.filter((x) => x.status === 'Dưới ngưỡng' || x.status === 'HẾT HÀNG');
  const soon = items.filter((x) => x.status === 'Sắp chạm ngưỡng');
  const out: string[] = [];
  out.push(`Đã xét ${items.length} dòng (kho × mã), số tháng quan sát ${monthsObserved}.`);
  out.push(
    below.length
      ? `Cần nhập ngay ${below.length} mã, ví dụ ${below[0].materialCode} (${below[0].warehouseCode}) tồn ${below[0].closing} thiếu ${below[0].shortage}.`
      : 'Không có mã HẾT HÀNG / Dưới ngưỡng.',
  );
  out.push(soon.length ? `${soon.length} mã sắp chạm ngưỡng cần theo dõi.` : 'Không có mã sắp chạm ngưỡng.');
  return out;
}

export function buildRestockNarrative(
  items: RestockItemLike[],
  monthsObserved: string,
  window: { from: string | null; to: string },
): string {
  if (!items.length) {
    return (
      `Đã kiểm tra số liệu kho thật trong cửa sổ quan sát ${window.from ?? 'đầu'}..${window.to} ` +
      `(${monthsObserved} tháng): kỳ này không có mã nào dưới ngưỡng, kho an toàn.`
    );
  }
  return (
    `Đã xét ${items.length} dòng trong cửa sổ quan sát ${window.from ?? 'đầu'}..${window.to} ` +
    `(${monthsObserved} tháng quan sát). ` +
    buildRestockHighlights(items, monthsObserved).slice(1).join(' ') +
    ` Tháng dự phòng là giả định ban đầu, cần kế toán kho/giám đốc xác nhận (hàng nhập nước ngoài có thể cần > 1.5 tháng).`
  );
}
