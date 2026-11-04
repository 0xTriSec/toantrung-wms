import * as argon2 from 'argon2';

// Dùng cùng tham số Argon2id cho băm thật và băm giả để thời gian phản hồi đồng đều.
export const ARGON_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
} as const;

// Giới hạn số lần băm Argon2id chạy đồng thời để tránh cạn CPU/RAM khi bị tấn công.
// Hàng đợi đơn giản: tối đa 4 phép băm cùng lúc, còn lại xếp hàng.
const MAX_CONCURRENT_HASHES = 4;
let activeHashes = 0;
const hashQueue: Array<() => void> = [];

function acquireSlot(): Promise<void> {
  if (activeHashes < MAX_CONCURRENT_HASHES) {
    activeHashes += 1;
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => {
    hashQueue.push(() => {
      activeHashes += 1;
      resolve();
    });
  });
}

function releaseSlot(): void {
  activeHashes = Math.max(0, activeHashes - 1);
  const next = hashQueue.shift();
  if (next) next();
}

async function withSlot<T>(fn: () => Promise<T>): Promise<T> {
  await acquireSlot();
  try {
    return await fn();
  } finally {
    releaseSlot();
  }
}

export async function hashPassword(plain: string): Promise<string> {
  return withSlot(() => argon2.hash(plain, { ...ARGON_OPTIONS }));
}

export async function verifyPassword(hash: string, plain: string): Promise<boolean> {
  return withSlot(async () => {
    try {
      // Verify dùng tham số nhúng trong hash; băm thật/giả đã cùng ARGON_OPTIONS nên thời gian đồng đều.
      return await argon2.verify(hash, plain);
    } catch {
      return false;
    }
  });
}

// Băm giả để thời gian phản hồi đồng đều khi username không tồn tại
let dummyHash: string | null = null;
export async function getDummyHash(): Promise<string> {
  if (!dummyHash) dummyHash = await hashPassword('dummy-password-for-timing-mitigation-123');
  return dummyHash;
}
