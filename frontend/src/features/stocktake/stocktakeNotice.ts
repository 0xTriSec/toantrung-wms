export type PendingStatus = 'IN_PROGRESS' | 'PENDING_APPROVAL' | 'APPROVED' | string;

export interface PendingViewer {
  status: PendingStatus;
  canApprove: boolean;
  canManage: boolean;
  /** true neu nguoi xem chinh la nguoi da gui duyet (tam lay stockTakerId == userId). */
  isSubmitter?: boolean;
  /** Cho phep tu duyet dot do minh gui hay khong. Hanh vi backend hien tai: cho phep (true). */
  allowSelfApprove?: boolean;
  submitterName?: string | null;
  approverName?: string | null;
  approvedAt?: string | null;
}

export interface PendingNotice {
  kind: 'progress' | 'mine' | 'waiting-other' | 'waiting-general' | 'approved' | 'readonly';
  title: string;
  description: string;
}

function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
  return d.toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** Bang logic thong bao cho duyet theo vai tro (G2a). */
export function getPendingNotice(v: PendingViewer): PendingNotice {
  const allowSelf = v.allowSelfApprove ?? true;
  if (v.status === 'APPROVED') {
    if (v.approverName) {
      return {
        kind: 'approved',
        title: `Đã được duyệt bởi ${v.approverName}${v.approvedAt ? ` lúc ${fmtDate(v.approvedAt)}` : ''}`,
        description: 'Số liệu đợt này đã chốt, chỉ xem. Mọi điều chỉnh tồn (nếu có) thực hiện ở nghiệp vụ riêng.',
      };
    }
    return {
      kind: 'approved',
      title: 'Đợt đã duyệt, chỉ đọc',
      description: 'Số liệu đợt này đã chốt, chỉ xem. Mọi điều chỉnh tồn (nếu có) thực hiện ở nghiệp vụ riêng.',
    };
  }
  if (v.status === 'PENDING_APPROVAL') {
    if (v.canApprove && !(v.isSubmitter && !allowSelf)) {
      if (v.isSubmitter && allowSelf) {
        return {
          kind: 'mine',
          title: 'Bạn đã gửi duyệt, đợt này đang chờ bạn duyệt',
          description: 'Kiểm tra lại giải trình chênh lệch rồi duyệt để chốt số liệu đợt này.',
        };
      }
      return {
        kind: 'mine',
        title: 'Đợt này đang chờ bạn duyệt',
        description: 'Kiểm tra giải trình chênh lệch của Kế toán kho rồi duyệt để chốt số liệu.',
      };
    }
    if (v.canApprove && v.isSubmitter && !allowSelf) {
      return {
        kind: 'waiting-other',
        title: 'Bạn đã gửi duyệt đợt này; cần người có quyền duyệt khác xử lý',
        description: 'Theo quy định, người gửi duyệt không tự duyệt đợt của mình.',
      };
    }
    return {
      kind: 'waiting-general',
      title: 'Đã gửi duyệt, đang chờ Kế toán tổng hợp xem xét',
      description: v.submitterName
        ? `Đợt do ${v.submitterName} gửi duyệt. Kế toán kho không cần thao tác thêm.`
        : 'Kế toán kho không cần thao tác thêm ở bước này.',
    };
  }
  if (v.status === 'IN_PROGRESS') {
    if (v.canManage) {
      return {
        kind: 'progress',
        title: 'Đợt đang kiểm',
        description: 'Nhập số thực kiểm từng dòng, ghi lý do cho mọi chênh lệch, rồi gửi duyệt khi đủ 100%.',
      };
    }
    return {
      kind: 'readonly',
      title: 'Đợt đang kiểm',
      description: 'Tài khoản của bạn chỉ xem tiến độ đợt này.',
    };
  }
  if (!v.canManage && !v.canApprove) {
    return { kind: 'readonly', title: 'Chế độ chỉ xem', description: 'Tài khoản của bạn không có quyền kiểm kê.' };
  }
  return { kind: 'progress', title: 'Đợt kiểm kê', description: 'Theo dõi tiến độ và hoàn tất các bước còn lại.' };
}
