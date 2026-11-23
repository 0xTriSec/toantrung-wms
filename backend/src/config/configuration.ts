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

const INTEGER_SETTINGS: Record<string, { min: number; max: number }> = {
  PORT: { min: 1, max: 65535 },
  AI_REQUEST_TIMEOUT_MS: { min: 1000, max: 120000 },
  AI_MAX_QUESTION_CHARS: { min: 100, max: 20000 },
  AI_MAX_OUTPUT_TOKENS: { min: 64, max: 8192 },
  AI_DAILY_LIMIT_PER_USER: { min: 1, max: 10000 },
  AI_DAILY_TOKEN_BUDGET: { min: 1000, max: 100000000 },
  AI_GENERAL_QA_MAX_QUESTION_CHARS: { min: 100, max: 20000 },
  AI_GENERAL_QA_MAX_OUTPUT_TOKENS: { min: 64, max: 4096 },
  AI_GENERAL_QA_DAILY_LIMIT_PER_USER: { min: 1, max: 10000 },
  AI_GENERAL_QA_DAILY_TOKEN_BUDGET: { min: 1000, max: 100000000 },
  ACCESS_TOKEN_TTL_SECONDS: { min: 1, max: 86400 },
  SESSION_TTL_HOURS: { min: 1, max: 720 },
  SESSION_CLEANUP_RETENTION_DAYS: { min: 1, max: 3650 },
  SESSION_CLEANUP_INTERVAL_MINUTES: { min: 1, max: 10080 },
  PASSWORD_MIN_LENGTH: { min: 8, max: 128 },
  PASSWORD_MAX_LENGTH: { min: 8, max: 128 },
  LOGIN_MAX_ATTEMPTS: { min: 1, max: 1000 },
  LOGIN_WINDOW_MINUTES: { min: 1, max: 10080 },
  FORGOT_PASSWORD_MAX_PER_HOUR: { min: 1, max: 1000 },
  LOGIN_USER_MAX_ATTEMPTS: { min: 1, max: 10000 },
  LOGIN_USER_WINDOW_MINUTES: { min: 1, max: 10080 },
  STEP_UP_MAX_ATTEMPTS: { min: 1, max: 1000 },
  TEMP_PASSWORD_TTL_HOURS: { min: 1, max: 720 },
  REFRESH_REUSE_GRACE_SECONDS: { min: 0, max: 300 },
  TRUST_PROXY_HOPS: { min: 0, max: 10 },
};

const BOOLEAN_SETTINGS = ['COOKIE_SECURE', 'SWAGGER_ENABLED', 'SEED_DEV_ACCOUNTS', 'AI_ENABLED', 'AI_GENERAL_QA_ENABLED'] as const;

/** Validate the raw environment before ConfigService exposes parsed settings. */
export function validateEnvironment<T extends Record<string, unknown>>(env: T): T {
  const errors: string[] = [];
  const nodeEnv = String(env.NODE_ENV ?? 'development');
  if (!['development', 'test', 'staging', 'production'].includes(nodeEnv)) {
    errors.push('NODE_ENV must be development, test, staging, or production');
  }

  const databaseUrl = String(env.DATABASE_URL ?? '').trim();
  if (nodeEnv !== 'test' && !databaseUrl) errors.push('DATABASE_URL is required');
  for (const name of ['DATABASE_URL', 'DATABASE_URL_DOCKER']) {
    const raw = String(env[name] ?? '').trim();
    if (!raw) continue;
    try {
      const parsed = new URL(raw);
      if (!['postgres:', 'postgresql:'].includes(parsed.protocol)) {
        errors.push(`${name} must use PostgreSQL`);
      }
    } catch {
      errors.push(`${name} must be a valid PostgreSQL URL`);
    }
  }
  const postgresUser = String(env.POSTGRES_USER ?? '');
  const postgresPassword = String(env.POSTGRES_PASSWORD ?? '');
  const postgresDb = String(env.POSTGRES_DB ?? '');
  if (postgresUser && (postgresUser.length > 63 || /\s/.test(postgresUser))) {
    errors.push('POSTGRES_USER must be at most 63 characters and contain no whitespace');
  }
  if (postgresDb && (postgresDb.length > 63 || /\s/.test(postgresDb))) {
    errors.push('POSTGRES_DB must be at most 63 characters and contain no whitespace');
  }
  if (postgresPassword && postgresPassword.length < 16) {
    errors.push('POSTGRES_PASSWORD must contain at least 16 characters');
  }
  if (postgresUser && postgresPassword) {
    for (const name of ['DATABASE_URL', 'DATABASE_URL_DOCKER']) {
      const raw = String(env[name] ?? '').trim();
      if (!raw) continue;
      try {
        const parsed = new URL(raw);
        if (decodeURIComponent(parsed.username) !== postgresUser
          || decodeURIComponent(parsed.password) !== postgresPassword) {
          errors.push(`${name} credentials must match POSTGRES_USER and POSTGRES_PASSWORD`);
        }
      } catch {
        // The malformed URL error is reported above.
      }
    }
  }

  const jwtSecret = String(env.JWT_SECRET ?? '');
  if (nodeEnv !== 'test') {
    if (Buffer.byteLength(jwtSecret, 'utf8') < 32) {
      errors.push('JWT_SECRET must contain at least 32 bytes');
    } else if (jwtSecret.startsWith('replace-with')) {
      errors.push('JWT_SECRET must not use the sample value');
    }
  } else if (jwtSecret && Buffer.byteLength(jwtSecret, 'utf8') < 32) {
    errors.push('JWT_SECRET must contain at least 32 bytes when provided');
  }
  for (const name of ['JWT_ISSUER', 'JWT_AUDIENCE']) {
    const value = String(env[name] ?? '').trim();
    if (env[name] !== undefined && !value) errors.push(`${name} must not be empty`);
    if (value.length > 200) errors.push(`${name} must be at most 200 characters`);
  }
  const allowedRoles = new Set(['WAREHOUSE_ACCOUNTANT', 'GENERAL_ACCOUNTANT', 'DIRECTOR', 'SALES', 'SUPPLIER']);
  const sensitiveRoles = String(env.SENSITIVE_ROLES ?? 'GENERAL_ACCOUNTANT,DIRECTOR')
    .split(',').map((role) => role.trim()).filter(Boolean);
  if (!sensitiveRoles.length || sensitiveRoles.some((role) => !allowedRoles.has(role))) {
    errors.push('SENSITIVE_ROLES must contain valid comma-separated role codes');
  }

  for (const [name, bounds] of Object.entries(INTEGER_SETTINGS)) {
    const raw = env[name];
    if (raw === undefined || raw === '') continue;
    const parsed = Number(raw);
    if (!Number.isSafeInteger(parsed) || parsed < bounds.min || parsed > bounds.max) {
      errors.push(`${name} must be an integer between ${bounds.min} and ${bounds.max}`);
    }
  }
  const passwordMin = Number(env.PASSWORD_MIN_LENGTH ?? 10);
  const passwordMax = Number(env.PASSWORD_MAX_LENGTH ?? 128);
  if (passwordMin > passwordMax) errors.push('PASSWORD_MIN_LENGTH must not exceed PASSWORD_MAX_LENGTH');

  for (const name of BOOLEAN_SETTINGS) {
    const raw = env[name];
    if (raw !== undefined && raw !== '' && raw !== 'true' && raw !== 'false') {
      errors.push(`${name} must be true or false`);
    }
  }
  if (!['development', 'test'].includes(nodeEnv) && env.SEED_DEV_ACCOUNTS === 'true') {
    errors.push('SEED_DEV_ACCOUNTS must be false outside development and test');
  }
  // Cookie Secure chỉ bắt buộc khi FRONTEND_URL dùng HTTPS.
  // VPS IP chạy HTTP (http://103.252.136.163) phải được phép COOKIE_SECURE=false,
  // nếu không trình duyệt từ chối cookie refresh Secure -> F5 là văng về login.
  const frontendUrlRaw = String(env.FRONTEND_URL ?? 'http://localhost:5173');
  const frontendUsesHttps = frontendUrlRaw
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)
    .some((origin) => origin.toLowerCase().startsWith('https://'));
  if (!['development', 'test'].includes(nodeEnv) && frontendUsesHttps && env.COOKIE_SECURE === 'false') {
    errors.push('COOKIE_SECURE must be true when FRONTEND_URL uses HTTPS');
  }

  const adminUsername = String(env.SEED_ADMIN_USERNAME ?? '').trim();
  const adminPassword = String(env.SEED_ADMIN_PASSWORD ?? '');
  if (adminUsername.length > 100) errors.push('SEED_ADMIN_USERNAME must be at most 100 characters');
  if (!!adminUsername !== !!adminPassword) {
    errors.push('SEED_ADMIN_USERNAME and SEED_ADMIN_PASSWORD must be set together');
  }
  if (nodeEnv !== 'test' && adminPassword
    && (adminPassword.length < 10 || ['replace-with-strong-password', 'Password123', 'password', '123456'].includes(adminPassword))) {
    errors.push('SEED_ADMIN_PASSWORD is too weak or uses a sample value');
  }

  // AI assistant (GĐ1): nguyên tắc validate theo mẫu hiện có.
  // AI_PROVIDER chỉ nhận gemini hoặc mock; GEMINI_API_KEY bắt buộc chỉ khi
  // AI_ENABLED=true và AI_PROVIDER=gemini; thiếu thì báo lỗi rõ ràng lúc khởi động.
  const aiProvider = String(env.AI_PROVIDER ?? 'mock').trim();
  if (!['gemini', 'mock'].includes(aiProvider)) {
    errors.push('AI_PROVIDER must be gemini or mock');
  }
  const aiEnabledRaw = String(env.AI_ENABLED ?? 'false').trim();
  const geminiKey = String(env.GEMINI_API_KEY ?? '').trim();
  const aiModel = String(env.GEMINI_MODEL ?? '').trim();
  if (aiEnabledRaw === 'true' && aiProvider === 'gemini' && !geminiKey) {
    errors.push('GEMINI_API_KEY is required when AI_ENABLED=true and AI_PROVIDER=gemini');
  }
  if (env.GEMINI_MODEL !== undefined && !aiModel) {
    errors.push('GEMINI_MODEL must not be empty when provided');
  }
  if (aiModel.length > 200) errors.push('GEMINI_MODEL must be at most 200 characters');
  const knowledgeDir = String(env.AI_KNOWLEDGE_DIR ?? '').trim();
  if (knowledgeDir.length > 500) errors.push('AI_KNOWLEDGE_DIR must be at most 500 characters');
  // Cấm tuyệt đối giá trị mẫu cho khóa thật; chỉ kiểm tra tiền tố, không in khóa ra log.
  if (geminiKey && geminiKey.startsWith('replace-with')) {
    errors.push('GEMINI_API_KEY must not use a sample value');
  }

  const frontendUrl = String(env.FRONTEND_URL ?? 'http://localhost:5173');
  for (const origin of frontendUrl.split(',').map((value) => value.trim()).filter(Boolean)) {
    try {
      const parsed = new URL(origin);
      if (!['http:', 'https:'].includes(parsed.protocol) || parsed.origin !== origin.replace(/\/$/, '')) {
        errors.push('FRONTEND_URL must contain comma-separated HTTP(S) origins');
        break;
      }
    } catch {
      errors.push('FRONTEND_URL must contain comma-separated HTTP(S) origins');
      break;
    }
  }
  if (!frontendUrl.trim()) errors.push('FRONTEND_URL must not be empty');

  if (errors.length) throw new Error(`Invalid environment configuration: ${errors.join('; ')}`);
  return env;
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
  cookieSecure: (process.env.COOKIE_SECURE ?? (!['development', 'test'].includes(process.env.NODE_ENV ?? 'development') ? 'true' : 'false')) === 'true',
  // 2.5: Swagger chỉ bật khi đồng thời NODE_ENV=development VÀ SWAGGER_ENABLED=true.
  swaggerEnabled: process.env.NODE_ENV === 'development' && process.env.SWAGGER_ENABLED === 'true',
  seedDevAccounts: (process.env.SEED_DEV_ACCOUNTS ?? 'false') === 'true',
  frontendUrl: (process.env.FRONTEND_URL ?? 'http://localhost:5173')
    .split(',').map((origin) => origin.trim()).filter(Boolean)
    .map((origin) => new URL(origin).origin).join(','),
  seedAdminUsername: process.env.SEED_ADMIN_USERNAME ?? '',
  seedAdminPassword: process.env.SEED_ADMIN_PASSWORD ?? '',
  // AI assistant: giá trị mặc định mở tắt, không cần khóa khi AI_ENABLED=false.
  aiEnabled: process.env.AI_ENABLED === 'true',
  aiProvider: process.env.AI_PROVIDER ?? 'mock',
  geminiApiKey: process.env.GEMINI_API_KEY ?? '',
  geminiModel: process.env.GEMINI_MODEL ?? 'gemini-3.5-flash-lite',
  aiRequestTimeoutMs: parseInt(process.env.AI_REQUEST_TIMEOUT_MS ?? '30000', 10),
  aiMaxQuestionChars: parseInt(process.env.AI_MAX_QUESTION_CHARS ?? '2000', 10),
  aiMaxOutputTokens: parseInt(process.env.AI_MAX_OUTPUT_TOKENS ?? '1024', 10),
  aiDailyLimitPerUser: parseInt(process.env.AI_DAILY_LIMIT_PER_USER ?? '50', 10),
  aiDailyTokenBudget: parseInt(process.env.AI_DAILY_TOKEN_BUDGET ?? '500000', 10),
  aiKnowledgeDir: process.env.AI_KNOWLEDGE_DIR ?? '',
  // Che do hoi chung (T2): TAT mac dinh, tach han muc khoi nghiep vu.
  generalQaEnabled: process.env.AI_GENERAL_QA_ENABLED === 'true',
  generalQaMaxQuestionChars: parseInt(process.env.AI_GENERAL_QA_MAX_QUESTION_CHARS ?? '500', 10),
  generalQaMaxOutputTokens: parseInt(process.env.AI_GENERAL_QA_MAX_OUTPUT_TOKENS ?? '512', 10),
  generalQaDailyLimitPerUser: parseInt(process.env.AI_GENERAL_QA_DAILY_LIMIT_PER_USER ?? '20', 10),
  generalQaDailyTokenBudget: parseInt(process.env.AI_GENERAL_QA_DAILY_TOKEN_BUDGET ?? '200000', 10),
});
