import { searchKnowledge } from './retriever';

const chunks = [
  {
    file: 'products/man-hinh-led.md',
    section: 'Kich thuoc',
    title: 'Man hinh LED',
    text: 'Module P2.5 co kich thuoc 192x192, do phan giai cao.',
    normalized: 'module p2.5 co kich thuoc 192x192, do phan giai cao.',
  },
  {
    file: 'company/gioi-thieu-cong-ty.md',
    section: 'Gioi thieu',
    title: 'Cong ty',
    text: 'Cong ty Co phan Dien tu Vien thong Toan Trung, thanh lap 2006.',
    normalized: 'cong ty co phan dien tu vien thong toan trung, thanh lap 2006.',
  },
];

describe('retriever BM25', () => {
  it('tim co dau', () => {
    const hits = searchKnowledge(chunks as any, 'Module P2.5 kích thước', 3);
    expect(hits[0].file).toBe('products/man-hinh-led.md');
  });

  it('tim khong dau', () => {
    const hits = searchKnowledge(chunks as any, 'module p2.5 kich thuoc', 3);
    expect(hits[0].file).toBe('products/man-hinh-led.md');
  });

  it('tra rong khi khong khop', () => {
    const hits = searchKnowledge(chunks as any, 'chung khoan hom nay', 3);
    expect(hits).toHaveLength(0);
  });
});
