export function getJwtSecret(config: {
  get<T>(key: string): T | undefined;
}): string {
  const secret =
    config.get<string>('jwtSecret') ||
    config.get<string>('JWT_SECRET') ||
    process.env.JWT_SECRET ||
    '';
  if (!secret || Buffer.byteLength(secret, 'utf8') < 32) {
    throw new Error(
      'Thiếu JWT_SECRET hoặc ngắn hơn 32 byte. Hãy đặt JWT_SECRET tối thiểu 32 byte trong .env',
    );
  }
  return secret;
}

const positiveIntegerVariables = [
  ['ACCESS_TOKEN_TTL_SECONDS', 900],
  ['SESSION_TTL_HOURS', 8],
  ['PASSWORD_MIN_LENGTH', 10],
  ['LOGIN_MAX_ATTEMPTS', 5],
  ['LOGIN_WINDOW_MINUTES', 15],
  ['FORGOT_PASSWORD_MAX_PER_HOUR', 5],
] as const;

export function validateEnvironment(
  raw: Record<string, unknown>,
): Record<string, unknown> {
  const nodeEnv = String(raw.NODE_ENV ?? 'development');
  if (!['development', 'test', 'production'].includes(nodeEnv)) {
    throw new Error('NODE_ENV must be development, test, or production');
  }

  const port = Number(raw.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535');
  }

  const databaseUrl = String(raw.DATABASE_URL ?? '');
  let parsedDatabaseUrl: URL;
  try {
    parsedDatabaseUrl = new URL(databaseUrl);
  } catch {
    throw new Error('DATABASE_URL must be a valid PostgreSQL connection URL');
  }
  if (!['postgres:', 'postgresql:'].includes(parsedDatabaseUrl.protocol)) {
    throw new Error(
      'DATABASE_URL must use the postgres or postgresql protocol',
    );
  }

  const jwtSecret = String(raw.JWT_SECRET ?? '');
  if (Buffer.byteLength(jwtSecret, 'utf8') < 32) {
    throw new Error('JWT_SECRET must contain at least 32 bytes');
  }

  for (const [name, fallback] of positiveIntegerVariables) {
    const value = Number(raw[name] ?? fallback);
    if (!Number.isSafeInteger(value) || value < 1) {
      throw new Error(`${name} must be a positive integer`);
    }
  }

  const frontendUrl = String(raw.FRONTEND_URL ?? 'http://localhost:5173');
  const origins = frontendUrl
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  if (origins.length === 0)
    throw new Error('FRONTEND_URL must contain at least one origin');
  for (const origin of origins) {
    let parsedOrigin: URL;
    try {
      parsedOrigin = new URL(origin);
    } catch {
      throw new Error(
        'FRONTEND_URL must contain comma-separated http(s) origins',
      );
    }
    if (
      !['http:', 'https:'].includes(parsedOrigin.protocol) ||
      parsedOrigin.origin !== origin
    ) {
      throw new Error('FRONTEND_URL entries must be bare http(s) origins');
    }
  }

  const swaggerValue =
    raw.SWAGGER_ENABLED === undefined
      ? nodeEnv !== 'production'
      : String(raw.SWAGGER_ENABLED) === 'true'
        ? true
        : String(raw.SWAGGER_ENABLED) === 'false'
          ? false
          : undefined;
  if (swaggerValue === undefined)
    throw new Error('SWAGGER_ENABLED must be "true" or "false"');
  if (nodeEnv === 'production' && swaggerValue) {
    throw new Error('SWAGGER_ENABLED cannot be true in production');
  }

  return {
    ...raw,
    NODE_ENV: nodeEnv,
    PORT: port,
    DATABASE_URL: databaseUrl,
    JWT_SECRET: jwtSecret,
    FRONTEND_URL: origins.join(','),
    SWAGGER_ENABLED: swaggerValue,
  };
}

const configuration = () => ({
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: parseInt(process.env.PORT ?? '3000', 10),
  databaseUrl: process.env.DATABASE_URL ?? '',
  jwtSecret: process.env.JWT_SECRET ?? '',
  accessTokenTtlSeconds: parseInt(
    process.env.ACCESS_TOKEN_TTL_SECONDS ?? '900',
    10,
  ),
  sessionTtlHours: parseInt(process.env.SESSION_TTL_HOURS ?? '8', 10),
  passwordMinLength: parseInt(process.env.PASSWORD_MIN_LENGTH ?? '10', 10),
  loginMaxAttempts: parseInt(process.env.LOGIN_MAX_ATTEMPTS ?? '5', 10),
  loginWindowMinutes: parseInt(process.env.LOGIN_WINDOW_MINUTES ?? '15', 10),
  forgotPasswordMaxPerHour: parseInt(
    process.env.FORGOT_PASSWORD_MAX_PER_HOUR ?? '5',
    10,
  ),
  frontendUrl: process.env.FRONTEND_URL ?? 'http://localhost:5173',
  swaggerEnabled:
    process.env.SWAGGER_ENABLED === undefined
      ? process.env.NODE_ENV !== 'production'
      : process.env.SWAGGER_ENABLED === 'true',
  seedAdminUsername: process.env.SEED_ADMIN_USERNAME ?? '',
  seedAdminPassword: process.env.SEED_ADMIN_PASSWORD ?? '',
});

export default configuration;
