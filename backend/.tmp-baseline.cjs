/**
 * Tạo "commit nền" (baseline) để so sánh FE test: bản nền = code trước H2.
 *
 * Bước B1: chạy vitest 3 lần trên nền và 3 lần trên nhánh H2, so tên test đỏ.
 *
 * Cách làm: trong bản sao E:\wms-baseline, revert đúng các mảng H2:
 *  - auditLogservice.ts : bỏ import auditActions, actionGroup param, map STATUS_CHANGE, statusChangeSummary
 *  - ReceiptDetailModal / InboundVoucherDetailPage : bỏ <ActivityHistoryTab>
 *  - OutboundList : bỏ tab ActivityHistoryTab
 *  - xoá ActivityHistoryTab.tsx + auditActions.ts
 */
const fs = require('fs');
const path = require('path');

const ROOT = 'E:/wms-baseline/frontend/src';
const report = [];

function edit(rel, fn) {
  const p = path.join(ROOT, rel);
  let s = fs.readFileSync(p, 'utf8');
  const before = s;
  s = fn(s);
  if (s !== before) {
    fs.writeFileSync(p, s);
    report.push(`patched ${rel}`);
  } else {
    report.push(`NO-OP   ${rel}`);
  }
}

// 1) auditLogservice.ts
edit('features/audit-log/auditLogservice.ts', (s) => {
  s = s.replace(
    /import \{\n  ALL_INBOUND_AUDIT_ACTIONS,[\s\S]*?\} from "\.\/auditActions";\n/,
    '',
  );
  s = s.replace(
    /  \/\*\*\n   \* Nhóm hành động \(H2 — BA 2026-12-06\)\.[\s\S]*?actionGroup\?: AuditActionGroup;\n/,
    '',
  );
  s = s.replace(
    /  \/\*\*\n   \* H2 \(BA 2026-12-06\): hành động CHUYỂN TRẠNG THÁI phiếu nhập\.[\s\S]*?if \(upper\.includes\("STATUS_CHANGE"\)\) return "edit";\n/,
    '',
  );
  s = s.replace(
    /  \/\*\*\n   \* H2 \(BA 2026-12-06\): hành động CHUYỂN TRẠNG THÁI phiếu nhập\.\n   \*\n   \* BE ghi `detail\.statusChange[\s\S]*?const statusChangeSummary =\n[\s\S]*?      : "";\n/,
    '',
  );
  s = s.replace(
    /    : statusChangeSummary\n      \? statusChangeSummary\n      : afterStatus\n        \? `Trạng thái: \$\{viStatus\(afterStatus\)\}`\n        : cancelReason \|\| rejectReason \|\| note \|\| "—";/,
    '    : afterStatus\n      ? `Trạng thái: ${viStatus(afterStatus)}`\n      : cancelReason || rejectReason || note || "—";',
  );
  s = s.replace('    statusChange?.reason?.trim() ||\n', '');
  s = s.replace(
    '      ...(params.actionGroup ? { actionGroup: params.actionGroup } : {}),\n',
    '',
  );
  return s;
});

// 2) ReceiptDetailModal.tsx — bỏ tab ActivityHistoryTab
edit('features/inbound-voucher/ReceiptDetailModal.tsx', (s) => {
  s = s.replace(/import ActivityHistoryTab from "\.\.\/audit-log\/ActivityHistoryTab";\n/g, '');
  s = s.replace(
    /[\s\S]*?<ActivityHistoryTab[\s\S]*?\/>/,
    '',
  );
  return s;
});

// 3) InboundVoucherDetailPage.tsx
edit('features/inbound-voucher/InboundVoucherDetailPage.tsx', (s) => {
  s = s.replace(/import ActivityHistoryTab from "\.\.\/audit-log\/ActivityHistoryTab";\n/g, '');
  s = s.replace(/[\s\S]*?<ActivityHistoryTab[\s\S]*?\/>/, '');
  return s;
});

// 4) OutboundList.tsx — revert về bản gốc (không có Tabs)
edit('features/outbound-voucher/OutboundList.tsx', (s) => {
  s = s.replace(/import \{ Button, Modal, Space, Tabs \} from "antd";/, 'import { Button, Modal, Space } from "antd";');
  s = s.replace(/import ActivityHistoryTab from "\.\.\/audit-log\/ActivityHistoryTab";\n/g, '');
  s = s.replace(
    /        \{!selected \? null : \(\n          <Tabs[\s\S]*?          \/>\n        \)\}/,
    `        {!selected ? null : (
          <div style={{ background: '#fff', borderRadius: 24, padding: 24, boxShadow: '0 1px 6px rgb(15 60 107 / 8%)', overflowX: 'auto' }}>`,
  );
  return s;
});

// 5) xoá file H2 mới
for (const f of [
  'features/audit-log/ActivityHistoryTab.tsx',
  'features/audit-log/auditActions.ts',
]) {
  const p = path.join(ROOT, f);
  if (fs.existsSync(p)) {
    fs.unlinkSync(p);
    report.push(`deleted ${f}`);
  }
}

console.log(report.join('\n'));
