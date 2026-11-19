import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Header from './Header';

vi.mock('react-router-dom', async (orig) => {
  const actual = await orig<typeof import('react-router-dom')>();
  return { ...actual, useNavigate: () => vi.fn() };
});

const authState: any = { user: null };
vi.mock('../../features/auth/AuthContext', () => ({
  useAuth: () => ({ user: authState.user, logout: vi.fn() }),
}));

const statusState: any = { enabled: true, generalQaEnabled: false };
vi.mock('../../features/ai-assistant/aiService', () => ({
  getAiStatus: () => Promise.resolve({ enabled: statusState.enabled, docsOnlyMode: false, generalQaEnabled: statusState.generalQaEnabled ?? false }),
}));

vi.mock('../../features/ai-assistant/AiAssistantPanel', () => ({
  default: () => <div>Nguồn: a.md</div>,
}));

function setup() {
  return render(
    <MemoryRouter>
      <Header />
    </MemoryRouter>,
  );
}

describe('nút Mela AI beta trên thanh trên cùng', () => {
  beforeEach(() => {
    authState.user = null;
    statusState.enabled = true;
  });

  it('ẩn khi thiếu quyền ai:use', async () => {
    authState.user = { username: 'kinhdoanh01', fullName: 'Kinh doanh', role: 'SALES', permissions: ['outbound:view'] };
    setup();
    await screen.findAllByText('Kinh doanh');
    expect(screen.queryByRole('button', { name: 'Mela AI beta' })).not.toBeInTheDocument();
  });

  it('ẩn khi AI tắt (/ai/status enabled=false)', async () => {
    authState.user = { username: 'ketoankho01', fullName: 'Kế toán kho', role: 'WAREHOUSE_ACCOUNTANT', permissions: ['ai:use'] };
    statusState.enabled = false;
    setup();
    await screen.findAllByText('Kế toán kho');
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole('button', { name: 'Mela AI beta' })).not.toBeInTheDocument();
  });

  it('hiện khi có quyền và AI bật', async () => {
    authState.user = { username: 'ketoankho01', fullName: 'Kế toán kho', role: 'WAREHOUSE_ACCOUNTANT', permissions: ['ai:use'] };
    statusState.enabled = true;
    setup();
    expect(await screen.findByRole('button', { name: 'Mela AI beta' })).toBeInTheDocument();
  });
});
