import { describe, it, expect, vi, beforeEach } from 'vitest';
import { api } from '../../services/api';
import {
  createMaterial,
  createProjectSite,
  createSupplier,
  deactivateMaterial,
  describeCatalogError,
  fetchMaterials,
  fetchWarehouses,
  updateMaterial,
  updateSupplier,
} from './catalogApi';

vi.mock('../../services/api', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
  setAccessToken: vi.fn(),
}));

const mockGet = api.get as unknown as ReturnType<typeof vi.fn>;
const mockPost = api.post as unknown as ReturnType<typeof vi.fn>;
const mockPatch = api.patch as unknown as ReturnType<typeof vi.fn>;
const mockDelete = api.delete as unknown as ReturnType<typeof vi.fn>;

describe('Giai doan 2 (P0.2): catalog API doc/ghi qua BE', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('tu phan trang lay het ban ghi materials', async () => {
    mockGet
      .mockResolvedValueOnce({
        data: {
          total: 150,
          page: 1,
          pageSize: 100,
          items: Array.from({ length: 100 }, (_, index) => ({
            id: `id-${index}`,
            code: `M${index}`,
            name: `Vật tư ${index}`,
            category: 'Module LED',
            unit: 'Cái',
            spctCode: null,
            description: null,
            isActive: true,
          })),
        },
      })
      .mockResolvedValueOnce({
        data: {
          total: 150,
          page: 2,
          pageSize: 100,
          items: Array.from({ length: 50 }, (_, index) => ({ id: `id-${100 + index}` })),
        },
      });

    const rows = await fetchMaterials();

    expect(rows).toHaveLength(150);
    expect(mockGet).toHaveBeenCalledTimes(2);
    expect(mockGet.mock.calls[0][1]).toMatchObject({
      params: { page: 1, pageSize: 100 },
    });
    expect(mockGet.mock.calls[1][1]).toMatchObject({
      params: { page: 2, pageSize: 100 },
    });
  });

  it('dung lai khi BE tra trang rong', async () => {
    mockGet.mockResolvedValue({
      data: { total: 0, page: 1, pageSize: 100, items: [] },
    });

    expect(await fetchMaterials()).toEqual([]);
    expect(mockGet).toHaveBeenCalledTimes(1);
  });

  it('lay danh sach kho tu endpoint rieng', async () => {
    mockGet.mockResolvedValue({
      data: {
        items: [
          {
            id: 'w1',
            warehouseCode: 'KCTY',
            warehouseName: 'Kho KCTY',
            warehouseType: 'NORMAL',
          },
        ],
      },
    });

    const rows = await fetchWarehouses();

    expect(mockGet).toHaveBeenCalledWith('/warehouses/all');
    expect(rows[0].warehouseCode).toBe('KCTY');
  });

  it('tao vat tu gui dung cac truong co that trong DB', async () => {
    mockPost.mockResolvedValue({ data: { id: 'm1' } });

    await createMaterial({
      code: 'N_A60_1',
      name: 'Module Q5',
      category: 'Module LED',
      unit: 'Cái',
      spctCode: 'SPCT-1',
      description: 'Ghi chú',
      isActive: true,
    });

    expect(mockPost).toHaveBeenCalledWith('/materials', {
      code: 'N_A60_1',
      name: 'Module Q5',
      category: 'Module LED',
      unit: 'Cái',
      spctCode: 'SPCT-1',
      description: 'Ghi chú',
      isActive: true,
    });
  });

  it('sua vat tu khong gui lai ma vi BE cam sua ma', async () => {
    mockPatch.mockResolvedValue({ data: { id: 'm1' } });

    await updateMaterial('m1', {
      code: 'N_A60_1',
      name: 'Module Q5 Pro',
      category: 'Module LED',
      unit: 'Cái',
    });

    expect(mockPatch).toHaveBeenCalledWith('/materials/m1', {
      name: 'Module Q5 Pro',
      category: 'Module LED',
      unit: 'Cái',
    });
  });

  it('ngung su dung vat tu goi DELETE de giu tham chieu', async () => {
    mockDelete.mockResolvedValue({ data: { id: 'm1', isActive: false } });

    await deactivateMaterial('m1');

    expect(mockDelete).toHaveBeenCalledWith('/materials/m1');
  });

  it('sua nha cung cap khong gui lai ma', async () => {
    mockPatch.mockResolvedValue({ data: { id: 's1' } });

    await updateSupplier('s1', {
      code: 'M00325',
      name: 'Công ty mới',
      phone: '028 3822 0000',
    });

    expect(mockPatch).toHaveBeenCalledWith('/suppliers/s1', {
      name: 'Công ty mới',
      phone: '028 3822 0000',
    });
  });

  it('tao nha cung cap gui ma va ten', async () => {
    mockPost.mockResolvedValue({ data: { id: 's1' } });

    await createSupplier({ code: 'M00325', name: 'Công ty Thiết bị' });

    expect(mockPost).toHaveBeenCalledWith('/suppliers', {
      code: 'M00325',
      name: 'Công ty Thiết bị',
    });
  });

  it('tao cong trinh gui so hop dong phuc vu duyet phieu xuat', async () => {
    mockPost.mockResolvedValue({ data: { id: 'p1' } });

    await createProjectSite({
      code: 'CT-001',
      name: 'Màn hình LED Quận 1',
      contractNumber: '22512/2025/HĐCCTB',
      status: 'IN_PROGRESS',
      isInternal: false,
    });

    expect(mockPost).toHaveBeenCalledWith('/project-sites', {
      code: 'CT-001',
      name: 'Màn hình LED Quận 1',
      contractNumber: '22512/2025/HĐCCTB',
      status: 'IN_PROGRESS',
      isInternal: false,
    });
  });

  it('lay ma loi chuan cua BE de hien thi cho nguoi dung', () => {
    expect(
      describeCatalogError({
        response: { data: { message: 'Mã vật tư đã tồn tại' } },
      }),
    ).toBe('Mã vật tư đã tồn tại');

    expect(
      describeCatalogError({
        response: { data: { message: ['Mã bắt buộc', 'Tên bắt buộc'] } },
      }),
    ).toBe('Mã bắt buộc; Tên bắt buộc');

    expect(describeCatalogError({ response: { data: { code: 'CODE_EXISTS' } } })).toBe(
      'CODE_EXISTS',
    );
  });
});
