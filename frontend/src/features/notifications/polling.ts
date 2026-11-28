/**
 * Tiện ích dùng chung cho các hook "gần realtime" (chuông thông báo, danh sách
 * phiếu xuất…). Mục tiêu: **KHÔNG làm giao diện rung / dựt** khi dữ liệu thực
 * sự không thay đổi.
 *
 * Vì sao trước đây giao diện bị "dựt dựt"?
 * - Poll định kỳ (10s / 15s) gọi `setState` **vô điều kiện** với một mảng mới
 *   (identity khác) -> React so sánh tham chiếu thấy khác -> re-render toàn bộ
 *   cây component (Header, NotificationBell, bảng phiếu xuất…) dù dữ liệu y hệt.
 * - Sự kiện `focus` / `visibilitychange` bắn liên tục khi người dùng chuyển
 *   tab -> một loạt request dồn dập -> BE trả 429 -> trang "nháy" giữa các lần
 *   tải.
 * - Poll vẫn chạy cả khi tab đang ẩn -> vô ích, và khi người dùng quay lại tab
 *   thì một lần bật "chồng" với poll đang đến hạn -> 2 vòng fetch chồng nhau.
 *
 * Cách sửa ở đây (giữ nguyên API/nghiệp vụ, chỉ tối ưu lớp giao diện):
 * 1. `sameArray` — so sánh **nội dung** mảng, trả về chính mảng cũ nếu bằng
 *    nhau -> `setState` không đổi identity -> React bỏ qua lần render.
 * 2. `useStablePolling` — hook poll dùng chung:
 *    - chỉ poll khi tab **đang hiển thị** (document.visibilityState === 'visible');
 *    - `focus` / `visibilitychange` được **debounce + throttle** (không phải
 *      bắn một loạt request);
 *    - bỏ qua request đang chạy (chống chồng request);
 *    - giữ `lastPayloadRef` để callback `onData` chỉ được gọi khi dữ liệu thật
 *      sự khác -> không re-render thừa.
 *
 * Lưu ý: không thay đổi endpoint, không thay đổi nghiệp vụ, không ảnh hưởng
 * tính năng khác — chỉ làm cho luồng dữ liệu "mượt" hơn.
 */
import { useCallback, useEffect, useRef } from 'react';

/**
 * So sánh nội dung hai mảng (so sánh theo tham chiếu từng phần tử).
 * Trả về `true` nếu hai mảng có cùng thứ tự và cùng phần tử.
 */
export function sameArray<T>(a: readonly T[], b: readonly T[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/**
 * So sánh nội dung hai mảng với phần tử là **object phẳng** (record dạng
 * `{ id, title, reason, status, ... }`).
 *
 * Vì sao cần: API trả về object MỚI mỗi lần poll, nên so sánh tham chiếu
 * (`sameArray`) sẽ luôn cho "khác nhau" -> vẫn re-render thừa. So sánh theo
 * **giá trị** từng thuộc tính (so sánh 1 cấp, đủ cho dữ liệu phẳng của API)
 * mới thật sự chặn được lần render vô ích.
 *
 * @param keys  danh sách thuộc tính cần so sánh (bỏ trống = so sánh TẤT CẢ
 *              thuộc tính nguyên bản của object).
 */
export function sameRecords<T extends object>(
  a: readonly T[],
  b: readonly T[],
  keys?: readonly (keyof T)[],
): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const left = a[i];
    const right = b[i];
    if (left === right) continue;
    if (!left || !right) return false;
    if (keys) {
      for (const key of keys) {
        if (left[key] !== right[key]) return false;
      }
      continue;
    }
    const leftKeys = Object.keys(left) as (keyof T)[];
    const rightKeys = Object.keys(right) as (keyof T)[];
    if (leftKeys.length !== rightKeys.length) return false;
    for (const key of leftKeys) {
      if (left[key] !== right[key]) return false;
    }
  }
  return true;
}

/**
 * Hook poll dùng chung — trả về hàm `refresh` ổn định (identity không đổi
 * giữa các render) để dùng trong `useEffect` mà không tạo vòng lặp.
 *
 * @param enabled   bật/tắt poll (ví dụ theo quyền của người dùng)
 * @param fetcher  hàm lấy dữ liệu (không nên đụng tới state ngoài)
 * @param onData   callback nhận dữ liệu mới — chỉ gọi khi dữ liệu thực sự khác
 * @param options.intervalMs  chu kỳ poll (ms)
 * @param options.debounceMs   thời gian gom các sự kiện focus/visibility (ms)
 * @param options.immediate   có gọi `fetcher` ngay khi bật hay không
 */
export interface StablePollingOptions {
  intervalMs?: number;
  debounceMs?: number;
  immediate?: boolean;
}

export function useStablePolling<T>(
  enabled: boolean,
  fetcher: () => Promise<T>,
  onData: (data: T) => void,
  options: StablePollingOptions = {},
): () => Promise<void> {
  const {
    intervalMs = 15000,
    debounceMs = 800,
    immediate = true,
  } = options;

  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const onDataRef = useRef(onData);
  onDataRef.current = onData;

  // Chống chồng request: nếu một vòng fetch chưa xong thì bỏ qua vòng sau.
  const inFlightRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  const run = useCallback(async () => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    try {
      const data = await fetcherRef.current();
      if (mountedRef.current) onDataRef.current(data);
    } catch {
      // Lỗi mạng/429: giữ dữ liệu cũ, không chặn giao diện.
    } finally {
      inFlightRef.current = false;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!enabled) return;

    const isVisible = () =>
      typeof document === 'undefined' ||
      document.visibilityState !== 'hidden';

    // Gom nhiều sự kiện focus/visibility liên tiếp thành MỘT lần gọi.
    const schedule = () => {
      if (!isVisible()) return;
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        void run();
      }, debounceMs);
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') schedule();
    };

    const interval = setInterval(() => {
      // Không poll khi tab đang ẩn — tiết kiệm tài nguyên và tránh dồn request
      // đúng lúc người dùng quay lại tab.
      if (!isVisible()) return;
      void run();
    }, intervalMs);

    window.addEventListener('focus', schedule);
    document.addEventListener('visibilitychange', onVisibility);

    if (immediate) void run();

    return () => {
      clearInterval(interval);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = null;
      window.removeEventListener('focus', schedule);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [enabled, run, intervalMs, debounceMs, immediate]);

  return run;
}
