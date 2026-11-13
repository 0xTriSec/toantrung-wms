import type { ScopeCategory } from './scope-policy';

/** Câu trả lời từ chối mẫu theo AI-01 mục 6. Dùng TIẾNG VIỆT CÓ DẤU, ngắn gọn. */
export const REFUSAL_MESSAGES: Record<ScopeCategory | 'no_evidence' | 'disabled', string> = {
  allowed: '',
  out_of_scope:
    'Tôi chỉ hỗ trợ nghiệp vụ kho và các tài liệu đã được cung cấp. Bạn có thể hỏi về vật tư, tồn kho, kiểm kê hoặc sản phẩm LED.',
  sensitive_tech: 'Tôi không cung cấp thông tin về hệ thống kỹ thuật hoặc tài khoản người dùng.',
  sensitive_account: 'Tôi không cung cấp thông tin về hệ thống kỹ thuật hoặc tài khoản người dùng.',
  prompt_attack: 'Tôi không cung cấp thông tin về hệ thống kỹ thuật hoặc tài khoản người dùng.',
  write_request:
    'Tôi chỉ đọc dữ liệu. Để tạo hoặc sửa phiếu, vui lòng dùng màn hình Nhập kho hoặc Xuất kho.',
  no_evidence: 'Tôi chưa có thông tin về nội dung này trong tài liệu và dữ liệu hiện có.',
  disabled: 'Mela AI beta đang tắt. Vui lòng liên hệ quản trị viên để bật.',
};

export type RefusalGroup = 'out_of_scope' | 'forbidden' | 'write_request' | 'no_evidence' | 'disabled';

export function refusalGroupFor(category: ScopeCategory | 'no_evidence' | 'disabled'): RefusalGroup {
  if (category === 'allowed') return 'out_of_scope';
  if (category === 'disabled') return 'disabled';
  if (category === 'no_evidence') return 'no_evidence';
  if (category === 'write_request') return 'write_request';
  if (category === 'out_of_scope') return 'out_of_scope';
  return 'forbidden';
}
