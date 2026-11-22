/** GĐ AI-report optimize: cửa sổ quan sát độc lập với bộ lọc tab 1.
 * Mặc định từ 01/01 năm hiện tại đến hôm nay; nếu cửa sổ < 60 ngày thì dùng 90 ngày gần nhất.
 * monthsObserved = (số ngày + 1 ... ) / 30.4375, làm tròn 2 số, tối thiểu 1.
 * Pure function, dễ test, không đụng DB.
 */
export const DAYS_PER_MONTH = 30.4375;
export const MIN_OBSERVATION_DAYS = 60;
export const FALLBACK_OBSERVATION_DAYS = 90;

function toVnDate(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(d);
}

export function todayVn(): string {
  return toVnDate(new Date());
}

export interface ObservationWindow {
  from: string;
  to: string;
  days: number;
  monthsObserved: number;
}

export function monthsForDays(days: number): number {
  const m = days / DAYS_PER_MONTH;
  return Math.max(1, Math.round(m * 100) / 100);
}

export function resolveObservationWindow(todayStr?: string): ObservationWindow {
  const to = todayStr ?? todayVn();
  const year = Number(to.slice(0, 4));
  let from = `${year}-01-01`;
  if (from > to) from = to;
  const start = new Date(`${from}T00:00:00+07:00`).getTime();
  const end = new Date(`${to}T00:00:00+07:00`).getTime();
  let days = Math.round((end - start) / 86400000) + 1;
  if (!Number.isFinite(days) || days <= 0) {
    return { from: to, to, days: 1, monthsObserved: 1 };
  }
  if (days < MIN_OBSERVATION_DAYS) {
    const fromDate = new Date(end - (FALLBACK_OBSERVATION_DAYS - 1) * 86400000);
    from = toVnDate(fromDate);
    days = FALLBACK_OBSERVATION_DAYS;
  }
  return { from, to, days, monthsObserved: monthsForDays(days) };
}
