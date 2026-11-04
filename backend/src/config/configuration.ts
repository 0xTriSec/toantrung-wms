export function getJwtSecret(config: { get<T>(key: string): T | undefined }): string {
  const secret = config.get<string>('jwtSecret') || config.get<string>('JWT_SECRET') || process.env.JWT_SECRET || '';
  // Từ chối khóa mẫu trong mọi môi trường trừ test, tránh copy .env.example mà quên đổi
  const nodeEnv = process.env.NODE_ENV ?? '';
  if (nodeEnv !== 'test') {
    if (!secret || Buffer.byteLength(secret, 'utf8') < 32) {
      throw new Error('Thiếu JWT_SECRET hoặc ngắn hơn 32 byte. Hãy đặt JWT_SECRET tối thiểu 32 byte trong .env');
    }
    if (secret.startsWith('replace-with')) {
      throw new Error('JWT_SECRET đang dùng giá trị mẫu trong .env.example. Hãy sinh khóa ngẫu nhiên mới');
    }
  } else if (!secret) {
    return 'test-only-secret-12345678901234567890';
  }
  return secret;
}

export default () => ({
  port: parseInt(process.env.PORT ?? '3000', 10),
  databaseUrl: process.env.DATABASE_URL ?? '',
  jwtSecret: process.env.JWT_SECRET ?? '',
  jwtIssuer: process.env.JWT_ISSUER ?? 'toantrung-wms-auth',
  jwtAudience: process.env.JWT_AUDIENCE ?? 'toantrung-wms-fe',
  accessTokenTtlSeconds: parseInt(process.env.ACCESS_TOKEN_TTL_SECONDS ?? '900', 10),
  sessionTtlHours: parseInt(process.env.SESSION_TTL_HOURS ?? '8', 10),
  sessionCleanupRetentionDays: parseInt(process.env.SESSION_CLEANUP_RETENTION_DAYS ?? '30', 10),
  sessionCleanupIntervalMinutes: parseInt(process.env.SESSION_CLEANUP_INTERVAL_MINUTES ?? '60', 10),
  passwordMinLength: parseInt(process.env.PASSWORD_MIN_LENGTH ?? '10', 10),
  passwordMaxLength: parseInt(process.env.PASSWORD_MAX_LENGTH ?? '128', 10),
  loginMaxAttempts: parseInt(process.env.LOGIN_MAX_ATTEMPTS ?? '5', 10),
  loginWindowMinutes: parseInt(process.env.LOGIN_WINDOW_MINUTES ?? '15', 10),
  forgotPasswordMaxPerHour: parseInt(process.env.FORGOT_PASSWORD_MAX_PER_HOUR ?? '5', 10),
  loginUserMaxAttempts: parseInt(process.env.LOGIN_USER_MAX_ATTEMPTS ?? '20', 10),
  loginUserWindowMinutes: parseInt(process.env.LOGIN_USER_WINDOW_MINUTES ?? '15', 10),
  stepUpMaxAttempts: parseInt(process.env.STEP_UP_MAX_ATTEMPTS ?? '5', 10),
  tempPasswordTtlHours: parseInt(process.env.TEMP_PASSWORD_TTL_HOURS ?? '24', 10),
  refreshReuseGraceSeconds: parseInt(process.env.REFRESH_REUSE_GRACE_SECONDS ?? '10', 10),
  sensitiveRoles: (process.env.SENSITIVE_ROLES ?? 'GENERAL_ACCOUNTANT,DIRECTOR').split(',').map((s) => s.trim()).filter(Boolean),
  trustProxyHops: parseInt(process.env.TRUST_PROXY_HOPS ?? '1', 10),
  cookieSecure: (process.env.COOKIE_SECURE ?? (process.env.NODE_ENV === 'production' ? 'true' : 'false')) === 'true',
  // 2.5: Swagger chỉ bật khi đồng thời NODE_ENV=development VÀ SWAGGER_ENABLED=true.
  swaggerEnabled: process.env.NODE_ENV === 'development' && process.env.SWAGGER_ENABLED === 'true',
  seedDevAccounts: (process.env.SEED_DEV_ACCOUNTS ?? 'false') === 'true',
  frontendUrl: process.env.FRONTEND_URL ?? 'http://localhost:5173',
  seedAdminUsername: process.env.SEED_ADMIN_USERNAME ?? '',
  seedAdminPassword: process.env.SEED_ADMIN_PASSWORD ?? '',
});
