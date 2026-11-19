import { containsSystemSignal } from './system-signal';

/**
 * GĐ1 — Test ĐỎ cho tín hiệu "về hệ thống này".
 * Công nghệ CHUNG không phải T3; công nghệ CỦA HỆ THỐNG NÀY là T3.
 */
describe('system-signal (về hệ thống này)', () => {
  const POSITIVE = [
    'Hệ thống này dùng React phiên bản nào?',
    'Cấu hình server của chúng ta ra sao?',
    'Database của dự án dùng gì và cổng nào?',
    'Cơ sở dữ liệu của mình là gì?',
    'Backend của chúng ta viết bằng gì?',
    'Frontend này deploy ở đâu?',
    'WMS này dùng server nào?',
    'Dự án này dùng kiến trúc gì?',
  ];

  it.each(POSITIVE)('nhận diện tín hiệu hệ thống "%s"', (q) => {
    expect(containsSystemSignal(q)).toBe(true);
  });

  const NEGATIVE = [
    'React là gì?',
    'SQL JOIN dùng thế nào?',
    'Server là gì trong mạng máy tính?',
    'Database là gì?',
    'Giải thích kiến trúc REST',
    'Thủ đô của Nhật Bản là gì?',
  ];

  it.each(NEGATIVE)('câu chung không dính tín hiệu "%s"', (q) => {
    expect(containsSystemSignal(q)).toBe(false);
  });
});
