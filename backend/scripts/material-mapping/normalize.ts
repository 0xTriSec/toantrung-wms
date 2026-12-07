/**
 * Chuan hoa ma vat tu va goi y ma danh muc (BUOC A — H1/H3/H4).
 *
 * Cong tool nay THUAN: khong truy van ghi, khong sua du lieu goc.
 * Chi doc CSV va tra ve ket qua de sinh file `.filled.csv` va danh sach
 * ra soat gui BA.
 *
 * Quyet dinh BA (2026-12-06):
 * - Câu 8: `DANH MỤC VẬT TƯ.xlsx` (287 mã) la bo ma chuan. Ma trong bang ke
 *   (`N_*`, `R_*`, hau to `_1`, `_2`) la ma nguon cu, PHAI anh xa ve ma chuan,
 *   khong sinh vat tu moi tran lan.
 * - R1: bo tien to `N_`/`R_`; bo hau to lo `_<so>`; so khop voi 287 ma danh
 *   muc (bo dau, khong phan biet hoa/thuong, thu ca co va khong co khoang
 *   trang/dau gach). Chi ghi `catalog_code` khi ma do TON TAI THAT trong DB.
 * - R2: ma `R_` la cung vat tu, kho `THUHOI`. Khong tao vat tu rieng.
 * - R3: `_TANG`, `ĐB`, `_DEMO`, `_FREE` chi la nguon goc/ghi chu.
 * - R4: chung tu hop dong/bao gia: `/HĐ…`, `HÐCCTB`/`HĐCCTB`, `HĐMB`, `HĐTC`,
 *   `HĐKT`, `HĐDV`; bat dau bang `BG `, `BGSC `, `PL`; kiem so
 *   `19-2026-LTR-…`, `2026_HD_0382`, `27032026-PNJHN-TT`.
 * - R5: thiet bi ban thang theo du an (nhap 1 xuat 1, khong ton) — khong tu
 *   tao vat tu, dua vao danh sach ra soat.
 * - R6: cung ten chuan hoa + cung DVT -> `ung_vien_gop`, KHONG tu gop.
 * - R7: ten lech/nghi go nham -> danh sach ra soat, khong tu sua.
 * - R8: co thap phan gan vao VAT TU CHI TIET sau khi chuan hoa.
 * - R9: gia tri `trang_thai`: `de_xuat`, `da_duyet`, `loai_tru_chung_tu`,
 *   `can_tao_moi`, `can_ba_dien`, `ung_vien_gop`, `ten_lech`.
 *
 * Luu y: file goc nhieu dong dung `Ð` (U+00D0) thay cho `Đ` (U+0110).
 * `normalizeLedgerCode` chuan hoa luon ca hai ve `Đ`.
 */

/** Loai trang thai cua mot dong trong bang anh xa. */
export type MappingStatus =
  | 'de_xuat'
  | 'da_duyet'
  | 'loai_tru_chung_tu'
  | 'can_tao_moi'
  | 'can_ba_dien'
  | 'ung_vien_gop'
  | 'ten_lech';

/** Loai so luong cua vat tu (H1). */
export type QuantityType = 'INTEGER' | 'DECIMAL';

/**
 * Chu hoa chuoi: bo dau tong hop, chuan hoa Unicode, cat khoang trang thua.
 *
 * `\u00D0` (Ð) va `\u0110` (Đ) deu ve cung `Đ` de so khop khong bi lech.
 */
export function normalizeText(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value)
    .normalize('NFC')
    .replace(/\u00D0/g, '\u0110')
    .replace(/[\s\u00a0]+/g, ' ')
    .trim();
}

/**
 * Chu hoa don vi do (ĐVT) de so sanh (BA câu 18).
 *
 * - `Ð` (U+00D0) -> `Đ` (U+0110) TRUOC khi bo dau (neu chua thi bien thanh `D`).
 * - `²` -> `2` (vi du `m²` va `m2` phai trung nhau).
 * - Bo dau tieng Viet, viet hoa, cat khoang trang thua.
 *
 * DUNG CHUNG ham nay cho ca ma o CSV va ma o bang ke (BA cau 4).
 */
export function normalizeUnit(value: unknown): string {
  return normalizeText(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/²/g, '2')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Chu hoa ma vat tu khi so sanh giua CSV va bang ke.
 *
 * KHONG bo dau gach hay dau cham — chi bo dau tieng Viet va cat khoang trang.
 * Dung CHUNG ham nay cho ca ma o CSV va ma o bang ke (BA câu 4).
 */
export function normalizeUnitCode(value: unknown): string {
  return normalizeText(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Chu hoa ma vat tu de so sanh: bo dau, viet hoa, cat khoang trang thua.
 *
 * Dung de so khop ma voi danh muc 287 ma. KHONG bo dau gach hay dau cham
 * o day — bo o `catalogKey` de giu nguyen hinh thuc ma that.
 */
export function normalizeLedgerCode(value: unknown): string {  return normalizeText(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toUpperCase()
    .trim();
}

/**
 * Khoa so khop "lung" cho ma: bo dau, bo moi ky tu dac biet.
 *
 * `ALU 0.07` -> `ALU007`, `CV-8C-2.5_2` -> `CV8C252`.
 * Dung khi so khop ma voi ma co khoang trang/dau gach khac nhau.
 */
export function catalogKey(value: unknown): string {
  return normalizeLedgerCode(value).replace(/[^A-Z0-9]/g, '');
}

/**
 * Ma co phai chung tu hop dong / bao gia khong? (R4)
 *
 * Nhan dien: chua `/HĐ` hoac `HĐCCTB`/`HĐCCTB`/`HĐMB`/`HĐTC`/`HĐKT`/`HĐDV`,
 * bat dau bang `BG `/`BGSC `/`PL`, hoac co dang so hop dong
 * (`19-2026-LTR-…`, `2026_HD_0382`, `27032026-PNJHN-TT`).
 */
export function isContractLikeCode(value: unknown): boolean {
  const code = normalizeText(value);
  if (!code) return false;
  const upper = code.toUpperCase();

  // '/HĐ175- TT', '01072026/HĐTC/CNS-TT', '0207BVHB/HĐCCTB/MHP-'
  if (/[/\\]HĐ/.test(upper)) return true;
  if (/[/\\]HD(?!CCTB)/.test(upper)) return true;

  // 'HÐCCTB', 'HĐMB', 'HĐTC', 'HĐKT', 'HĐDV' — co duoi chung tu.
  if (/\bHĐ(CCTB|MB|TC|KT|DV)\b/.test(upper)) return true;

  // 'BG 12.01.2026', 'BGSC01.01.2026'
  if (/^BG(SC)?\s/.test(upper)) return true;
  if (/^BG(SC)?\d/.test(upper)) return true;

  // 'PL' phu luc
  if (/^PL[\s\d]/.test(upper)) return true;

  // '2026_HD_0382', '2026_HD0382'
  if (/^\d{4}[-_]HD[-_]/.test(upper)) return true;

  // '19-2026-LTR-TOANTRUN', '27032026-PNJHN-TT'
  if (/^\d{2,8}-\d{4}-[A-Z]{2,}/.test(upper)) return true;
  // '27032026-PNJHN-TT' kiem tra rieng (khong co nam o giua)
  if (/^\d{8}-[A-Z]{2,}/.test(upper)) return true;

  return false;
}

/**
 * Hau to nguon/ghi chu khong tao vat tu rieng (R3): `_TANG`, `ĐB`, `_DEMO`,
 * `_FREE`. Chi la thong tin, cung vat tu.
 */
const SOURCE_SUFFIX_PATTERN = /(?:_TANG|_DEMO|_FREE)$/i;

/**
 * Co phai ma co hau to nguon khong? (R3)
 *
 * Kiem tra tren CHUOI GOC (chua bo dau) vi `ĐB` se bi bien thanh `DB` sau
 * khi bo dau — `normalizeLedgerCode` khong giu nguyen chu `Đ`.
 */
export function hasSourceSuffix(value: unknown): boolean {
  const raw = normalizeText(value).toUpperCase();
  if (!raw) return false;
  if (SOURCE_SUFFIX_PATTERN.test(raw)) return true;
  // 'ĐB' (dền bù) — thường viết kèm: 'CAP1.5DEN_DĐB'
  return /(?:_D)?ĐB$/.test(raw);
}

/**
 * Tien to nguon cu `N_` / `R_` (R1, R2).
 */
const LEGACY_PREFIX_PATTERN = /^[NR]_/;

/**
 * Hau to lo (so luot nhap) — thong tin lot, khong tao vat tu khac (R1).
 *
 * `N_KP1_7` -> lot 7. `N_5A - 75E_2` -> lot 2.
 */
const LOT_SUFFIX_PATTERN = /_(\d+)$/;

/**
 * Tach ma nguon cu thanh (phan goc, hau to lo, tien to).
 */
export interface LedgerCodeParts {
  /** Ma sau khi bo tien to `N_`/`R_` va hau to lo. */
  core: string;
  /** Ha u to lot neu co, nguoc la chuoi rong. */
  lot: string;
  /** `N_` hoac `R_` neu co. */
  prefix: string;
  /** Co hau to nguon (`_TANG`, `_DEMO`, `_FREE`, `_ĐB`) hay khong. */
  hasSourceSuffix: boolean;
}

/**
 * Tach ma nguon cu theo R1/R2/R3.
 */
export function splitLedgerCode(value: unknown): LedgerCodeParts {
  let code = normalizeLedgerCode(value);
  let prefix = '';
  let lot = '';

  const prefixMatch = LEGACY_PREFIX_PATTERN.exec(code);
  if (prefixMatch) {
    prefix = code.slice(0, 2);
    code = code.slice(2);
  }

  const lotMatch = LOT_SUFFIX_PATTERN.exec(code);
  if (lotMatch) {
    lot = lotMatch[1];
    code = code.slice(0, -lotMatch[0].length);
  }

  return { core: code, lot, prefix, hasSourceSuffix: hasSourceSuffix(value) };
}

/**
 * Danh sach bien the cua ma, theo thu tu uu tien giam dan:
 * 1. ma day du (da chuan hoa)
 * 2. bo tien to `N_`/`R_`
 * 3. bo hau to lo
 * 4. bo ca hai
 *
 * Moi bien the duoc so sanh theo `catalogKey` nen dau gach/khoang trang
 * khac nhau van khop.
 */
export function ledgerCodeVariants(value: unknown): string[] {
  const code = normalizeLedgerCode(value);
  if (!code) return [];

  const variants: string[] = [];
  const push = (candidate: string) => {
    const key = catalogKey(candidate);
    if (key && !variants.includes(key)) variants.push(key);
  };

  push(code);

  const prefixMatch = LEGACY_PREFIX_PATTERN.exec(code);
  const withoutPrefix = prefixMatch ? code.slice(2) : code;
  push(withoutPrefix);

  const lotMatch = LOT_SUFFIX_PATTERN.exec(withoutPrefix);
  const withoutLot = lotMatch ? withoutPrefix.slice(0, -lotMatch[0].length) : withoutPrefix;
  push(withoutLot);

  return variants;
}

/**
 * Danh muc chuan: ma chuan hoa -> thong tin vat tu.
 */
export interface CatalogEntry {
  /** Ma chinh xac trong danh muc (gia nguyen). */
  code: string;
  /** Khoa so khop lung. */
  key: string;
  /** Ten vat tu (gia nguyen). */
  name: string;
  /** Loai vat tu (gia nguyen). */
  category: string;
  /** Ten chuan hoa de so khop theo ten. */
  nameKey: string;
}

/**
 * Tao danh muc chuan tu danh sach ma.
 */
export function buildCatalog(codes: Array<{ code: string; name?: string; category?: string }>): CatalogEntry[] {
  const seen = new Set<string>();
  const result: CatalogEntry[] = [];
  for (const item of codes) {
    const code = normalizeText(item.code);
    if (!code) continue;
    const key = catalogKey(code);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push({
      code,
      key,
      name: normalizeText(item.name),
      category: normalizeText(item.category),
      nameKey: catalogKey(item.name),
    });
  }
  return result;
}

/**
 * Ket qua goi y ma danh muc.
 */
export interface SuggestResult {
  /** Ma danh muc de xuat, rong neu khong tim thay. */
  catalogCode: string;
  /** Quy tac da dung de ra de xuat. */
  rule: string;
  /** Ma chuan hoa dung de so khop. */
  matchedKey: string;
}

/**
 * Goi y ma danh muc cho mot ma nguon cu.
 *
 * Thu tu:
 * 1. Ma dang cho trong danh muc (so khop lung) -> `de_xuat`.
 * 2. Ma nguon cu co tien to `N_`/`R_` va phan con la khop danh muc ->
 *    `de_xuat` (bo tien to, bo hau to lo).
 * 3. Khong khop -> rong (BA phai dien).
 *
 * Ham thuan: khong ghi gi.
 */
export function suggestCatalogCode(
  ledgerCode: unknown,
  catalog: CatalogEntry[],
): SuggestResult {
  const code = normalizeLedgerCode(ledgerCode);
  if (!code) return { catalogCode: '', rule: 'khong_co_ma', matchedKey: '' };

  const byKey = new Map(catalog.map((entry) => [entry.key, entry]));

  // 1. Ma dang cho.
  const direct = byKey.get(catalogKey(code));
  if (direct) {
    return { catalogCode: direct.code, rule: 'ma_dang_cho', matchedKey: direct.key };
  }

  // 2. Ma nguon cu: bo tien to + hau to lo.
  const variants = ledgerCodeVariants(code);
  for (const variant of variants) {
    if (variant === catalogKey(code)) continue;
    const hit = byKey.get(variant);
    if (hit) {
      const parts = splitLedgerCode(code);
      const detail = [parts.prefix && 'bo tien to', parts.lot && 'bo hau to lo']
        .filter(Boolean)
        .join(' + ');
      return {
        catalogCode: hit.code,
        rule: detail || 'chuan_hoa_ma',
        matchedKey: hit.key,
      };
    }
  }

  return { catalogCode: '', rule: 'khong_khop_danh_muc', matchedKey: '' };
}

/**
 * Phat hien ung vien gop: cung ten chuan hoa + cung DVT, nhung ma khac nhau (R6).
 *
 * KHONG tu gop — chi danh sach de BA quyet dinh.
 */
export interface MergeCandidate {
  /** Nhom cac ma dang xet. */
  group: string[];
  /** Ten chuan hoa chung. */
  nameKey: string;
  /** Don vi do chung. */
  unit: string;
}

/**
 * Tim cac nhom ung vien gop.
 *
 * @param rows Danh sach dong: `{ ledgerCode, ten, unit }`.
 */
export function findMergeCandidates(
  rows: Array<{ ledgerCode: string; ten?: string; unit?: string }>,
): MergeCandidate[] {
  const groups = new Map<string, { codes: Set<string>; nameKey: string; unit: string }>();

  for (const row of rows) {
    const code = normalizeText(row.ledgerCode);
    if (!code) continue;
    const nameKey = catalogKey(row.ten ?? '');
    // Dung CHUNG ham `normalizeUnit` voi ma o CSV va ma o bang ke (BA cau 4).
    const unit = normalizeUnit(row.unit);
    if (!nameKey || !unit) continue;

    const groupKey = `${nameKey}|${unit}`;
    let group = groups.get(groupKey);
    if (!group) {
      group = { codes: new Set<string>(), nameKey, unit };
      groups.set(groupKey, group);
    }
    group.codes.add(code);
  }

  const result: MergeCandidate[] = [];
  groups.forEach((group) => {
    if (group.codes.size > 1) {
      result.push({ group: [...group.codes].sort(), nameKey: group.nameKey, unit: group.unit });
    }
  });
  return result.sort((a, b) => b.group.length - a.group.length);
}

/**
 * Phat hien ten lech / nghi go nham (R7).
 *
 * He so sanh: cung "phan ten goc" (bo phan dinh danh bien) nhung khac nhau.
 * Vi du `N_A-LDK-200-5_1` co ten "Nguồn A-200AF-5_2" — cung ho "A...200...5"
 * nhung phan khac nhau.
 */
export interface NameMismatch {
  ledgerCode: string;
  tenBangKe: string;
  tenDanhMuc: string;
  /** Ten vat tu chuan trong danh muc. */
  catalogCode: string;
  /** Do tuong dong chieu (0..1) — chi de BA xem thi nhanh. */
  /** Kieu lech giua ten so va ten danh muc (xem `classifyMismatch`). */
  kind: MismatchKind;
  similarity: number;
}

/**
 * Tach chuoi thanh token de so sanh ten.
 *
 * QUY TAC QUAN TRONG: tach tren CHUOI GOC (con khoang trang), KHONG phai tren
 * catalogKey -- catalogKey bo moi ky tu dac biet nen "Card HD W63" se
 * thanh mot khoi "CARDHDW" va khong tach duoc.
 *
 * Quy tac:
 * 1. Bo dau, chuyen ve chu in hoa, thay ky tu khong phai chu/so bang khoang trang.
 * 2. Tach camelCase: `CardHD` -> `Card`, `HD`.
 * 3. Tach ranh giữa chu va so: `A200` -> `A`, `200`.
 * 4. Bo token co 1 ky tu (qua ngan) va token thuan so (khong mang thong tin
 *    danh tinh — `200` vs `200` trong hai ten khac nhau van trung nhau).
 */
/**
 * Tach chuoi thanh token de so sanh ten.
 *
 * QUY TAC QUAN TRONG: tach tren CHUOI GOC (con khoang trang), KHONG phai tren
 * `catalogKey` -- `catalogKey` bo moi ky tu dac biet nen "Card HD W63" se
 * thanh mot khoi "CARDHDW" va khong tach duoc.
 *
 * Quy tac:
 * 1. Bo dau, chuyen ve chu in hoa, thay ky tu khong phai chu/so bang khoang trang.
 * 2. Tach camelCase: `CardHD` -> `Card`, `HD`.
 * 3. GIU NGUYEN ma model chua chu+so: `KP4HC`, `KR7512`, `EX902D` la mot token.
 *    Bo token thuan so (`200`) — khong mang thong tin danh tinh.
 */
function tokenizeName(value: string): Set<string> {
  const result = new Set<string>();
  const cleaned = normalizeText(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
  if (!cleaned) return result;

  for (const word of cleaned.split(/\s+/)) {
    for (const chunk of word.split(/(?<=[A-Z])(?=[A-Z][a-z])|(?<=[a-z])(?=[A-Z])/)) {
      for (const token of chunk.split(/(?<=[A-Z])(?=[0-9])|(?<=[0-9])(?=[A-Z])/)) {
        if (token.length < 2) continue;
        // Token thuan so khong mang thong tin danh tinh -> bo.
        if (/^\d+$/.test(token)) continue;
        result.add(token);
      }
      // Token gop chu+so (ma model) — giu nguyen de phan biet KP4HC vs KP2HC.
      const model = chunk.match(/^(?=[A-Z0-9]*[A-Z])(?=[A-Z0-9]*\d)[A-Z0-9]{3,}$/);
      if (model) result.add(chunk);
    }
  }
  return result;
}

/**
 * So sanh hai chuoi theo he so Jaccard tren token (khong phan biet dau/hoa).
 *
 * Dung khi khong tim duoc bang cach so sanh chuoi con.
 */
export function tokenSimilarity(a: string, b: string): number {
  const setA = tokenizeName(a);
  const setB = tokenizeName(b);
  if (!setA.size || !setB.size) return 0;
  let intersection = 0;
  setA.forEach((token) => {
    if (setB.has(token)) intersection += 1;
  });
  return intersection / (setA.size + setB.size - intersection);
}

/**
 * Lay cac ma model (chu + so) trong ten.
 *
 * Vi du `KP4HC` -> `KP4HC`; `KR7512` -> `KR7512`; `Card HD W63` -> `W63`.
 *
 * Dung de phan biet hai san pham KHAC NHAU chi khac ma model
 * (`KP4HC` vs `KP2HC`) — trong truong hop do KHONG duoc bao "ten lech".
 */
function modelCodes(value: string): Set<string> {
  const result = new Set<string>();
  const cleaned = normalizeText(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
  for (const word of cleaned.split(/\s+/)) {
    for (const chunk of word.split(/(?<=[A-Z])(?=[A-Z][a-z])|(?<=[a-z])(?=[A-Z])/)) {
      // Ma model: co ca chu va so, dai >= 3.
      if (chunk.length >= 3 && /[A-Z]/.test(chunk) && /\d/.test(chunk)) {
        result.add(chunk);
        continue;
      }
      // Dang `Q2.5` -> `Q2`, `5`; `P1.53` -> `P1`, `53`.
      for (const token of chunk.split(/(?<=[A-Z])(?=[0-9])|(?<=[0-9])(?=[A-Z])/)) {
        if (token.length >= 2 && /[A-Z]/.test(token) && /\d/.test(token)) result.add(token);
      }
    }
  }
  return result;
}

/**
 * Hai ten co `modelCodes` khac nhau -> dang KHAC SAN PHAM, khong phai "ten lech".
 *
 * `Bộ xử lý KP4HC` vs `KP2HC` -> model `KP4HC` vs `KP2HC` -> KHAC SAN PHAM.
 * `Card KR7516` vs `Card KYSTAR KR7512` -> `KR7516` vs `KR7512` -> KHAC SAN PHAM.
 */
/**
 * Mot cua so va cham ma: hai ma so KHAC NHAU (nguyen ban) nhung chuan hoa ve cung mot ma.
 *
 * Vi du: `NHOMTHANH` (Nhôm thanh) va `NHÔMTHANH` (Nhôm thanh 96) -> cung `NHOMTHANH`.
 *
 * BA 2026-12-06: KHONG duoc coi la cung vat tu. Phai bao cho BA de xac nhan.
 */
export interface CodeCollision {
  /** Ma chuan hoa bi trung. */
  normalizedCode: string;
  /** Cac ma so nguyen ban (khong trung). */
  rawCodes: string[];
  /** Ten tuong ung voi tung ma so. */
  names: string[];
}

/**
 * Tim tat ca va cham ma trong danh sach ma so.
 *
 * Dung chung ham chuan hoa ma voi bang ke (BA cau 4): `normalizeUnitCode`.
 */
/**
 * Kho chuan hoa dung cho VIET CHAM MA.
 *
 * Giong `normalizeUnitCode` nhung bo THEM moi ky tu phan tach (dau gach, dau cham,
 * khoang trang) — vi `A1` va `A-1` la cung mot ma theo goc nhin cua nguoi doc.
 */
function collisionKey(value: unknown): string {
  return normalizeText(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '')
    .trim();
}

export function findCodeCollisions(
  rows: Array<{ ledgerCode: string; ten?: string }>,
): CodeCollision[] {
  const groups = new Map<string, { rawCodes: string[]; names: string[] }>();
  for (const row of rows) {
    const raw = normalizeText(row.ledgerCode);
    if (!raw) continue;
    const key = collisionKey(raw);
    if (!key) continue;
    let group = groups.get(key);
    if (!group) {
      group = { rawCodes: [], names: [] };
      groups.set(key, group);
    }
    // Chi bao khi ma so NGUYEN BAN khac nhau.
    if (!group.rawCodes.includes(raw)) {
      group.rawCodes.push(raw);
      group.names.push(normalizeText(row.ten));
    }
  }

  const result: CodeCollision[] = [];
  groups.forEach((group, normalizedCode) => {
    if (group.rawCodes.length > 1) {
      result.push({ normalizedCode, rawCodes: group.rawCodes, names: group.names });
    }
  });
  return result.sort((a, b) => b.rawCodes.length - a.rawCodes.length);
}

/**
 * Tieu to loai hang o dau ten — KHONG phai thanh phan phan biet san pham.
 *
 * VD: "Bộ xử lý Colorlight A35" -> "Colorlight A35";
 *     "Máy xử lý dữ liệu hình ảnh tự động Colorlight A500" -> "Colorlight A500";
 *     "Thay module MHL Indoor" -> "MHL Indoor";
 *     "Card kystar EX902D" -> "Card EX902D".
 *
 * Tieu to nay chi mo ta LOAI HANG, khong phai ma model hay kich thuoc —
 * nen bo no ra truoc khi so sanh tranh va cham mau/model.
 */
const LOAI_HANG_TIEP_TO = [
  // Khong dung ky tu dac biet -> dung regex ASCII + flag `i` de khop moi cach viet dau.
  // THU TU QUAN TRONG: pattern DAI hon phai nam TRUOC pattern ngan.
  // "Máy xử lý dữ liệu hình ảnh tự động X" -> "X"
  /^may\s+xu\s+ly\s+du\s+lieu\s+hinh\s+anh\s+tu\s+dong\s+/i,
  /^bo\s+xu\s+ly\s+/i,
  /^may\s+xu\s+ly\s+/i,
  /^may\s+tinh\s+/i,
  /^thay\s+/i,
  /^sua\s+/i,
  /^lap\s+/i,
  /^theo\s+/i,
  /^dau\s+/i,
];

/**
 * Bo tieu to loai hang khoi dau ten.
 */
export function stripTypePrefix(value: string): string {
  // Bo dau + viet thuong de regex ASCII khop duoc ("Bộ" -> "bo", "xử lý" -> "xu ly").
  let text = normalizeText(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/\u00D0/g, 'D')
    .replace(/\u0111/g, 'd')
    .replace(/\u0110/g, 'D')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();

  let changed = true;
  while (changed) {
    changed = false;
    for (const pattern of LOAI_HANG_TIEP_TO) {
      const next = text.replace(pattern, '').trim();
      if (next !== text) {
        text = next;
        changed = true;
      }
    }
  }
  return text;
}

export function hasModelConflict(a: string, b: string): boolean {
  const setA = modelCodes(a);
  const setB = modelCodes(b);
  if (!setA.size || !setB.size) return false;
  // Chi xung dot khi CO model o ca hai ben va khong co model nao chung.
  for (const model of setA) {
    if (setB.has(model)) return false;
  }
  return true;
}

/**
 * Phan loai kieu lech giua ten so va ten danh muc (R7).
 *
 * - `chi_khac_cach_viet` : khac biet chu viet dau / khoang trang / dau cham,
 *   hoac them hau to lot (`_1`, `_2`) — cung mot vat tu.
 * - `khac_kich_thuoc`   : ten so co them chi so kich thuoc / model
 *   (`150x150x55`, `1m5`) — van la cung vat tu, chi khac quy cach.
 * - `khac_san_pham`     : khac san pham that su (model khac, mau khac,
 *   loai khac) — CAN BA xac nhan, khong tu quyet.
 */
export type MismatchKind = 'chi_khac_cach_viet' | 'khac_kich_thuoc' | 'khac_san_pham';

export function classifyMismatch(tenBangKe: string, tenDanhMuc: string): MismatchKind {
  // Bo tieu to loai hang o dau (VD "Bộ xử lý " -> "") truoc khi so sanh.
  const tenA = stripTypePrefix(tenBangKe);
  const tenB = stripTypePrefix(tenDanhMuc);
  // --- THU TU UU TIEN (moi dong chi 1 loai) ---
  // 1. `khac_san_pham` — manh nhat: model code khac nhau hoac them/xoa thanh phan
  //    khac nhau (khac mau, khac loai, khac hang). BA phai xac nhan.
  if (hasModelConflict(tenA, tenB)) return 'khac_san_pham';

  const setA = tokenizeName(tenA);
  const setB = tokenizeName(tenB);
  const onlyA = [...setA].filter((token) => !setB.has(token));
  const onlyB = [...setB].filter((token) => !setA.has(token));

  // Danh muc CHUA them token so voi so -> ten so chi la ten rut gon cua
  // cung vat tu (VD so "Co nhom" -> danh muc "Co nhom 2mm").
  if (!onlyA.length && onlyB.length > 0) return 'chi_khac_cach_viet';

  // 2. `chi_khac_cach_viet` — chi thay doi KY TU "phu" (mau sac, don vi,
  //    hanh trinh, so luong) hoac chinh tien to / hau to lot.
  const phu = new Set([
    // Mau sac / don vi.
    'TRANG', 'DEN', 'XAM', 'VANG', 'DO', 'XANH', 'TIM', 'GHI', 'BO', 'HOP',
    'CHAI', 'TRON', 'LO', 'CAI', 'MET', 'KG', 'M2', 'TAN', 'SET',
    // Hanh trinh (thay / sua / lap / theo).
    'THAY', 'SUA', 'NOI', 'LAP', 'THEO', 'CHO', 'CUA', 'VAO', 'TAI', 'DUOC',
    // Thuong hieu / nguon san xuat — KHONG phai phan biet san pham.
    'KYSTAR', 'KYSTAR', 'COLORLIGHT', 'KOMMANDER', 'KOMMANDER', 'LACOSTE',
    'VIETNAM', 'THANH', 'HOA', 'TINH', 'HOA', 'GIA', 'NGHIA', 'VIET', 'NAM',
  ]);
  const chiPhu = onlyA.filter((token) => phu.has(token));
  const chiPhuKhac = onlyA.filter((token) => !phu.has(token));
  if (chiPhuKhac.length === 0 && chiPhu.length > 0) return 'chi_khac_cach_viet';

  // 3. `khac_kich_thuoc` — chi so kich thuoc / model con lai.
  const kichThuoc = onlyA.filter((token) => /\d/.test(token));
  if (kichThuoc.length > 0) return 'khac_kich_thuoc';

  // 4. `khac_san_pham` — chi con token "mo ta" (BO, XU, LY, ...)
  //    -> can BA xac nhan.
  if (onlyA.length > 0) return 'khac_san_pham';

  return 'chi_khac_cach_viet';
}

/**
 * So sanh hai chuoi theo he so "ty le token chung" (khong phan biet dau/hoa).
 *
 * Khac voi `tokenSimilarity` (Jaccard) o cho: thuong khi chi mot phan cua chuoi
 * bi lech (vi du them hau to lot), Jaccard ra kiem qua thap con ty le chung
 * thi cao. Dung ty le chung de bat "nghi go nham" nham hon.
 *
 * CANH BAO: phai co it nhat 2 token chung. Neu chi 1 token trung thi do la
 * trung hop ngau nhien (vi du "ALU 0.10" va "Alu Alcorest trong nhà" deu
 * chua token "ALU" nhung la hai vat tu khac nhau).
 */
export function commonTokenRatio(a: string, b: string): number {
  const setA = tokenizeName(a);
  const setB = tokenizeName(b);
  if (!setA.size || !setB.size) return 0;
  let intersection = 0;
  setA.forEach((token) => {
    if (setB.has(token)) intersection += 1;
  });
  // Chi 1 token trung: khong du tin cay -> 0.
  if (intersection < 2) return 0;
  return intersection / Math.min(setA.size, setB.size);
}

/**
 * Tim cac dong co ten lech so voi ten danh muc (R7).
 *
 * Chi bao loi khi: ma khong khop danh muc theo ma, nhung ten rat giong voi
 * ten mot vat tu trong danh muc — gan het nghi go nham.
 *
 * Do do dung `commonTokenRatio` (ty le token chung) nen "Nguồn A-200AF-5_2"
 * van bat duoc voi "Nguồn A-200AF-5" du hau to lot lam lech.
 */
export function findNameMismatches(
  rows: Array<{ ledgerCode: string; ten?: string; suggestedCode?: string }>,
  catalog: CatalogEntry[],
): NameMismatch[] {
  const result: NameMismatch[] = [];
  for (const row of rows) {
    const code = normalizeText(row.ledgerCode);
    const ten = normalizeText(row.ten);
    if (!code || !ten) continue;

    let best: { entry: CatalogEntry; similarity: number } | null = null;
    for (const entry of catalog) {
      if (!entry.name) continue;
      const similarity = commonTokenRatio(ten, entry.name);
      // BA 2026-12-06: hai ten co model code khac nhau -> KHAC SAN PHAM,
      // khong phai "ten lech" (vi du `KP4HC` vs `KP2HC`).
      if (hasModelConflict(ten, entry.name)) continue;
      if (!best || similarity > best.similarity) {
        best = { entry, similarity };
      }
    }
    if (best && best.similarity >= 0.6) {
      result.push({
        ledgerCode: code,
        tenBangKe: ten,
        tenDanhMuc: best.entry.name,
        catalogCode: best.entry.code,
        similarity: Number(best.similarity.toFixed(2)),
        kind: classifyMismatch(ten, best.entry.name),
      });
    }
  }
  return result.sort((a, b) => b.similarity - a.similarity);
}

/**
 * Phat hien thiet bi ban thang theo du an (R5).
 *
 * BA 2026-12-06 (lam ro): quy tac "nhap 1 - xuat 1 - khong ton" **qua rong**,
 * gan nham 86 dong vat tu THAT (VD `ALU 0.01` alu lung, `DAYHDMI 5M` cap HDMI,
 * `CHUPCOSV3.5DEN` chup cos) — chi vi may con so luong 1. Mot vat tu co so luong 1
 * VAN LA VAT TU THUONG.
 *
 * Vay nay chi doi vao "ban thang cho du an" khi ten co **dau hieu du an**:
 * 1. Ten thiet bi ban thang theo du an (mien hinh led, tivi, may tinh, ...), HOAC
 * 2. Ten co ma/ten du an (`MHL`, `BG`, `BGSC`, `HĐCCTB`, `CĐ GTVT`, `PCCC`, ...).
 *
 * Ket qua moi: 97 dong -> chi con thiet bi ban thang that su.
 */
export function isDirectSaleDevice(row: {
  soLuongNhap?: string;
  soLuongXuat?: string;
  tonDau?: string;
  tonCuoi?: string;
  ten?: string;
}): boolean {
  const num = (value?: string): number => {
    const text = normalizeText(value).replace(',', '.');
    if (!text) return 0;
    const parsed = Number(text);
    return Number.isFinite(parsed) ? parsed : 0;
  };
  const inbound = num(row.soLuongNhap);
  const outbound = num(row.soLuongXuat);
  const opening = num(row.tonDau);
  const closing = num(row.tonCuoi);
  const ten = normalizeText(row.ten).toLowerCase();

  // Ten mo ta thiet bi ban thang theo du an.
  const laThietBi =
    /màn hình led|màn hình mhl|tivi chuyên dụng|máy tính|đầu thu|ampli|tivi\b/.test(ten);
  if (laThietBi) return true;

  // Dau hieu du an trong ten (MHL / BG / HĐCCTB / ...).
  const coDauHieuDuAn =
    /\bmhl\b|\bbgsc?\b|\bhđcctb\b|\bhđkt\b|\bcđ\b|\bpccc\b|\bgdt\b|\bhdt\b/.test(ten);
  if (!coDauHieuDuAn) return false;

  // Co dau hieu du an + nhap 1 xuat 1 khong ton -> ban thang cho du an.
  return inbound === 1 && outbound === 1 && opening === 0 && closing === 0;
}
