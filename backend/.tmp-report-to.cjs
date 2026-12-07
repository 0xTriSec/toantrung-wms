/**
 * Báo cáo timeout của từng `it(...)` trong các file test FE nặng.
 * Dùng để đối chiếu 2 bên (nền vs H2) và phát hiện `it` chưa có timeout.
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

function findIts(src) {
  const out = [];
  const re = /\b(?:it|test)\s*\(/g;
  let m;
  while ((m = re.exec(src)) !== null) {
    if (src[m.index + m[0].length - 1] !== '(') continue;
    const lineStart = src.lastIndexOf('\n', m.index) + 1;
    const prefix = src.slice(lineStart, m.index).trimStart();
    if (prefix.startsWith('//') || prefix.startsWith('*')) continue;
    let depth = 0;
    let i = m.index + m[0].length - 1;
    for (; i < src.length; i += 1) {
      const ch = src[i];
      if (ch === '(') depth += 1;
      else if (ch === ')') {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    if (depth !== 0) continue;
    const body = src.slice(m.index + m[0].length, i);
    const mm = /,\s*(\d[\d_]*)\s*$/.exec(body.trimEnd());
    out.push({ name: m[0], timeout: mm ? Number(mm[1].replace(/_/g, '')) : null });
  }
  return out;
}

for (const root of ROOTS) {
  console.log(`\n### ${root}`);
  for (const rel of TARGETS) {
    const p = path.join(root, rel);
    if (!fs.existsSync(p)) {
      console.log(`  MISS ${rel}`);
      continue;
    }
    const its = findIts(fs.readFileSync(p, 'utf8'));
    const missing = its.filter((x) => x.timeout === null).length;
    const values = [...new Set(its.map((x) => x.timeout))].join(',');
    console.log(
      `  ${rel.split('/').pop().padEnd(34)} its=${String(its.length).padStart(2)} timeouts=[${values}] chuaCo=${missing}`,
    );
  }
}
