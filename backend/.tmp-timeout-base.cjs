/**
 * Áp cùng bộ timeout cho bản NỀN (E:\wms-baseline) để so sánh công bằng:
 * vấn đề timeout 15s là của MÔI TRƯỜNG (jsdom + 75 file song song), KHÔNG
 * phải của H2. Cả 2 bên phải có cùng bộ timeout thì mới so được.
 */
const fs = require('fs');
const path = require('path');

const ROOTS = ['E:/wms-baseline/frontend/src'];

const TARGETS = [
  ['features/inbound-voucher/inboundRegression.test.tsx', 60000],
  ['features/inbound-voucher/purchaseOrderRecovery.test.tsx', 60000],
  ['features/inbound-voucher/recoverySubmit.test.tsx', 60000],
  ['features/inbound-voucher/recoveryAdjust.test.tsx', 60000],
  ['features/inbound-voucher/recoveryCancelAndDate.test.tsx', 60000],
  ['features/supplier-portal/SupplierPortal.test.tsx', 45000],
  ['features/project-site/ProjectManagement.test.tsx', 45000],
];

function addTimeoutToFirstDescribe(src, timeout) {
  const idx = src.indexOf('describe(');
  if (idx === -1) return { out: src, ok: false };
  let depth = 0;
  let i = idx + 'describe'.length;
  while (i < src.length && src[i] !== '(') i += 1;
  const open = i;
  for (; i < src.length; i += 1) {
    const ch = src[i];
    if (ch === '(') depth += 1;
    else if (ch === ')') {
      depth -= 1;
      if (depth === 0) break;
    }
  }
  if (depth !== 0) return { out: src, ok: false };
  const body = src.slice(open + 1, i);
  if (/\},\s*\d[\d_]*\s*\)\s*;?\s*$/.test(body.trimEnd())) {
    return { out: src, ok: false, reason: 'đã có timeout' };
  }
  const newCall = `describe(${body.trimEnd()}, ${timeout})`;
  return { out: src.slice(0, open + 1) + newCall.slice('describe('.length) + src.slice(i + 1), ok: true };
}

for (const root of ROOTS) {
  for (const [rel, timeout] of TARGETS) {
    const p = path.join(root, rel);
    if (!fs.existsSync(p)) {
      console.log(`MISS  ${rel}`);
      continue;
    }
    const src = fs.readFileSync(p, 'utf8');
    const { out, ok, reason } = addTimeoutToFirstDescribe(src, timeout);
    if (!ok) {
      console.log(`SKIP  ${rel} (${reason || 'no describe'})`);
      continue;
    }
    fs.writeFileSync(p, out);
    console.log(`OK    ${rel} -> ${timeout}ms`);
  }
}
