import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { RequirePermission, RequireAuth } from '../features/auth/guards';
import { ROUTES } from './paths';
import { resolveHomeRoute } from './AppRoutes';

vi.mock('../features/auth/AuthContext', () => ({
  useAuth: () => (globalThis as any).__rAuth,
  usePermission: (code: string) => ((globalThis as any).__rAuth?.user?.permissions ?? []).includes(code),
}));

const G = globalThis as any;
function renderGuard(code: string, path = '/kct') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/kct" element={<RequirePermission code={code}><div>NOI DUNG KCT</div></RequirePermission>} />
        <Route path={ROUTES.forbidden} element={<div>TRANG 403</div>} />
        <Route path={ROUTES.login} element={<div>TRANG LOGIN</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('AppRoutes render: quyen, mustChangePassword, ngoai pham vi', () => {
  it('du quyen stock:view thi vao noi dung', () => {
    G.__rAuth = { user: { permissions: ['stock:view'] }, loading: false };
    renderGuard('stock:view');
    expect(screen.getByText('NOI DUNG KCT')).toBeInTheDocument();
  });
  it('thieu quyen thi ve trang 403', () => {
    G.__rAuth = { user: { permissions: ['outbound:view'] }, loading: false };
    renderGuard('stock:view');
    expect(screen.getByText('TRANG 403')).toBeInTheDocument();
  });
  it('chua dang nhap thi ve login', () => {
    G.__rAuth = { user: null, loading: false };
    renderGuard('stock:view');
    expect(screen.getByText('TRANG LOGIN')).toBeInTheDocument();
  });
  it('mustChangePassword uu tien cao nhat (resolveHomeRoute)', () => {
    expect(resolveHomeRoute(['journal:view', 'stock:view'], true)).toBe(ROUTES.changePassword);
  });
  it('duong dan ngoai pham vi: RequireAuth chan khach', () => {
    G.__rAuth = { user: null, loading: false };
    render(
      <MemoryRouter initialEntries={['/ton-kho-bi-mat']}>
        <Routes>
          <Route path="/ton-kho-bi-mat" element={<RequireAuth><div>BI MAT</div></RequireAuth>} />
          <Route path={ROUTES.login} element={<div>TRANG LOGIN</div>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText('TRANG LOGIN')).toBeInTheDocument();
    expect(screen.queryByText('BI MAT')).not.toBeInTheDocument();
  });
});
