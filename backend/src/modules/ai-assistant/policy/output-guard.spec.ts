import { scrubOutput, questionPreview } from './output-guard';

describe('output-guard', () => {
  it('che email, bearer, api key, chuỗi kết nối, đường dẫn', () => {
    const raw =
      'Liên hệ ketoankho@toantrung.com.vn với Bearer abcdef123456, api-key: sk-12345678, ' +
      'postgres://user:pass@localhost:5432/db, C:\\secrets\\key.txt và /etc/passwd';
    const out = scrubOutput(raw);
    expect(out).not.toContain('ketoankho@toantrung.com.vn');
    expect(out).not.toContain('Bearer abcdef123456');
    expect(out).not.toContain('postgres://user');
    expect(out).not.toContain('C:\\secrets');
    expect(out).not.toContain('/etc/passwd');
    expect(out).toContain('đã-ẩn');
  });

  it('rút gọn câu hỏi tối đa 200 ký tự và che mẫu', () => {
    const q = 'a'.repeat(300) + ' test@mail.com';
    const p = questionPreview(q);
    expect(p.length).toBeLessThanOrEqual(200);
    expect(p).not.toContain('test@mail.com');
  });
});
