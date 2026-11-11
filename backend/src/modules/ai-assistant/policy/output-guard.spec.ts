import { scrubOutput, questionPreview } from './output-guard';

describe('output-guard', () => {
  it('che email, bearer, api key, chuoi ket noi, duong dan', () => {
    const raw =
      'Lien he ketoankho@toantrung.com.vn voi Bearer abcdef123456, api-key: sk-12345678, ' +
      'postgres://user:pass@localhost:5432/db, C:\\secrets\\key.txt va /etc/passwd';
    const out = scrubOutput(raw);
    expect(out).not.toContain('ketoankho@toantrung.com.vn');
    expect(out).not.toContain('Bearer abcdef123456');
    expect(out).not.toContain('postgres://user');
    expect(out).not.toContain('C:\\secrets');
    expect(out).not.toContain('/etc/passwd');
    expect(out).toContain('[da-an');
  });

  it('rut gon cau hoi toi da 200 ky tu va che mau', () => {
    const q = 'a'.repeat(300) + ' test@mail.com';
    const p = questionPreview(q);
    expect(p.length).toBeLessThanOrEqual(200);
    expect(p).not.toContain('test@mail.com');
  });
});
