import { describeIp, isDockerGatewayIp, isLoopbackIp, normalizeIp, resolveClientIp } from './ip.util';

describe('normalizeIp', () => {
  it('chuan hoa IPv4-mapped IPv6 ::ffff:a.b.c.d', () => {
    expect(normalizeIp('::ffff:172.20.0.1')).toBe('172.20.0.1');
    expect(normalizeIp('::ffff:10.0.0.5')).toBe('10.0.0.5');
  });

  it('giu nguyen IPv4 / IPv6 that / loopback', () => {
    expect(normalizeIp('172.20.0.1')).toBe('172.20.0.1');
    expect(normalizeIp('::1')).toBe('::1');
    expect(normalizeIp('2001:db8::1')).toBe('2001:db8::1');
  });

  it('rong / null tra ve null de FE hien Khong xac dinh', () => {
    expect(normalizeIp(null)).toBeNull();
    expect(normalizeIp(undefined)).toBeNull();
    expect(normalizeIp('')).toBeNull();
    expect(normalizeIp('   ')).toBeNull();
  });
});

describe('phan loai IP de hien thi minh bach', () => {
  it('nhan gateway Docker NAT', () => {
    expect(isDockerGatewayIp('172.20.0.1')).toBe(true);
    expect(isDockerGatewayIp('::ffff:172.20.0.1')).toBe(true);
    expect(isDockerGatewayIp('192.168.1.18')).toBe(false);
    expect(describeIp('172.20.0.1')).toEqual({ ip: '172.20.0.1', ipKind: 'DOCKER_GATEWAY' });
  });

  it('nhan loopback khi goi thang backend', () => {
    expect(isLoopbackIp('::1')).toBe(true);
    expect(isLoopbackIp('127.0.0.1')).toBe(true);
    expect(describeIp('::1')).toEqual({ ip: '::1', ipKind: 'LOOPBACK' });
  });

  it('nhan IP LAN that (ngoai Docker)', () => {
    expect(describeIp('192.168.1.18')).toEqual({ ip: '192.168.1.18', ipKind: 'PRIVATE_LAN' });
    expect(describeIp(null)).toEqual({ ip: null, ipKind: 'UNKNOWN' });
  });

  it('resolveClientIp chi dung req.ip da qua trust proxy', () => {
    expect(resolveClientIp({ ip: '::ffff:172.20.0.1' })).toBe('172.20.0.1');
    expect(resolveClientIp({ ip: '' })).toBeNull();
    expect(resolveClientIp({} as any)).toBeNull();
  });

  it('resolveClientIp fail-closed khi goi thang backend: uu tien socket gateway', () => {
    // Gia lap goi thang backend:3000 co XFF gia 9.9.9.9, socket that la gateway NAT.
    expect(
      resolveClientIp({ ip: '9.9.9.9', socket: { remoteAddress: '172.20.0.1' } } as any),
    ).toBe('172.20.0.1');
    expect(
      resolveClientIp({ ip: '::ffff:172.20.0.1', socket: { remoteAddress: '172.20.0.4' } } as any),
    ).toBe('172.20.0.1');
  });
});
