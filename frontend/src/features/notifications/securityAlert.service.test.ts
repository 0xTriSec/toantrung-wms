import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fetchUnreadSecurityAlerts, markAllSecurityAlertsRead, ipKindLabel } from './securityAlert.service';
import { api } from '../../services/api';

vi.mock('../../services/api', () => ({
  api: { get: vi.fn(), patch: vi.fn() },
}));

describe('security alert service (chuong KTT)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('fetch UNREAD: goi BE voi status UNREAD, chuan hoa hang', async () => {
    (api.get as any).mockResolvedValue({
      data: {
        total: 1,
        unreadCount: 1,
        items: [
          {
            id: 'a1',
            ip: '10.0.0.5',
            ipKind: 'PRIVATE_LAN',
            failureCount: 5,
            windowMinutes: 15,
            lastSeenAt: '2026-11-22T01:00:00.000Z',
            usernames: ['ketoankho01'],
            status: 'UNREAD',
            createdAt: '2026-11-22T01:00:00.000Z',
          },
        ],
      },
    });
    const { items, unreadCount } = await fetchUnreadSecurityAlerts();
    expect(api.get).toHaveBeenCalledWith('/security-alerts', {
      params: { status: 'UNREAD', page: 1, pageSize: 20 },
    });
    expect(unreadCount).toBe(1);
    expect(items[0]).toMatchObject({ id: 'a1', ip: '10.0.0.5', failureCount: 5 });
  });

  it('mark-all-read goi PATCH /security-alerts/read-all', async () => {
    (api.patch as any).mockResolvedValue({ data: {} });
    await markAllSecurityAlertsRead();
    expect(api.patch).toHaveBeenCalledWith('/security-alerts/read-all');
  });

  it('nhan gateway Docker de KTT khong nham IP attacker', () => {
    expect(ipKindLabel('DOCKER_GATEWAY')).toContain('NAT');
    expect(ipKindLabel('PUBLIC')).toBeNull();
  });
});
