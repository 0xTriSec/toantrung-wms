import { validateEnvironment } from './configuration';

const validEnvironment = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://tester:secret@localhost:5432/wms_test',
  JWT_SECRET: 'local-test-secret-that-is-at-least-32-bytes-long',
};

describe('validateEnvironment', () => {
  it('normalizes valid values and applies safe development defaults', () => {
    expect(validateEnvironment(validEnvironment)).toEqual(
      expect.objectContaining({
        NODE_ENV: 'test',
        PORT: 3000,
        DATABASE_URL: validEnvironment.DATABASE_URL,
        JWT_SECRET: validEnvironment.JWT_SECRET,
        FRONTEND_URL: 'http://localhost:5173',
        SWAGGER_ENABLED: true,
      }),
    );
  });

  it('rejects missing or malformed required connection settings', () => {
    expect(() =>
      validateEnvironment({ ...validEnvironment, DATABASE_URL: '' }),
    ).toThrow('DATABASE_URL');
    expect(() =>
      validateEnvironment({
        ...validEnvironment,
        DATABASE_URL: 'https://example.test',
      }),
    ).toThrow('postgres');
    expect(() =>
      validateEnvironment({ ...validEnvironment, JWT_SECRET: 'too-short' }),
    ).toThrow('32 bytes');
    expect(() =>
      validateEnvironment({ ...validEnvironment, PORT: '70000' }),
    ).toThrow('PORT');
  });

  it('rejects invalid Auth limits and frontend origins', () => {
    expect(() =>
      validateEnvironment({ ...validEnvironment, LOGIN_MAX_ATTEMPTS: '0' }),
    ).toThrow('LOGIN_MAX_ATTEMPTS');
    expect(() =>
      validateEnvironment({
        ...validEnvironment,
        FRONTEND_URL: 'https://example.test/path',
      }),
    ).toThrow('bare http(s) origins');
  });

  it('parses multiple frontend origins and controls Swagger in production', () => {
    expect(
      validateEnvironment({
        ...validEnvironment,
        FRONTEND_URL: 'http://localhost:5173,https://wms.example.test',
        SWAGGER_ENABLED: 'false',
      }).FRONTEND_URL,
    ).toBe('http://localhost:5173,https://wms.example.test');
    expect(
      validateEnvironment({ ...validEnvironment, NODE_ENV: 'production' })
        .SWAGGER_ENABLED,
    ).toBe(false);
    expect(() =>
      validateEnvironment({
        ...validEnvironment,
        NODE_ENV: 'production',
        SWAGGER_ENABLED: 'true',
      }),
    ).toThrow('cannot be true in production');
    expect(() =>
      validateEnvironment({ ...validEnvironment, SWAGGER_ENABLED: 'yes' }),
    ).toThrow('SWAGGER_ENABLED');
  });
});
