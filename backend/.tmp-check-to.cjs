/**
 * Kiểm tra trạng thái timeout của các `it(...)` trong file test nặng:
 * - có timeout không
 * - có bị áp 2 lần không (vd `}, 60000, 60000)`)
 */
const fs = require('fs');
const path = require('path');

const ROOT = process.argv[2];
const TARGETS = [
  'features/inbound-voucher/inboundRegression.test.tsx',
  'features/inbound-voucher/purchaseOrderRecovery.test.tsx',
  'features/inbound-voucher/recoverySubmit.test.tsx',
  'features/inbound-voucher/recoveryAdjust.test.tsx',
  'features/inbound-voucher/recoveryCancelAndDate.test.tsx',
  'features/supplier-portal/SupplierPortal.test.tsx',
  'features/project-site/ProjectManagement.test.tsx',
];

for (const rel of TARGETS) {
  const p = path.join(ROOT, rel);
  if (!fs.existsSync(p)) {
    console.log(`MISS ${rel}`);
    continue;
  }
  const src = fs.readFileSync(p, 'utf8');
  const doubles = (src.match(/,\s*\d[\d_]*\s*,\s*\d[\d_]*\s*\)/g) || []).length;
  const its = (src.match(/\b(?:it|test)\s*\(/g) || []).length;
  const withTimeout = (src.match(/\},\s*(?:60000|45000)\s*\)/g) || []).length;
  const stray = (src.match(/\}\s*,\s*(?:60000|45000)\s*\)\s*;/g) || []).length;
  console.log(
    `${rel}: its=${its} withTimeout=${withTimeout} doubles=${doubles} describeLevel=${stray}`,
  );
}
