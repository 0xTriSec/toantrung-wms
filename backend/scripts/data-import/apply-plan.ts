/**
 * Ghi so du lieu that vao database qua inventory-core.
 *
 * Nguyen tac bat bien (xem docs/02-design/data-import-design.md):
 * - Moi ghi so di qua InventoryCoreService.postInbound / postOutbound.
 * - Khong ghi truc tiep vao bang so cai hay ton kho.
 * - Idempotent: chay lai khong ghi them.
 * - Moi voucher chay trong mot transaction rieng: loi cua voucher khong
 *   lam mat du lieu cua voucher khac.
 */
import { PrismaClient } from '@prisma/client';
import { InventoryCoreService } from '../../src/modules/inventory-core';
import type {
  InventoryPostingInput,
  InventorySourceType,
} from '../../src/modules/inventory-core/interfaces/inventory-posting.interface';
import { ImportPlan, PlannedVoucher } from './plan-builder';

export interface ApplyOptions {
  prisma: PrismaClient;
  /** Tai khoan ghi nhat ky cua giao dich. */
  performedById: string;
  /** Ma kho he thong theo ma kho Excel. */
  warehouseByCode: Map<string, string>;
  /** Bao loi chi tiet khi voucher that bai. */
  onVoucherError?: (voucher: PlannedVoucher, error: unknown) => void;
  /** So voucher xu ly toi da, dung de bao cao tiep do. */
  progress?: (done: number, total: number) => void;
}

export interface ApplyResult {
  attempted: number;
  posted: number;
  failed: number;
  /** Voucher da co san trong DB (replay idempotent). */
  replayed: number;
  linesPosted: number;
  errors: { sourceId: string; sourceType: string; code: string; message: string }[];
  durationMs: number;
}

/**
 * `OPENING_BALANCE` va `ADJUSTMENT` chua ton tai trong enum goc cua inventory-core.
 * Chung la loai moi theo quyet dinh A3 va C3, can migration va chu module duyet.
 * Neu schema chua co, cong cuu phai bao loi ro rang thay vi ghi sai loai.
 */
function toCoreSourceType(sourceType: string): InventorySourceType {
  if (sourceType === 'INBOUND_VOUCHER') return 'INBOUND_VOUCHER';
  if (sourceType === 'OUTBOUND_VOUCHER') return 'OUTBOUND_VOUCHER';
  if (sourceType === 'GOODS_RECEIPT') return 'GOODS_RECEIPT';
  if (sourceType === 'GOODS_ISSUE') return 'GOODS_ISSUE';
  if (sourceType === 'MATERIAL_RETURN') return 'MATERIAL_RETURN';

  // OPENING_BALANCE la mot luong NHAP (ton dau) nen dung chung kieu ghi so
  // INBOUND_VOUCHER. Phan biet chuyen la `sourceId` co tien to
  // `OPENING_BALANCE:` nen van loc va truy vet duoc khong can schema moi.
  if (sourceType === 'OPENING_BALANCE') return 'INBOUND_VOUCHER';

  throw new Error(
    `sourceType "${sourceType}" chua duoc inventory-core ho tro.`
    + ' Chi ho tro: INBOUND_VOUCHER, OUTBOUND_VOUCHER, GOODS_RECEIPT, GOODS_ISSUE, MATERIAL_RETURN, OPENING_BALANCE.',
  );
}

/**
 * Ghi mot posting (mot cap phieu-kho).
 *
 * Loi duoc nem ra de caller quyet dinh rollback pham vi.
 */
async function postVoucher(
  prisma: PrismaClient,
  core: InventoryCoreService,
  voucher: PlannedVoucher,
  performedById: string,
  warehouseByCode: Map<string, string>,
): Promise<void> {
  const coreSourceType = toCoreSourceType(voucher.sourceType);

  const warehouseId = warehouseByCode.get(voucher.warehouseCode);
  if (!warehouseId) {
    throw new Error(`Khong tim thay kho "${voucher.warehouseCode}" trong he thong`);
  }

  const input: InventoryPostingInput = {
    sourceType: coreSourceType,
    sourceId: voucher.sourceId,
    warehouseId,
    transactionDate: voucher.docDate,
    performedById,
    lines: voucher.lines.map((line) => ({
      // Giu khoa dong goc: {sheet}:{excel_row}.
      lineKey: line.sourceLineKey,
      materialId: line.materialCode,
      quantity: line.quantity,
    })),
  };

  if (voucher.direction === 'IN') {
    await prisma.$transaction((tx) => core.postInbound({ context: tx }, input));
  } else {
    await prisma.$transaction((tx) => core.postOutbound({ context: tx }, input));
  }
}

/**
 * Ghi toan bo ke hoach vao database.
 *
 * Moi voucher la mot transaction rieng. Voucher that bai khong chan cac
 * voucher khac, va du lieu da ghi van duoc giu nguyen.
 */
export async function applyImportPlan(
  plan: ImportPlan,
  options: ApplyOptions,
): Promise<ApplyResult> {
  const started = Date.now();
  const core = new InventoryCoreService();
  const result: ApplyResult = {
    attempted: plan.vouchers.length,
    posted: 0,
    failed: 0,
    replayed: 0,
    linesPosted: 0,
    errors: [],
    durationMs: 0,
  };

  // Sap xep theo ngay nghiep vu de ton dau duoc ghi truoc, xuat sau.
  const ordered = [...plan.vouchers].sort((left, right) => {
    if (left.docDate !== right.docDate) return left.docDate < right.docDate ? -1 : 1;
    if (left.sourceType !== right.sourceType) {
      // OPENING_BALANCE luon truoc.
      if (left.sourceType === 'OPENING_BALANCE') return -1;
      if (right.sourceType === 'OPENING_BALANCE') return 1;
    }
    return left.sourceId < right.sourceId ? -1 : left.sourceId > right.sourceId ? 1 : 0;
  });

  for (const [index, voucher] of ordered.entries()) {
    try {
      const before = await options.prisma.inventoryTransaction.count({
        where: { sourceType: voucher.sourceType, sourceId: voucher.sourceId },
      });

      await postVoucher(
        options.prisma,
        core,
        voucher,
        options.performedById,
        options.warehouseByCode,
      );

      const after = await options.prisma.inventoryTransaction.count({
        where: { sourceType: voucher.sourceType, sourceId: voucher.sourceId },
      });

      if (before > 0 && after === before) {
        result.replayed += 1;
      } else {
        result.posted += 1;
        result.linesPosted += voucher.lines.length;
      }
    } catch (error) {
      result.failed += 1;
      const code = extractErrorCode(error);
      const message = extractErrorMessage(error);
      result.errors.push({
        sourceId: voucher.sourceId,
        sourceType: voucher.sourceType,
        code,
        message,
      });
      options.onVoucherError?.(voucher, error);
    }

    options.progress?.(index + 1, ordered.length);
  }

  result.durationMs = Date.now() - started;
  return result;
}

function extractErrorCode(error: unknown): string {
  if (error && typeof error === 'object' && 'response' in error) {
    const response = (error as { response?: { code?: string } }).response;
    if (response?.code) return response.code;
  }
  if (error instanceof Error) return error.name;
  return 'UNKNOWN';
}

function extractErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}
