const fs = require('fs');
const path = require('path');

const files = [
  'src/routes/AppRoutes.test.tsx',
  'src/features/inbound-voucher/recoveryCancelAndDate.test.tsx',
  'src/features/audit-log/auditLogRecovery.test.ts',
  'src/features/outbound-voucher/outboundApproveConfirm.test.tsx',
];

for (const rel of files) {
  for (const [tag, root] of [
    ['ORIG', 'E:/toantrung-wms/frontend'],
    ['BASE', 'E:/wms-baseline/frontend'],
  ]) {
    const p = path.join(root, rel);
    if (!fs.existsSync(p)) {
      console.log(`${tag} ${rel}: MISSING`);
      continue;
    }
    const buf = fs.readFileSync(p);
    // Tìm byte 0x00 (null) -> phổ biến nhất khiến esbuild coi là binary
    const nulls = [];
    for (let i = 0; i < buf.length; i += 1) if (buf[i] === 0) nulls.push(i);
    console.log(
      `${tag} ${rel}: len=${buf.length} nulls=${nulls.length}` +
        (nulls.length ? ` firstAt=${nulls.slice(0, 5).join(',')}` : ''),
    );
  }
  console.log('');
}
