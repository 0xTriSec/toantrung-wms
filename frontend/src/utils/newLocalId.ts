/**
 * Tạo ID ngẫu nhiên an toàn trên mọi môi trường trình duyệt.
 *
 * Lý do: `crypto.randomUUID()` chỉ tồn tại trong Secure Context
 * (https hoặc localhost). VPS chạy plain HTTP qua IP
 * (http://103.252.136.163) là insecure context nên `crypto.randomUUID`
 * là `undefined` -> gọi trực tiếp sẽ throw TypeError ngay trong render
 * React -> trắng trang /inbound-voucher/create.
 * Hàm này ưu tiên randomUUID, fallback getRandomValues, cuối cùng là
 * Math.random + timestamp để không bao giờ crash.
 */
export function newLocalId(): string {
  try {
    const c = (globalThis as unknown as { crypto?: Crypto }).crypto;
    if (c && typeof c.randomUUID === 'function') {
      return c.randomUUID();
    }
    if (c && typeof c.getRandomValues === 'function') {
      const bytes = new Uint8Array(16);
      c.getRandomValues(bytes);
      // Đánh dấu version 4 + variant RFC4122.
      bytes[6] = (bytes[6] & 0x0f) | 0x40;
      bytes[8] = (bytes[8] & 0x3f) | 0x80;
      const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
      return (
        `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}` +
        `-${hex.slice(16, 20)}-${hex.slice(20)}`
      );
    }
  } catch {
    // Rơi xuống fallback bên dưới, không crash render.
  }
  return `id-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 10)}${Math.random().toString(36).slice(2, 6)}`;
}
