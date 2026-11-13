import { validateEnvironment } from './configuration';

describe('validateEnvironment cho AI (GĐ1-A)', () => {
  const base = { NODE_ENV: 'test', DATABASE_URL: 'postgresql://u:p@localhost:5432/db' };

  it('mac dinh mock khong can khoa', () => {
    expect(() => validateEnvironment({ ...base })).not.toThrow();
  });

  it('AI_PROVIDER sai thi bao loi', () => {
    expect(() => validateEnvironment({ ...base, AI_PROVIDER: 'openai' })).toThrow('AI_PROVIDER');
  });

  it('bat gemini nhung thieu khoa thi bao loi ro rang', () => {
    expect(() =>
      validateEnvironment({ ...base, AI_ENABLED: 'true', AI_PROVIDER: 'gemini' }),
    ).toThrow('GEMINI_API_KEY is required');
  });

  it('khoa mau bi tu choi', () => {
    expect(() =>
      validateEnvironment({ ...base, AI_ENABLED: 'true', AI_PROVIDER: 'gemini', GEMINI_API_KEY: 'replace-with-key' }),
    ).toThrow('GEMINI_API_KEY');
  });

  it('AI_ENABLED phai la boolean chuoi', () => {
    expect(() => validateEnvironment({ ...base, AI_ENABLED: 'yes' })).toThrow('AI_ENABLED');
  });
});
