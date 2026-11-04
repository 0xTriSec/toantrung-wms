import {
  parseInventoryReadPolicy,
  PrismaInventoryQuerySource,
} from './prisma-inventory-query.source';
import { PrismaService } from '../../common/prisma.service';

describe('Inventory read policy', () => {
  const valid = {
    directions: { RECEIPT: 'IN', ISSUE: 'OUT' },
    stockTypes: { NORMAL: 'MATERIAL' },
    timestampStorage: 'UTC',
    postedLedgerOnly: true,
    openingEntriesInLedger: true,
  };
  it('does not silently activate an unconfirmed ledger', async () => {
    expect(parseInventoryReadPolicy(undefined)).toBeUndefined();
    const source = new PrismaInventoryQuerySource({} as PrismaService);
    await expect(source.read({}, '2026-11-04')).rejects.toMatchObject({
      status: 503,
    });
  });
  it('accepts explicit DB Owner mapping', () => {
    expect(parseInventoryReadPolicy(JSON.stringify(valid))).toEqual(valid);
  });
  it.each([
    'null',
    '[]',
    '{',
    JSON.stringify({ ...valid, directions: {} }),
    JSON.stringify({ ...valid, directions: { RECEIPT: 'GUESS' } }),
    JSON.stringify({ ...valid, stockTypes: { NORMAL: 'GUESS' } }),
    JSON.stringify({ ...valid, timestampStorage: 'SERVER_LOCAL' }),
    JSON.stringify({ ...valid, postedLedgerOnly: false }),
    JSON.stringify({ ...valid, openingEntriesInLedger: false }),
  ])('rejects unsafe/incomplete configuration %s', (raw) => {
    expect(() => parseInventoryReadPolicy(raw)).toThrow(
      'INVENTORY_QUERY_POLICY',
    );
  });
});
