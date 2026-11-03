import { toPaginatedResult } from './pagination.interface';

describe('toPaginatedResult', () => {
  it('creates consistent pagination metadata', () => {
    expect(toPaginatedResult(['a', 'b'], 2, 10, 21)).toEqual({
      data: ['a', 'b'],
      meta: { page: 2, limit: 10, total: 21, totalPages: 3 },
    });
  });

  it('reports zero pages for an empty result', () => {
    expect(toPaginatedResult([], 1, 20, 0).meta.totalPages).toBe(0);
  });

  it('rejects invalid pagination metadata inputs', () => {
    expect(() => toPaginatedResult([], 0, 20, 0)).toThrow(RangeError);
    expect(() => toPaginatedResult([], 1.5, 20, 0)).toThrow(RangeError);
    expect(() => toPaginatedResult([], 1, 0, 0)).toThrow(RangeError);
    expect(() => toPaginatedResult([], 1, 20, 1.5)).toThrow(RangeError);
    expect(() => toPaginatedResult([], 1, 20, -1)).toThrow(RangeError);
  });
});
