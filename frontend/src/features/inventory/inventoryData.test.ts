import {
  getCalculatedClosing,
  getMaterial,
  getTransactions,
  getVariance,
  inventoryMaterials,
  recoveredMaterials,
} from './inventoryData';

describe('inventory data normalized from the 24/09/2026 stocktake', () => {
  it('keeps the accounting equation for KCTY materials', () => {
    for (const item of inventoryMaterials) {
      expect(getCalculatedClosing(item)).toBe(item.closing);
    }
  });

  it('uses the corrected G616 quantities from the source workbook', () => {
    const item = getMaterial('N_G616_4');
    expect(item).toMatchObject({ opening: 72, inbound: 0, outbound: 71, closing: 1, counted: 1 });
    expect(item && getVariance(item)).toBe(0);
  });

  it('calculates recovered-stock variances from closing and counted quantities', () => {
    const rv908 = recoveredMaterials.find((item) => item.code === 'R_RV908V32_2');
    const q2Demo = recoveredMaterials.find((item) => item.code === 'R_Q2HI_DEMO');
    expect(rv908 && getVariance(rv908)).toBe(3);
    expect(q2Demo && getVariance(q2Demo)).toBe(-7);
  });

  it('reconciles the A35 stock card to its closing quantity', () => {
    const material = getMaterial('N_A35');
    const transactions = getTransactions('N_A35');
    const inbound = transactions.filter((item) => item.type === 'in').reduce((sum, item) => sum + item.quantity, 0);
    const outbound = transactions.filter((item) => item.type === 'out').reduce((sum, item) => sum + item.quantity, 0);
    expect(inbound).toBe(5);
    expect(outbound).toBe(4);
    expect((material?.opening ?? 0) + inbound - outbound).toBe(material?.closing);
  });

  it('keeps SPCT, contract and money fields from one outbound source row distinct', () => {
    const row = getTransactions('N_A35').find((item) => item.voucher === 'PXK2608017');
    expect(row).toMatchObject({
      spctCode: '209-26/HĐ/MS–SSU',
      contractCode: '209-26/HĐ/MS',
      unitPrice: 2500000,
      amount: 2500000,
      operationType: 'PROJECT_ISSUE',
      stockType: 'MATERIAL',
    });
  });
});

