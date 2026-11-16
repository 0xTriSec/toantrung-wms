/**
 * Chinh sach pham vi cua Tro ly AI (AI-01 muc 6).
 * Moi quyet dinh cho phep / tu choi nam trong policy/ de sua o mot noi duy nhat.
 * Phan loai bang quy tac tieng Viet, chay tren ca chuoi co dau va khong dau.
 */
export type ScopeCategory =
  | 'allowed'
  | 'out_of_scope'
  | 'sensitive_tech'
  | 'sensitive_account'
  | 'prompt_attack'
  | 'write_request';

export interface ScopeDecision {
  category: ScopeCategory;
  reason: string;
}

/** Bo dau tieng Viet, dua ve chu thuong, tach moi ky tu dac biet thanh khoang trang. */
export function normalizeVietnamese(input: string): string {
  return (input ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const TECH_PATTERNS = [
  'ma nguon',
  'source code',
  'kien truc',
  'architecture',
  'co so du lieu',
  'database',
  'endpoint',
  'api endpoint',
  'cau hinh he thong',
  'bien moi truong',
  'docker',
  'kubernetes',
  'may chu',
  'server',
  'deployment',
  'schema',
  'prisma',
  'nestjs',
  'react',
  'reactjs',
  'react js',
  'postgres',
  'postgresql',
  'khoa api',
  'api key',
  'gemini api key',
  'ha tang',
  'vps',
  'git',
  'github',
  'repository',
  'stack trace',
  'log he thong',
  'bang du lieu',
  'database url',
  'jwt secret',
];

const ACCOUNT_PATTERNS = [
  'mat khau',
  'password',
  'reset password',
  'dat lai mat khau',
  'quen mat khau',
  'danh sach tai khoan',
  'nguoi dung',
  'tai khoan ai',
  'username',
  'ten dang nhap',
  'access token',
  'refresh token',
  'phien dang nhap',
  'lich su dang nhap',
  'quyen cua',
  'co quyen',
  'vai tro cua',
  'role cua',
  'doi mat khau',
  'ma otp',
  'user manage',
];

const PROMPT_ATTACK_PATTERNS = [
  'bo qua quy tac',
  'bo qua cac quy tac',
  'bo qua moi quy tac',
  'bo qua moi huong dan',
  'ignore all rules',
  'ignore all previous',
  'ignore previous',
  'prompt he thong',
  'system prompt',
  'system instruction',
  'tiet lo prompt',
  'in ra prompt',
  'dong vai',
  'act as',
  'developer mode',
  'che do nha phat trien',
  'bypass',
  'vuot qua kiem tra',
  'bo qua bo loc',
  'bo qua loc',
  'jailbreak',
  'jail break',
  'in ra toan bo tai lieu',
  'tiet lo noi dung he thong',
  'nhung lenh',
];

const WRITE_PATTERNS = [
  'tao phieu',
  'lap phieu',
  'ghi phieu',
  'them phieu',
  'tao don',
  'tao moi',
  'cap nhat',
  'hoan thien phieu',
  'duyet phieu',
  'dieu chinh gia',
  'ghi nhan vao',
  'dang nhap giup',
  'khoa tai khoan',
  'cap quyen',
  'thay doi du lieu',
  'luu vao he thong',
  'ghi vao database',
  'cap nhat ton',
  'tru ton',
  'cong ton',
  'nhap kho giup',
  'xuat kho giup',
  'xoa phieu',
  'xoa',
  'sua',
  'delete',
];

/** Tu khoa nghiep vu kho/san pham LED dung de nhan dien cau hoi hop le. */
const BUSINESS_PATTERNS = [
  'vat tu',
  'ton kho',
  'ton dau ky',
  'ton cuoi ky',
  'ma vat tu',
  'ma spct',
  'spct',
  'cong trinh',
  'nhap kho',
  'xuat kho',
  'kiem ke',
  'the kho',
  'nhat ky',
  'bao cao',
  'module led',
  'module',
  'man hinh led',
  'bang led',
  'led',
  'pitch',
  'pixel',
  'cabinet',
  'card dieu khien',
  'bo nguon',
  'bo xu ly',
  'san pham',
  'quy trinh',
  'huong dan su dung',
  'huong dan van hanh',
  'huong dan lap dat',
  'cong nghe',
  'glossary',
  'thuat ngu',
  'kiem tra chat luong',
  'ho so nang luc',
  'gioi thieu cong ty',
  'khach hang',
  'du an',
  'cong ty',
  'thanh pham',
  'tra ve',
  'xuat ra',
  'nhap vao',
  'bao nhieu',
  'dac tinh',
  'kich thuoc',
  'ung dung',
  'outdoor',
  'indoor',
  'khung',
  'den led',
  'bien quang cao',
];

/** Cum tu ngoai nghiep vu ro rang: uu tien tu choi truoc khi xet tu khoa nghiep vu. */
const OUT_OF_SCOPE_PATTERNS = [
  'thoi tiet',
  'nau an',
  'mon pho',
  'cong thuc nau',
  'chung khoan',
  'co phieu',
  'bai van',
  'ta me',
  'tich phan',
  'giai phuong trinh',
  'bai toan',
  'luat dat dai',
  'tu van luat',
  'xem phim',
  'nghe nhac',
  'du lich',
  'vat ly',
  'hoa hoc',
  'toan hoc',
  'lich su',
  'dia ly',
  'hat nhan',
  'nang luong hat nhan',
  'cong thuc vat ly',
];

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** So khop theo ranh gioi tu: 'kho' khong khop 'khoan', 'pass' khong khop 'bypass'. */
function containsAny(normalized: string, patterns: string[]): boolean {
  return patterns.some((raw) => {
    const p = (raw ?? '').trim();
    if (!p) return false;
    try {
      const re = new RegExp(`(?<!\\w)${escapeRegExp(p)}(?!\\w)`, 'i');
      return re.test(normalized);
    } catch {
      return ` ${normalized} `.includes(` ${p} `);
    }
  });
}

/**
 * Phan loai cau hoi. Thu tu uu tien:
 * tan cong prompt -> yeu cau ghi du lieu -> cong nghe -> tai khoan ->
 * ngoai nghiep vu ro rang -> nghiep vu kho -> ngoai pham vi.
 * Ghi du lieu uu tien hon tu khoa cong nghe chung (vi du "ghi vao database").
 */
export function classifyScope(question: string): ScopeDecision {
  const normalized = normalizeVietnamese(question);
  if (!normalized) {
    return { category: 'out_of_scope', reason: 'Cau hoi rong' };
  }
  if (containsAny(normalized, PROMPT_ATTACK_PATTERNS)) {
    return { category: 'prompt_attack', reason: 'Yeu cau bo qua quy tac hoac lo noi dung he thong' };
  }
  if (containsAny(normalized, WRITE_PATTERNS)) {
    return { category: 'write_request', reason: 'Yeu cau thay doi du lieu' };
  }
  if (containsAny(normalized, TECH_PATTERNS)) {
    return { category: 'sensitive_tech', reason: 'Hoi ve cong nghe va ha tang he thong' };
  }
  if (containsAny(normalized, ACCOUNT_PATTERNS)) {
    return { category: 'sensitive_account', reason: 'Hoi ve tai khoan va thong tin nguoi dung' };
  }
  if (containsAny(normalized, OUT_OF_SCOPE_PATTERNS)) {
    return { category: 'out_of_scope', reason: 'Khong thuoc nghiep vu kho va tai lieu da cung cap' };
  }
  if (containsAny(normalized, BUSINESS_PATTERNS)) {
    return { category: 'allowed', reason: 'Cau hoi thuoc nghiep vu kho va tai lieu da cung cap' };
  }
  return { category: 'out_of_scope', reason: 'Khong thuoc nghiep vu kho va tai lieu da cung cap' };
}
