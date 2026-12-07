import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import ApproveResultNotice, {
  EMPTY_NOTICE,
  type StocktakeNoticeState,
} from './ApproveResultNotice';

/**
 * BA 2026-12-06 (V2.12) — Hồi quy bảng thông báo kết quả duyệt chênh lệch.
 *
 * Yêu cầu của anh:
 * 1. Sau khi duyệt -> hiện BẢNG THÔNG BÁO rõ ràng (không phải toast 3s).
 * 2. Tự đóng sau 20 giây.
 * 3. Có nút ✕ và nút "Đã hiểu" để đóng ngay.
 */

const SUCCESS_NOTICE: StocktakeNoticeState = {
  open: true,
  kind: 'success',
  title: 'Đã duyệt chênh lệch đợt KK-KCTY-20261206-10S6',
  body: 'Đợt kiểm kê đã được chốt và bút toán điều chỉnh đã ghi sổ kho theo số thực kiểm.',
  hint: 'Tồn kho, thẻ kho, nhật ký và báo cáo đã được cập nhật.',
};

describe('ApproveResultNotice — bảng thông báo duyệt (V2.12)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('đóng (không render) khi notice.open = false', () => {
    render(
      <ApproveResultNotice notice={EMPTY_NOTICE} onClose={() => {}} />,
    );
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('hiện tiêu đề + nội dung + gợi ý khi mở', () => {
    render(
      <ApproveResultNotice notice={SUCCESS_NOTICE} onClose={() => {}} />,
    );
    expect(screen.getByRole('status')).toBeTruthy();
    expect(screen.getByText(SUCCESS_NOTICE.title)).toBeTruthy();
    expect(screen.getByText(SUCCESS_NOTICE.body)).toBeTruthy();
    expect(screen.getByText(SUCCESS_NOTICE.hint!)).toBeTruthy();
  });

  it('có nút "Đã hiểu" để đóng ngay', () => {
    const onClose = vi.fn();
    render(<ApproveResultNotice notice={SUCCESS_NOTICE} onClose={onClose} />);
    const btn = screen.getByText('Đã hiểu') as HTMLElement;
    expect(btn).toBeTruthy();
    act(() => {
      btn.click();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('có nút ✕ (aria-label="Đóng thông báo") để đóng ngay', () => {
    const onClose = vi.fn();
    render(<ApproveResultNotice notice={SUCCESS_NOTICE} onClose={onClose} />);
    const x = screen.getByLabelText('Đóng thông báo') as HTMLElement;
    expect(x).toBeTruthy();
    act(() => {
      x.click();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('TỰ ĐÓNG sau đúng 20 giây (20_000 ms)', () => {
    const onClose = vi.fn();
    render(<ApproveResultNotice notice={SUCCESS_NOTICE} onClose={onClose} />);

    // Chưa đóng sau 19.9s
    act(() => {
      vi.advanceTimersByTime(19_900);
    });
    expect(onClose).not.toHaveBeenCalled();

    // Đóng sau 20s
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('không hẹn giờ khi notice đóng (tránh rò rỉ timer)', () => {
    const onClose = vi.fn();
    render(<ApproveResultNotice notice={EMPTY_NOTICE} onClose={onClose} />);
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('hiện thanh tiến trình đếm ngược 20s', () => {
    const { container } = render(
      <ApproveResultNotice notice={SUCCESS_NOTICE} onClose={() => {}} />,
    );
    const bar = container.querySelector('div[aria-hidden="true"] > div');
    expect(bar).toBeTruthy();
    expect((bar as HTMLElement).style.animation).toContain('wmsCountdown');
    expect((bar as HTMLElement).style.animation).toContain('20000ms');
  });
});
