import { beforeEach, describe, expect, it } from 'vitest';
import { deleteProject, getProjects, saveProject } from './projectStorage';
import type { ProjectSite } from './ProjectList';

const project = (code = 'CT-TEST'): ProjectSite => ({
  id: '', code, name: 'Công trình kiểm thử', contractCode: 'HD-TEST', customer: '', address: '', manager: '', startDate: '2026-11-10', status: 'PLANNED',
});

beforeEach(() => localStorage.clear());

describe('danh mục công trình', () => {
  it('đọc dữ liệu mẫu nhưng không tự ghi vào bộ nhớ', () => {
    expect(getProjects().length).toBeGreaterThan(0);
    expect(localStorage.getItem('wms_project_catalog_v1')).toBeNull();
  });

  it('thêm, sửa và xóa công trình', () => {
    let rows = saveProject(project());
    const saved = rows.find((item) => item.code === 'CT-TEST')!;
    rows = saveProject({ ...saved, name: 'Tên đã sửa' }, saved.id);
    expect(rows.find((item) => item.id === saved.id)?.name).toBe('Tên đã sửa');
    expect(deleteProject(saved.id).some((item) => item.id === saved.id)).toBe(false);
  });

  it('chặn trùng mã và trường bắt buộc', () => {
    saveProject(project());
    expect(() => saveProject(project(' ct-test '))).toThrow(/đã tồn tại/);
    expect(() => saveProject({ ...project('EMPTY'), contractCode: '' })).toThrow(/bắt buộc/);
  });

  it('không ghi đè dữ liệu hỏng', () => {
    localStorage.setItem('wms_project_catalog_v1', 'BROKEN');
    expect(() => saveProject(project())).toThrow(/Không đọc/);
    expect(localStorage.getItem('wms_project_catalog_v1')).toBe('BROKEN');
  });
});

