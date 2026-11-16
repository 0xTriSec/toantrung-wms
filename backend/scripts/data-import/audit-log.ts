/**
 * Nhat ky kiem toan cho cong cu nha du lieu that.
 *
 * Yeu cau theo docs/02-design/data-import-design.md muc 11:
 * "Moi lan chay ghi: nguoi chay, thoi diem, tham so (--cutoff, --mapping,
 *  checksum da xac minh), so dong ghi, so dong loi, database dich".
 *
 * Dung bang `AuditLog` co san trong schema (khong can migration) - `detail`
 * la kieu Json nen luu duoc toan bo tham so va ket qua.
 */
import { PrismaClient } from '@prisma/client';

export type ImportRunMode = 'dry-run' | 'apply' | 'rollback';

export interface ImportRunAudit {
  /** Tai khoan chay lenh (null khi khong tim thay trong DB). */
  actorId: string | null;
  /** Ten tai khoan nhu nguoi chay nhap tren CLI. */
  actorName: string;
  mode: ImportRunMode;
  /** Database dich. */
  database: string;
  /** Duong dan thu muc du lieu Excel. */
  dataDir: string;
  /** Ngay chot dung de lap ke hoach. */
  cutoff: string;
  /** Duong dan file bang anh xa (null neu dung file mac dinh). */
  mappingPath: string | null;
  /** So file da xac minh khop checksum. */
  checksumFilesVerified: number;
  /** Tham so tach kho ghi ton dau. */
  openingWarehouse: string;
  /** Co ghi ton dau hay khong. */
  includeOpeningBalance: boolean;
  /** So dong doc duoc tu file nguon. */
  readLines: number;
  /** So dong se/da ghi. */
  postedLines: number;
  /** So dong bi loai. */
  rejectedLines: number;
  /** So dong ton dau bi loai (khong nam trong rejectedLines de giu bat bien thong ke). */
  openingRejectedLines?: number;
  /** So phieu ghi moi. */
  postedVouchers: number;
  /** So phieu bi replay (da co san). */
  replayedVouchers: number;
  /** So phieu that bai. */
  failedVouchers: number;
  /** Thoi gian chay (ms). */
  durationMs: number;
  /** Danh sach ma loi gom lai. */
  errorCodes: { code: string; count: number }[];
  /** So movement da xoa (chi dung cho che do rollback). */
  deletedTransactions?: number;
  /** So dong ton kho da tinh lai (chi dung cho che do rollback). */
  recalculatedBalances?: number;
  /** Chuoi xac nhan do nguoi chay nhap (chi ghi co y nghia khi apply/rollback). */
  confirm?: string;
}

const AUDIT_ACTION_IMPORT = 'data-import.run';

/**
 * Ghi mot ban ghi kiem toan.
 *
 * Khong nem loi: audit log la thong tin phu, khong duoc lam that bai ca len
 * chay import. Loi se duoc ghi ra console va bo qua.
 */
export async function writeImportAudit(
  prisma: PrismaClient,
  audit: ImportRunAudit,
): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        actorId: audit.actorId,
        action: AUDIT_ACTION_IMPORT,
        entity: 'ImportRun',
        detail: {
          mode: audit.mode,
          actorName: audit.actorName,
          database: audit.database,
          dataDir: audit.dataDir,
          cutoff: audit.cutoff,
          mappingPath: audit.mappingPath,
          checksumFilesVerified: audit.checksumFilesVerified,
          openingWarehouse: audit.openingWarehouse,
          includeOpeningBalance: audit.includeOpeningBalance,
          readLines: audit.readLines,
          postedLines: audit.postedLines,
          rejectedLines: audit.rejectedLines,
          openingRejectedLines: audit.openingRejectedLines ?? 0,
          postedVouchers: audit.postedVouchers,
          replayedVouchers: audit.replayedVouchers,
          failedVouchers: audit.failedVouchers,
          durationMs: audit.durationMs,
          errorCodes: audit.errorCodes,
          deletedTransactions: audit.deletedTransactions ?? null,
          recalculatedBalances: audit.recalculatedBalances ?? null,
        },
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`  CANH BAO: khong ghi duoc nhat ky kiem toan: ${message}`);
  }
}

/**
 * Gom cac ma loi thanh so luong de ghi vao nhat ky.
 */
export function summarizeErrorCodes(
  errors: { code: string }[],
): { code: string; count: number }[] {
  const grouped = new Map<string, number>();
  for (const error of errors) {
    grouped.set(error.code, (grouped.get(error.code) ?? 0) + 1);
  }
  return [...grouped.entries()]
    .map(([code, count]) => ({ code, count }))
    .sort((left, right) => right.count - left.count);
}
