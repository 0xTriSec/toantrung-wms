/** Chuẩn hoá IP để ghi nhận và hiển thị lịch sử đăng nhập.
 * - `::ffff:172.20.0.1` (IPv4-mapped IPv6 khi Node nghe dual-stack) -> `172.20.0.1`.
 * - Chuỗi rỗng / null -> null (FE hiển thị "Không xác định", không bịa IP).
 * - Không suy đoán IP thật từ gateway container, không hardcode.
 */
export function normalizeIp(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const v = raw.trim();
  if (!v) return null;
  if (v.startsWith('::ffff:')) {
    const inner = v.slice('::ffff:'.length).trim();
    return inner || null;
  }
  return v;
}

/** IP loopback: truy cập trực tiếp backend trên cùng máy (bypass Nginx). */
export function isLoopbackIp(ip?: string | null): boolean {
  const v = normalizeIp(ip);
  return v === '::1' || v === '127.0.0.1';
}

/**
 * IP gateway/proxy Docker đã biết trong môi trường hiện tại.
 * docker network inspect toantrung-wms_default: Subnet 172.20.0.0/16, Gateway 172.20.0.1.
 * Khi Browser -> Nginx (container frontend:5173) -> Backend, Nginx nhìn thấy
 * $remote_addr = 172.20.0.1 (NAT của Docker Desktop, che IP thật của máy client),
 * nên Backend chỉ nhận được gateway, KHÔNG phải IP máy người dùng.
 */
const KNOWN_DOCKER_GATEWAYS = new Set(['172.20.0.1']);

export function isDockerGatewayIp(ip?: string | null): boolean {
  const v = normalizeIp(ip);
  return !!v && KNOWN_DOCKER_GATEWAYS.has(v);
}

export type IpKind = 'UNKNOWN' | 'LOOPBACK' | 'DOCKER_GATEWAY' | 'PRIVATE_LAN' | 'PUBLIC';

function isPrivateLanIpv4(v: string): boolean {
  const m = v.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const o = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
  if (o.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  if (o[0] === 10) return true;
  if (o[0] === 192 && o[1] === 168) return true;
  if (o[0] === 172 && o[1] >= 16 && o[1] <= 31) return true;
  return false;
}

/**
 * Phân loại IP để hiển thị minh bạch trong Lịch sử đăng nhập.
 * - UNKNOWN: không ghi nhận được (FE hiện "Không xác định", không bịa IP).
 * - LOOPBACK: ::1 / 127.0.0.1 — gọi thẳng backend trên cùng máy, bypass proxy.
 * - DOCKER_GATEWAY: 172.20.0.1 — Docker Desktop NAT đã che IP thật của máy client
 *   trước khi request tới Nginx, backend không thể suy ra IP gốc. Hiển thị đúng
 *   giá trị ghi nhận, KHÔNG gắn nhãn là IP máy người dùng.
 * - PRIVATE_LAN: IP riêng RFC1918 (10/8, 172.16/12, 192.168/16) — thấy được khi
 *   chạy backend ngoài Docker hoặc Linux host-network, tức IP LAN thật.
 * - PUBLIC: còn lại (IPv4 public / IPv6 public).
 * Lịch sử cũ giữ nguyên, chỉ phân loại lúc đọc để hiển thị.
 */
export function describeIp(raw?: string | null): { ip: string | null; ipKind: IpKind } {
  const v = normalizeIp(raw);
  if (!v) return { ip: null, ipKind: 'UNKNOWN' };
  if (isLoopbackIp(v)) return { ip: v, ipKind: 'LOOPBACK' };
  if (isDockerGatewayIp(v)) return { ip: v, ipKind: 'DOCKER_GATEWAY' };
  if (isPrivateLanIpv4(v)) return { ip: v, ipKind: 'PRIVATE_LAN' };
  return { ip: v, ipKind: 'PUBLIC' };
}

type MinimalReq = {
  ip?: string | string[] | null;
  ips?: unknown;
  socket?: { remoteAddress?: string | null } | null;
  headers?: Record<string, unknown> | null;
};

/**
 * Lấy IP client từ Express request một cách an toàn.
 * - Đường Nginx (Docker): socket remote là IP container frontend (172.20.0.4),
 *   `trust proxy = 1` hop đáng tin nên `req.ip` đã loại X-Forwarded-For giả
 *   (đã chứng minh ở thí nghiệm C: spoof 9.9.9.9 qua Nginx vẫn ra gateway).
 * - Gọi thẳng backend:3000 (port publish ra host, chỉ dev nội bộ): socket remote
 *   là gateway Docker 172.20.0.1 do DNAT, X-Forwarded-For lúc này do client gửi
 *   nên KHÔNG tin — trả về socket remote (fail-closed về giá trị thật nhìn thấy).
 *   Production phải đi qua Nginx, không publish backend ra ngoài.
 * - Chuẩn hoá `::ffff:` và chuỗi rỗng -> null để FE hiện "Không xác định".
 */
export function resolveClientIp(req: MinimalReq): string | null {
  const socketRemote = normalizeIp(req?.socket?.remoteAddress ?? null);
  if (socketRemote && isDockerGatewayIp(socketRemote)) {
    return socketRemote;
  }
  const rawIp = Array.isArray(req?.ip) ? req.ip[0] : req?.ip;
  return normalizeIp(typeof rawIp === 'string' ? rawIp : null);
}
