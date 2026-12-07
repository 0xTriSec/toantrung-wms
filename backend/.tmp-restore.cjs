/**
 * Khôi phục file từ git theo cách AN TOÀN BYTE (git show > file trong PowerShell
 * ghi UTF-16 LE -> esbuild/oxc báo "File appears to be binary").
 *
 * Dùng git cat-file + fs.writeFileSync với buffer gốc -> giữ nguyên encoding UTF-8.
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const REPO = 'E:/toantrung-wms';
const DEST_ROOT = 'E:/wms-baseline';

const files = [
  'frontend/src/features/audit-log/auditLogservice.ts',
  'frontend/src/features/inbound-voucher/ReceiptDetailModal.tsx',
  'frontend/src/features/inbound-voucher/InboundVoucherDetailPage.tsx',
  'frontend/src/features/outbound-voucher/OutboundList.tsx',
];

for (const f of files) {
  const buf = execFileSync('git', ['show', `HEAD:${f}`], {
    cwd: REPO,
    encoding: 'buffer',
    maxBuffer: 50 * 1024 * 1024,
  });
  const dest = path.join(DEST_ROOT, f);
  fs.writeFileSync(dest, buf);
  const head = [...buf.subarray(0, 3)];
  console.log(
    `restored ${f}: len=${buf.length} firstBytes=${head.join(',')} ${
      head[0] === 0xef ? '(UTF-8 BOM)' : '(UTF-8 no BOM)'
    }`,
  );
}
