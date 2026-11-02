export function getJwtSecret(config: { get<T>(key: string): T | undefined }): string {
  const secret = config.get<string>('jwtSecret') || config.get<string>('JWT_SECRET') || process.env.JWT_SECRET || '';
  if (!secret || Buffer.byteLength(secret, 'utf8') < 32) {
    throw new Error('Thiếu JWT_SECRET hoặc ngắn hơn 32 byte. Hãy đặt JWT_SECRET tối thiểu 32 byte trong .env');
  }
  return secret;
}

export default () => ({
  port: parseInt(process.env.PORT ?? '3000', 10),
  databaseUrl: process.env.DATABASE_URL ?? '',
  jwtSecret: process.env.JWT_SECRET ?? '',
  accessTokenTtlSeconds: parseInt(process.env.ACCESS_TOKEN_TTL_SECONDS ?? '900', 10),
  sessionTtlHours: parseInt(process.env.SESSION_TTL_HOURS ?? '8', 10),
  passwordMinLength: parseInt(process.env.PASSWORD_MIN_LENGTH ?? '10', 10),
  loginMaxAttempts: parseInt(process.env.LOGIN_MAX_ATTEMPTS ?? '5', 10),
  loginWindowMinutes: parseInt(process.env.LOGIN_WINDOW_MINUTES ?? '15', 10),
  forgotPasswordMaxPerHour: parseInt(process.env.FORGOT_PASSWORD_MAX_PER_HOUR ?? '5', 10),
  frontendUrl: process.env.FRONTEND_URL ?? 'http://localhost:5173',
  seedAdminUsername: process.env.SEED_ADMIN_USERNAME ?? '',
  seedAdminPassword: process.env.SEED_ADMIN_PASSWORD ?? '',
});
