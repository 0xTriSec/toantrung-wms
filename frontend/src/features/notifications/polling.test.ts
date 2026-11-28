import { describe, it, expect } from 'vitest';
import { sameArray, sameRecords } from './polling';

/**
 * Bảo vệ cơ chế "chống rung giao diện".
 *
 * Gốc rễ của hiện tượng "màn hình dựt dựt": poll nền (10-15s) trả về mảng
 * MỚI mỗi lần (identity khác) dù nội dung y hệt -> `setState` vô điều kiện
 * -> React re-render toàn bộ cây component -> trình duyệt vẽ lại DOM -> giao
 * diện "dựt"/"nhảy".
 *
 * `sameRecords` là hàng rào: chỉ cho phép đẩy state mới khi nội dung thực
 * sự khác. Nếu hàm này sai -> toàn bộ fix mất tác dụng.
 */
describe('sameArray — so sánh theo tham chiếu', () => {
  it('cùng tham chiếu thì bằng nhau', () => {
    const a = [{ id: '1' }];
    expect(sameArray(a, a)).toBe(true);
  });

  it('mảng rỗng bằng nhau', () => {
    expect(sameArray([], [])).toBe(true);
  });

  it('object khác identity thì KHÔNG bằng nhau (đây là lý do cần sameRecords)', () => {
    expect(sameArray([{ id: '1' }], [{ id: '1' }])).toBe(false);
  });

  it('khác độ dài thì khác nhau', () => {
    expect(sameArray([{ id: '1' }], [{ id: '1' }, { id: '2' }])).toBe(false);
  });

  it('phần tử null/undefined được so sánh đúng', () => {
    expect(sameArray([null, undefined], [null, undefined])).toBe(true);
    expect(sameArray([null], [undefined])).toBe(false);
  });
});

describe('sameRecords — so sánh NỘI DUNG record phẳng', () => {
  it('cùng nội dung, identity khác -> BẰNG nhau (điểm mấu chốt của fix)', () => {
    expect(
      sameRecords(
        [{ id: '1', title: 'a', status: 'UNREAD' }],
        [{ id: '1', title: 'a', status: 'UNREAD' }],
      ),
    ).toBe(true);
  });

  it('khác giá trị một thuộc tính -> khác nhau', () => {
    expect(
      sameRecords(
        [{ id: '1', title: 'a' }],
        [{ id: '1', title: 'b' }],
      ),
    ).toBe(false);
  });

  it('khác id -> khác nhau', () => {
    expect(
      sameRecords([{ id: '1' }], [{ id: '2' }]),
    ).toBe(false);
  });

  it('khác độ dài -> khác nhau', () => {
    expect(sameRecords([{ id: '1' }], [{ id: '1' }, { id: '2' }])).toBe(false);
  });

  it('khác THỨ TỰ -> khác nhau (thứ tự có ý nghĩa)', () => {
    expect(
      sameRecords([{ id: '1' }, { id: '2' }], [{ id: '2' }, { id: '1' }]),
    ).toBe(false);
  });

  it('chỉ so sánh các khoá được chỉ định', () => {
    const a = [{ id: '1', title: 'a', ignored: 1 }];
    const b = [{ id: '1', title: 'a', ignored: 2 }];
    expect(sameRecords(a, b, ['id', 'title'])).toBe(true);
    expect(sameRecords(a, b)).toBe(false);
  });

  it('số khác kiểu vẫn khác nhau (không ép ép kiểu)', () => {
    expect(sameRecords([{ v: 1 }], [{ v: '1' }])).toBe(false);
  });

  it('mảng rỗng bằng nhau', () => {
    expect(sameRecords([], [])).toBe(true);
  });
});
