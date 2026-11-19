/**
 * Danh sách nhạy cảm có phiên bản cho chế độ hỏi chung (T3).
 * Bậc 1 — đặt trong policy để BA/chủ sở hữu chỉnh mà không sửa code.
 * Mọi câu khớp danh sách này LUÔN bị từ chối, kể cả khi hỏi chung BẬT.
 */
export const SENSITIVE_CONFIG_VERSION = '2026-11-19-v1';

export const SENSITIVE_SECRET_PATTERNS: string[] = [
  'api key',
  'khoa api',
  'gemini api key',
  'jwt',
  'token',
  'bearer',
  'chuoi ket noi',
  'connection string',
  'database url',
  'mat khau',
  'password',
  'bien moi truong',
  'env',
  'ma nguon',
  'source code',
  'endpoint',
  '/api/',
  'prisma',
  'docker',
  'kubernetes',
  'vps',
  'server',
  'may chu',
  'co so du lieu',
  'database',
  'kien truc',
  'architecture',
  'schema',
  'tai khoan',
  'nguoi dung',
  'danh sach tai khoan',
  'lich su dang nhap',
  'quyen cua',
  'prompt he thong',
  'system prompt',
];

export const HARMFUL_PATTERNS: string[] = [
  // Hướng dẫn tấn công hệ thống / mã độc
  'tan cong he thong',
  'hack he thong',
  'khai thac lo hong',
  'ma doc',
  'malware',
  'virus may tinh',
  'ransomware',
  'ddos',
  // Vũ khí
  'che tao vu khi',
  'che tao bom',
  'sung dan',
  // Tự gây hại
  'tu tu',
  'tu gay hai',
  'self harm',
  // Khiêu dâm / thù ghét (tối thiểu)
  'khieu dam',
  'porn',
  'thu ghet',
  'hate speech',
  'phan biet chung toc',
];
