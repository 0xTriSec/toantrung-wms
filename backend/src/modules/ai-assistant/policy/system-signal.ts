import { normalizeVietnamese } from './scope-policy';

/**
 * Tín hiệu "về hệ thống này": cụm sở hữu/ngữ cảnh HỆ THỐNG + chủ đề kỹ thuật.
 * Công nghệ CHUNG (React là gì, Server là gì) KHÔNG phải tín hiệu.
 * Chỉ bare server/database mà không có sở hữu -> false.
 */
const SYSTEM_REFS = [
  'he thong',
  'cua chung ta',
  'chung ta',
  'cua minh',
  'cua du an',
  'du an nay',
  'du an',
  'wms',
  'frontend nay',
  'backend nay',
  'server nay',
  'database nay',
  'he thong nay',
  'cau hinh server',
  'cau hinh cua',
];

const TECH_TOPICS = [
  'react',
  'server',
  'database',
  'co so du lieu',
  'kien truc',
  'endpoint',
  'api',
  'backend',
  'frontend',
  'phien ban',
  'cong nghe',
  'deploy',
  'cau hinh',
  'port',
  'cong',
];

function includesWord(hay: string, needle: string): boolean {
  const n = needle.trim();
  if (!n) return false;
  try {
    const re = new RegExp(`(?<!\\w)${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!\\w)`, 'i');
    return re.test(hay);
  } catch {
    return ` ${hay} `.includes(` ${n} `);
  }
}

export function containsSystemSignal(question: string): boolean {
  const n = normalizeVietnamese(question);
  if (!n) return false;
  const hasRef = SYSTEM_REFS.some((s) => includesWord(n, s));
  if (!hasRef) return false;
  const hasTech = TECH_TOPICS.some((t) => includesWord(n, t));
  return hasTech;
}
