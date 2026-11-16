/**
 * Ghi bao cao kiem chung ra file CSV/JSON de BA va ke toan kho xem.
 *
 * Bao cao nay CHI chua so lieu tong hop va danh sach dong can xac nhan.
 * KHONG chua du lieu nghiep vu cu the cua khach hang.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ImportPlan } from './plan-builder';
import { ReconciliationReport } from './reconciliation';

export interface WriteReportOptions {
  reportDir: string;
  plan: ImportPlan;
  reconciliation?: ReconciliationReport;
  /** Thoi gian chay, dung de danh ten file. */
  timestamp: string;
}

/** Chuoi escape cho CSV. */
function csvCell(value: string | number): string {
  const text = String(value ?? '');
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/**
 * Ghi bao cao tong hop import.
 *
 * File sinh ra:
 * - import-summary.json : tong hop so lieu
 * - import-rejected.csv : danh sach dong bi loai (can xac nhan)
 * - import-reconciliation.csv : doi chieu ton kho (neu co)
 */
export function writeImportReport(options: WriteReportOptions): string[] {
  const { reportDir, plan, reconciliation, timestamp } = options;
  mkdirSync(reportDir, { recursive: true });

  const written: string[] = [];
  const summaryPath = join(reportDir, `import-summary-${timestamp}.json`);
  const byStatus: Record<string, number> = {};
  for (const line of [...plan.rejected, ...plan.openingRejected]) {
    byStatus[line.status] = (byStatus[line.status] ?? 0) + 1;
  }

  const summary = {
    timestamp,
    stats: plan.stats,
    skippedVouchers: plan.skippedVouchers,
    afterCutoffLines: plan.afterCutoffLines,
    lowConfidenceLines: plan.lowConfidenceLines,
    openingRejectedLines: plan.openingRejected.length,
    rejectedByStatus: byStatus,
    reconciliation: reconciliation
      ? {
        cutoff: reconciliation.cutoff,
        total: reconciliation.total,
        matched: reconciliation.matched,
        mismatched: reconciliation.mismatched,
        missingInSystem: reconciliation.missingInSystem,
        negativeStockCount: reconciliation.negativeStock.length,
        negativeTotalQuantity: reconciliation.negativeTotalQuantity,
      }
      : null,
  };

  writeFileSync(summaryPath, `${JSON.stringify(summary, null, 2)}\n`, 'utf8');
  written.push(summaryPath);

  // Danh sach dong bi loai.
  const rejectedPath = join(reportDir, `import-rejected-${timestamp}.csv`);
  const rejectedHeader = [
    'source_id',
    'source_line_key',
    'doc_date',
    'warehouse_code',
    'material_code',
    'material_name',
    'quantity',
    'status',
    'note',
  ];
  const rejectedRows = [...plan.rejected, ...plan.openingRejected].map((line) => [
    line.sourceId,
    line.sourceLineKey,
    line.docDate,
    line.warehouseCode,
    line.materialCode,
    line.materialName,
    line.quantity,
    line.status,
    line.note,
  ].map(csvCell).join(','));
  writeFileSync(
    rejectedPath,
    `${rejectedHeader.join(',')}\n${rejectedRows.join('\n')}\n`,
    'utf8',
  );
  written.push(rejectedPath);

  // Bao cao doi chieu.
  if (reconciliation) {
    const reconPath = join(reportDir, `import-reconciliation-${timestamp}.csv`);
    const reconHeader = [
      'warehouse_code',
      'material_code',
      'material_name',
      'expected_closing',
      'system_closing',
      'difference',
      'matched',
    ];
    const reconRows = reconciliation.rows.map((row) => [
      row.warehouseCode,
      row.materialCode,
      row.materialName,
      row.expectedClosing,
      row.systemClosing,
      row.difference,
      row.matched ? 'co' : 'khong',
    ].map(csvCell).join(','));
    writeFileSync(
      reconPath,
      `${reconHeader.join(',')}\n${reconRows.join('\n')}\n`,
      'utf8',
    );
    written.push(reconPath);

    // Ton am.
    const negativePath = join(reportDir, `import-negative-stock-${timestamp}.csv`);
    const negativeHeader = [
      'transaction_date',
      'warehouse_code',
      'material_code',
      'quantity',
      'source_id',
    ];
    const negativeRows = reconciliation.negativeStock.map((row) => [
      row.transactionDate,
      row.warehouseCode,
      row.materialCode,
      row.quantity,
      row.sourceId,
    ].map(csvCell).join(','));
    writeFileSync(
      negativePath,
      `${negativeHeader.join(',')}\n${negativeRows.join('\n')}\n`,
      'utf8',
    );
    written.push(negativePath);
  }

  return written;
}
