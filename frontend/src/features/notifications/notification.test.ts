import { describe, it, expect } from 'vitest';
import { getUnseen, mergeSeenIds, formatRequestTime, type ResetNotification } from './notification.types';

const rows: ResetNotification[] = [
  { id: 'a', username: 'user01', requestedAt: '2026-11-13T10:00:00.000Z' },
  { id: 'b', username: 'user02', requestedAt: '2026-11-13T11:00:00.000Z' },
];

describe('chuong quen mat khau', () => {
  it('badge dem yeu cau chua xem', () => {
    expect(getUnseen(rows, [])).toHaveLength(2);
    expect(getUnseen(rows, ['a'])).toHaveLength(1);
    expect(getUnseen(rows, ['a', 'b'])).toHaveLength(0);
  });

  it('bam mo chuong thi gop id da xem va gioi han 200', () => {
    const merged = mergeSeenIds(['a'], ['a', 'b']);
    expect(merged).toEqual(['a', 'b']);
    const big = mergeSeenIds(Array.from({ length: 200 }, (_, i) => `id-${i}`), ['new-1']);
    expect(big).toHaveLength(200);
    expect(big[big.length - 1]).toBe('new-1');
  });

  it('dinh dang thoi gian tieng Viet', () => {
    expect(formatRequestTime('invalid')).toBe('invalid');
    expect(formatRequestTime('2026-11-13T10:00:00.000Z')).toContain('2026');
  });
});
