import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import LoginPage from './LoginPage';
import ForgotPasswordPage from './ForgotPasswordPage';
import ChangePasswordPage from './ChangePasswordPage';
import { useAuth } from './AuthContext';
import { api } from '../../services/api';

vi.mock('./AuthContext', () => ({
  useAuth: vi.fn(),
  usePermission: () => false,
}));

vi.mock('../../services/api', () => ({
  api: { post: vi.fn(), get: vi.fn() },
  setAccessToken: vi.fn(),
}));

const mockUseAuth = useAuth as unknown as ReturnType<typeof vi.fn>;
const mockPost = api.post as unknown as ReturnType<typeof vi.fn>;

function renderWithRouter(ui: React.ReactElement) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

describe('Giai doan 3: giao dien xac thuc', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    document.title = '';
  });

  it('hien thi bieu mau dang nhap day du', () => {
    mockUseAuth.mockReturnValue({ user: null, loading: false, login: vi.fn(), logout: vi.fn(), refreshMe: vi.fn() });
    renderWithRouter(<LoginPage />);
    expect(screen.getByRole('heading', { name: 'Đăng nhập' })).toBeInTheDocument();
    expect(screen.getByText('Dùng tài khoản do Kế toán tổng hợp cấp.')).toBeInTheDocument();
    expect(screen.getByLabelText('Tên đăng nhập')).toBeInTheDocument();
    expect(screen.getByLabelText('Mật khẩu')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Đăng nhập' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Quên mật khẩu' })).toBeInTheDocument();
    expect(screen.getByText('Chưa có tài khoản? Liên hệ Kế toán tổng hợp.')).toBeInTheDocument();
  });

  it('bao loi khi bo trong ten dang nhap va mat khau', async () => {
    mockUseAuth.mockReturnValue({ user: null, loading: false, login: vi.fn(), logout: vi.fn(), refreshMe: vi.fn() });
    const user = userEvent.setup();
    renderWithRouter(<LoginPage />);
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));
    expect(await screen.findByText('Vui lòng nhập tên đăng nhập')).toBeInTheDocument();
    expect(await screen.findByText('Vui lòng nhập mật khẩu')).toBeInTheDocument();
  });

  it('nut hien hoac an mat khau doi duoc loai input', async () => {
    mockUseAuth.mockReturnValue({ user: null, loading: false, login: vi.fn(), logout: vi.fn(), refreshMe: vi.fn() });
    const user = userEvent.setup();
    renderWithRouter(<LoginPage />);
    const pwd = screen.getByLabelText('Mật khẩu') as HTMLInputElement;
    expect(pwd.type).toBe('password');
    // Nút mắt của Ant Design nằm ngay sau ô mật khẩu, truy vấn lại sau mỗi lần bấm.
    const toggleIcon = () => document.querySelector('.ant-input-password-icon') as Element;
    expect(toggleIcon()).not.toBeNull();
    await user.click(toggleIcon());
    expect(pwd.type).toBe('text');
    await user.click(toggleIcon());
    await waitFor(() => expect(pwd.type).toBe('password'));
  });

  it('hien thi dung thong bao 401 sai thong tin', async () => {
    const user = userEvent.setup();
    mockUseAuth.mockReturnValue({
      user: null,
      loading: false,
      login: vi.fn().mockRejectedValue({ response: { status: 401, data: { code: 'INVALID_CREDENTIALS' } } }),
      logout: vi.fn(),
      refreshMe: vi.fn(),
    });
    renderWithRouter(<LoginPage />);
    await user.type(screen.getByLabelText('Tên đăng nhập'), 'sai01');
    await user.type(screen.getByLabelText('Mật khẩu'), 'sai02');
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));
    expect(await screen.findByText('Tên đăng nhập hoặc mật khẩu không đúng.')).toBeInTheDocument();
  });

  it('hien thi dung thong bao 429 qua nhieu lan thu', async () => {
    const user = userEvent.setup();
    mockUseAuth.mockReturnValue({
      user: null,
      loading: false,
      login: vi.fn().mockRejectedValue({ response: { status: 429, data: {} } }),
      logout: vi.fn(),
      refreshMe: vi.fn(),
    });
    renderWithRouter(<LoginPage />);
    await user.type(screen.getByLabelText('Tên đăng nhập'), 'khoa01');
    await user.type(screen.getByLabelText('Mật khẩu'), 'matkhau');
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));
    expect(await screen.findByText('Thử quá nhiều lần. Vui lòng đợi rồi thử lại.')).toBeInTheDocument();
  });

  it('hien thi dung thong bao tai khoan bi khoa', async () => {
    const user = userEvent.setup();
    mockUseAuth.mockReturnValue({
      user: null,
      loading: false,
      login: vi.fn().mockRejectedValue({ response: { status: 403, data: { code: 'ACCOUNT_LOCKED' } } }),
      logout: vi.fn(),
      refreshMe: vi.fn(),
    });
    renderWithRouter(<LoginPage />);
    await user.type(screen.getByLabelText('Tên đăng nhập'), 'khoa02');
    await user.type(screen.getByLabelText('Mật khẩu'), 'matkhau');
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));
    expect(await screen.findByText('Tài khoản đã bị khóa hoặc ngừng sử dụng.')).toBeInTheDocument();
  });

  it('hien thi dung thong bao mat mang', async () => {
    const user = userEvent.setup();
    mockUseAuth.mockReturnValue({
      user: null,
      loading: false,
      login: vi.fn().mockRejectedValue({ message: 'Network Error' }),
      logout: vi.fn(),
      refreshMe: vi.fn(),
    });
    renderWithRouter(<LoginPage />);
    await user.type(screen.getByLabelText('Tên đăng nhập'), 'kho01');
    await user.type(screen.getByLabelText('Mật khẩu'), 'matkhau');
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));
    expect(await screen.findByText('Không kết nối được máy chủ. Vui lòng kiểm tra mạng rồi thử lại.')).toBeInTheDocument();
  });

  it('trang quen mat khau luon hien thong bao chung sau khi gui', async () => {
    const user = userEvent.setup();
    mockPost.mockResolvedValue({ data: { message: 'Yêu cầu đã được gửi đến Kế toán tổng hợp' } });
    renderWithRouter(<ForgotPasswordPage />);
    expect(screen.getByRole('heading', { name: 'Quên mật khẩu' })).toBeInTheDocument();
    await user.type(screen.getByLabelText('Tên đăng nhập'), 'ten-khong-ton-tai');
    await user.click(screen.getByRole('button', { name: 'Gửi yêu cầu' }));
    await waitFor(() => expect(mockPost).toHaveBeenCalledWith('/auth/forgot-password', { username: 'ten-khong-ton-tai' }));
    // Thông báo chung, không tiết lộ tên đăng nhập có tồn tại hay không.
    expect(await screen.findByRole('status')).toHaveTextContent('Kế toán tổng hợp');
    expect(screen.getByRole('link', { name: 'Quay lại đăng nhập' })).toBeInTheDocument();
  });

  it('trang quen mat khau xu ly 429 bang thong bao tieng Viet', async () => {
    const user = userEvent.setup();
    mockPost.mockRejectedValue({ response: { status: 429, data: {} } });
    renderWithRouter(<ForgotPasswordPage />);
    await user.type(screen.getByLabelText('Tên đăng nhập'), 'kho01');
    await user.click(screen.getByRole('button', { name: 'Gửi yêu cầu' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Thử quá nhiều lần');
  });

  it('trang doi mat khau hien thi ten nguoi dung va 3 o nhap', () => {
    mockUseAuth.mockReturnValue({
      user: { id: '1', username: 'ketoan01', fullName: 'Kế toán', role: 'GENERAL_ACCOUNTANT', partnerId: null, permissions: [], mustChangePassword: true },
      loading: false,
      login: vi.fn(),
      logout: vi.fn(),
      refreshMe: vi.fn(),
    });
    renderWithRouter(<ChangePasswordPage />);
    expect(screen.getByRole('heading', { name: 'Đổi mật khẩu bắt buộc' })).toBeInTheDocument();
    expect(screen.getByText('ketoan01')).toBeInTheDocument();
    expect(screen.getByLabelText('Mật khẩu hiện tại')).toBeInTheDocument();
    expect(screen.getByLabelText('Mật khẩu mới')).toBeInTheDocument();
    expect(screen.getByLabelText('Nhập lại mật khẩu mới')).toBeInTheDocument();
  });
});
