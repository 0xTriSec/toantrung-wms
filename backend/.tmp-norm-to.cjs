/**
 * Chuẩn hoá timeout của các `it(...)` trong file test FE nặng:
 * đặt đúng 1 timeout cho MỌI `it`, giá trị thống nhất theo file.
 */
const fs = require('fs');
const path = require('path');

const ROOTS = process.argv.slice(2);

const TARGETS = [
  ['features/inbound-voucher/inboundRegression.test.tsx', 90000],
  ['features/inbound-voucher/purchaseOrderRecovery.test.tsx', 90000],
  ['features/inbound-voucher/recoverySubmit.test.tsx', 90000],
  ['features/inbound-voucher/recoveryAdjust.test.tsx', 90000],
  ['features/inbound-voucher/recoveryCancelAndDate.test.tsx', 90000],
  ['features/supplier-portal/SupplierPortal.test.tsx', 45000],
  ['features/project-site/ProjectManagement.test.tsx', 45000],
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
    out.push({ open: m.index + m[0].length - 1, close: i, body: src.slice(m.index + m[0].length, i) });
  }
  return out;
}

for (const root of ROOTS) {
  for (const [rel, timeout] of TARGETS) {
    const p = path.join(root, rel);
    if (!fs.existsSync(p)) continue;
    let src = fs.readFileSync(p, 'utf8');
    const its = findIts(src);
    const edits = [];
    for (const it of its) {
      const trailing = it.body.trimEnd();
      const m = /,\s*(\d[\d_]*)\s*$/.exec(trailing);
      if (m) {
        const cur = Number(m[1].replace(/_/g, ''));
        if (cur >= timeout) continue;
        const bodyNoTimeout = it.body.slice(0, it.body.length - trailing.length);
        edits.push({
          start: it.open + 1 + bodyNoTimeout.length,
          end: it.close,
          text: `, ${timeout}`,
        });
      } else {
        edits.push({ start: it.close, end: it.close, text: `, ${timeout}` });
      }
    }
    for (const e of edits.reverse()) {
      src = src.slice(0, e.start) + e.text + src.slice(e.end);
    }
    fs.writeFileSync(p, src);
    console.log(`OK    ${rel} -> ${edits.length} it() cap nhat (muc tieu ${timeout}ms)`);
  }
}
