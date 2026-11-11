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

const statusState: any = { enabled: true };
vi.mock('../../features/ai-assistant/aiService', () => ({
  getAiStatus: () => Promise.resolve({ enabled: statusState.enabled, docsOnlyMode: false }),
}));

vi.mock('../../features/ai-assistant/AiAssistantPanel', () => ({
  default: () => <div>Nguon: a.md</div>,
}));

function setup() {
  return render(
    <MemoryRouter>
      <Header />
    </MemoryRouter>,
  );
}

describe('nut Tro ly AI tren thanh tren cung', () => {
  beforeEach(() => {
    authState.user = null;
    statusState.enabled = true;
  });

  it('an khi thieu quyen ai:use', async () => {
    authState.user = { username: 'kinhdoanh01', fullName: 'Kinh doanh', role: 'SALES', permissions: ['outbound:view'] };
    setup();
    await screen.findByText('Kinh doanh');
    expect(screen.queryByRole('button', { name: 'Tro ly AI' })).not.toBeInTheDocument();
  });

  it('an khi AI tat (/ai/status enabled=false)', async () => {
    authState.user = { username: 'ketoankho01', fullName: 'Ke toan kho', role: 'WAREHOUSE_ACCOUNTANT', permissions: ['ai:use'] };
    statusState.enabled = false;
    setup();
    await screen.findByText('Ke toan kho');
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole('button', { name: 'Tro ly AI' })).not.toBeInTheDocument();
  });

  it('hien khi co quyen va AI bat', async () => {
    authState.user = { username: 'ketoankho01', fullName: 'Ke toan kho', role: 'WAREHOUSE_ACCOUNTANT', permissions: ['ai:use'] };
    statusState.enabled = true;
    setup();
    expect(await screen.findByRole('button', { name: 'Tro ly AI' })).toBeInTheDocument();
  });
});
