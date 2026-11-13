import { demoProjects, type ProjectSite } from './ProjectList';

const PROJECT_KEY = 'wms_project_catalog_v1';

function normalize(value: string) {
  return value.trim().toLocaleLowerCase('vi');
}

export function getProjects(): ProjectSite[] {
  const raw = localStorage.getItem(PROJECT_KEY);
  if (raw === null) return structuredClone(demoProjects);
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.some((item) => !item || typeof item !== 'object')) throw new Error();
    return parsed as ProjectSite[];
  } catch {
    throw new Error('Không đọc được dữ liệu danh mục công trình. Dữ liệu cũ được giữ nguyên.');
  }
}

function persist(projects: ProjectSite[]) {
  localStorage.setItem(PROJECT_KEY, JSON.stringify(projects));
}

export function saveProject(value: ProjectSite, originalId?: string): ProjectSite[] {
  const projects = getProjects();
  const project: ProjectSite = {
    ...value,
    id: originalId ?? value.id ?? crypto.randomUUID(),
    code: value.code.trim(),
    name: value.name.trim(),
    contractCode: value.contractCode?.trim(),
    customer: value.customer?.trim() ?? '',
    address: value.address?.trim() ?? '',
    manager: value.manager?.trim() ?? '',
    recipient: value.recipient?.trim(),
    description: value.description?.trim(),
  };
  if (!project.code || !project.name || !project.contractCode) {
    throw new Error('Mã công trình, tên công trình và số hợp đồng/báo giá là bắt buộc.');
  }
  if (originalId && !projects.some((item) => item.id === originalId)) throw new Error('Công trình không còn tồn tại.');
  if (projects.some((item) => normalize(item.code) === normalize(project.code) && item.id !== originalId)) {
    throw new Error('Mã công trình đã tồn tại.');
  }
  const next = originalId ? projects.map((item) => item.id === originalId ? project : item) : [project, ...projects];
  persist(next);
  return next;
}

export function deleteProject(id: string): ProjectSite[] {
  const projects = getProjects();
  if (!projects.some((item) => item.id === id)) throw new Error('Công trình không còn tồn tại.');
  const next = projects.filter((item) => item.id !== id);
  persist(next);
  return next;
}

