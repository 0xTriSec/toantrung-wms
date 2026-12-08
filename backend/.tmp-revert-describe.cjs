/**
 * Gỡ timeout ở mức `describe(...)` (vô hiệu với các `it` bên trong),
 * để chuyển sang đặt timeout ở từng `it(...)`.
 */
const fs = require('fs');
const path = require('path');

const ROOTS = process.argv.slice(2);

const TARGETS = [
  'features/inbound-voucher/inboundRegression.test.tsx',
  'features/inbound-voucher/purchaseOrderRecovery.test.tsx',
  'features/inbound-voucher/recoverySubmit.test.tsx',
  'features/inbound-voucher/recoveryAdjust.test.tsx',
  'features/inbound-voucher/recoveryCancelAndDate.test.tsx',
  'features/supplier-portal/SupplierPortal.test.tsx',
  'features/project-site/ProjectManagement.test.tsx',
];

for (const root of ROOTS) {
  for (const rel of TARGETS) {
    const p = path.join(root, rel);
    if (!fs.existsSync(p)) continue;
    let src = fs.readFileSync(p, 'utf8');
    const before = src;
    // `}, 60000);` -> `});`  (chỉ ở cuối file, là đóng của describe)
    src = src.replace(/\},\s*(60000|45000)\);(\s*)$/, '});$2');
    if (src !== before) {
      fs.writeFileSync(p, src);
      console.log(`REVERT ${rel}`);
    } else {
      console.log(`no-op  ${rel}`);
    }
  }
}
