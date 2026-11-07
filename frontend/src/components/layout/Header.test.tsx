import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import Header, { getInitials } from './Header';

const logoutMock = vi.fn();
const navMock = vi.fn();

vi.mock('react-router-dom', async (orig) => {
  const actual = await orig<typeof import('react-router-dom')>();
  return { ...actual, useNavigate: () => navMock };
});

vi.mock('../../features/auth/AuthContext', () => ({
  useAuth: () => ({
    user: (globalThis as any).__headerUser ?? null,
    logout: logoutMock,
  }),
}));

function renderHeader() {
  return render(
    <MemoryRouter>
      <Header />
    </MemoryRouter>,
  );
}

describe('Header avatar goc phai', () => {
  beforeEach(() => {
    logoutMock.mockReset();
    navMock.mockReset();
  });

  it('tinh initials tu ho ten', () => {
    expect(getInitials('Kế toán tổng hợp 01')).toBe('KT');
    expect(getInitials('Admin')).toBe('AD');
    expect(getInitials('')).toBe('KT');
  });

  it('hien ten + vai tro tieng Viet, GA thay menu quan ly user', async () => {
    (globalThis as any).__headerUser = {
      username: 'ketoantonghop01',
      fullName: 'Kế toán tổng hợp 01',
      role: 'GENERAL_ACCOUNTANT',
      permissions: ['user:manage'],
    };
    renderHeader();
    expect(screen.getByText('Kế toán tổng hợp 01')).toBeInTheDocument();
    // role hien tieng Viet, khong hien ma code tho
    expect(screen.getByText('Kế toán tổng hợp')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Tài khoản người dùng' }));
    const link = screen.getByRole('menuitem', { name: /Người dùng & phân quyền/ });
    expect(link.getAttribute('href')).toBe('/audit-log/permissions');
  });

  it('SALES khong thay menu quan ly user nhung van doi mat khau + dang xuat', async () => {
    (globalThis as any).__headerUser = {
      username: 'kinhdoanh01',
      fullName: 'Kinh doanh 01',
      role: 'SALES',
      permissions: ['outbound:view'],
    };
    renderHeader();
    await userEvent.click(screen.getByRole('button', { name: 'Tài khoản người dùng' }));
    expect(screen.queryByRole('menuitem', { name: /Người dùng & phân quyền/ })).not.toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Đổi mật khẩu' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('menuitem', { name: 'Đăng xuất' }));
    expect(logoutMock).toHaveBeenCalledTimes(1);
    expect(navMock).toHaveBeenCalledWith('/login');
  });
});
