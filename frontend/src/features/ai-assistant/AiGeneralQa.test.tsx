import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import AiAssistantPanel from './AiAssistantPanel';
import AiSettingsCard from './AiSettingsCard';
import * as svc from './aiService';

vi.mock('./aiService', () => ({
  getAiStatus: vi.fn(),
  postAiChat: vi.fn(),
  getAiSettings: vi.fn(),
  patchAiSettings: vi.fn(),
  reindexAiKnowledge: vi.fn(),
}));

describe('General QA — nhãn và an toàn UI', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    (svc.getAiStatus as any).mockResolvedValue({ enabled: true, docsOnlyMode: false, generalQaEnabled: true });
  });

  it('hiển thị nhãn kiến thức chung + lời nhắc, ẩn Nguồn khi answerMode=general', async () => {
    (svc.postAiChat as any).mockResolvedValue({
      answer: 'Tokyo là thủ đô Nhật Bản.',
      sources: [],
      tables: [],
      refused: false,
      refusalGroup: null,
      answerMode: 'general',
      usage: null,
    });
    render(<AiAssistantPanel />);
    const input = await screen.findByLabelText('Nhập câu hỏi cho Mela AI beta');
    fireEvent.change(input, { target: { value: 'Thủ đô Nhật Bản?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Gửi câu hỏi' }));
    expect(await screen.findByText('Kiến thức chung, không dựa trên dữ liệu công ty')).toBeInTheDocument();
    expect(screen.getByText(/Hãy kiểm chứng với nguồn tin cậy/)).toBeInTheDocument();
    expect(screen.queryByText(/Nguồn:/)).not.toBeInTheDocument();
  });

  it('placeholder cảnh báo không nhập nội bộ khi chế độ bật', async () => {
    render(<AiAssistantPanel />);
    const input = await screen.findByLabelText('Nhập câu hỏi cho Mela AI beta');
    expect(input.getAttribute('placeholder')).toMatch(/đừng nhập thông tin nội bộ/i);
  });

  it('AiSettingsCard chỉ đọc trạng thái hỏi chung từ /ai/status', async () => {
    (svc.getAiSettings as any).mockResolvedValue({
      id: 'singleton', enabled: true, docsOnlyMode: false,
      dailyLimitPerUser: 50, dailyTokenBudget: 500000, model: 'm', updatedBy: null, updatedAt: '',
    });
    (svc.getAiStatus as any).mockResolvedValue({ enabled: true, docsOnlyMode: false, generalQaEnabled: false });
    render(<AiSettingsCard />);
    await waitFor(() => expect(screen.getByText(/Chế độ hỏi chung: Tắt/)).toBeInTheDocument());
    expect(screen.getByText(/chỉ đọc/)).toBeInTheDocument();
    expect(screen.queryByText(/Giới hạn\/người\/ngày/)).not.toBeInTheDocument();
    expect(screen.queryByText(/7 ngày:/)).not.toBeInTheDocument();
  });
});
