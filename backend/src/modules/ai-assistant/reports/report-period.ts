/** GĐ3: chuẩn hóa kỳ báo cáo ngày/tuần/tháng theo giờ Việt Nam. Tất cả YYYY-MM-DD. */

function toVnDate(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(d);
}

function parseDay(s: string): Date {
  return new Date(`${s}T00:00:00+07:00`);
}

function fmtDay(d: Date): string {
  return toVnDate(d);
}

export type ReportType = 'daily' | 'weekly' | 'monthly' | 'custom';

export interface ResolvedPeriod {
  type: ReportType;
  from: string;
  to: string;
}

export function todayVn(): string {
  return toVnDate(new Date());
}

/** Thứ 2..Chủ nhật của tuần chứa `anchor` (giờ VN). */
export function weekRangeOf(anchor: string): { from: string; to: string } {
  const d = parseDay(anchor);
  // parseDay la 00:00+07:00 == 17:00 UTC hom truoc, nen getUTCDay lech 1 ngay.
  // Cong 1 de ra dow theo gio VN: 0=Chu nhat..6=Thu 7.
  const dow = (d.getUTCDay() + 1) % 7;
  const back = (dow + 6) % 7; // so ngay lui ve Thu 2
  const monday = new Date(d.getTime() - back * 86400000);
  const sunday = new Date(monday.getTime() + 6 * 86400000);
  return { from: fmtDay(monday), to: fmtDay(sunday) };
}

export function monthRangeOf(anchor: string): { from: string; to: string } {
  const [y, m] = anchor.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const pad = (n: number) => String(n).padStart(2, '0');
  return { from: `${y}-${pad(m)}-01`, to: `${y}-${pad(m)}-${pad(last)}` };
}

export function resolveReportPeriod(input: {
  type?: string;
  from?: string;
  to?: string;
  today?: string;
}): ResolvedPeriod {
  const type = (input.type ?? 'custom') as ReportType;
  const today = input.today ?? todayVn();
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  const from = input.from?.trim() || undefined;
  const to = input.to?.trim() || undefined;
  if (from && !iso.test(from)) throw Object.assign(new Error('from không đúng định dạng YYYY-MM-DD'), { status: 400, code: 'VALIDATION_ERROR' });
  if (to && !iso.test(to)) throw Object.assign(new Error('to không đúng định dạng YYYY-MM-DD'), { status: 400, code: 'VALIDATION_ERROR' });

  switch (type) {
    case 'daily': {
      const day = from ?? to ?? today;
      return { type, from: day, to: day };
    }
    case 'weekly': {
      if (from && to) {
        if (from > to) throw Object.assign(new Error('from phải nhỏ hơn hoặc bằng to'), { status: 400, code: 'VALIDATION_ERROR' });
        return { type, from, to };
      }
      const r = weekRangeOf(to ?? from ?? today);
      return { type, from: r.from, to: r.to };
    }
    case 'monthly': {
      if (from && to) {
        if (from > to) throw Object.assign(new Error('from phải nhỏ hơn hoặc bằng to'), { status: 400, code: 'VALIDATION_ERROR' });
        return { type, from, to };
      }
      const r = monthRangeOf(to ?? from ?? today);
      return { type, from: r.from, to: r.to };
    }
    case 'custom':
    default: {
      if (!from || !to) throw Object.assign(new Error('Báo cáo tuỳ chỉnh cần from và to (YYYY-MM-DD)'), { status: 400, code: 'VALIDATION_ERROR' });
      if (from > to) throw Object.assign(new Error('from phải nhỏ hơn hoặc bằng to'), { status: 400, code: 'VALIDATION_ERROR' });
      return { type: 'custom', from, to };
    }
  }
}
