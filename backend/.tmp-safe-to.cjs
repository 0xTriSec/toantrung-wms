/**
 * Đặt timeout cho `it(...)` bằng cách CHÈN TRƯỚC dấu `)` đóng lời gọi.
 *
 * An toàn: không dùng regex thay thế chuỗi; quét cân bằng ngoặc từng ký tự
 * và chèn text tại đúng vị trí. Nếu file đã có timeout -> bỏ qua.
 */
const fs = require('fs');
const path = require('path');

const ROOT = process.argv[2];
const TIMEOUT = Number(process.argv[3] ?? 60000);

const TARGETS = [
  'features/inbound-voucher/purchaseOrderRecovery.test.tsx',
  'features/inbound-voucher/recoverySubmit.test.tsx',
  'features/inbound-voucher/recoveryCancelAndDate.test.tsx',
];

function findItCalls(src) {
  const calls = [];
  const re = /\b(?:it|test)\s*\(/g;
  let m;
  while ((m = re.exec(src)) !== null) {
    const parenIdx = m.index + m[0].length - 1;
    if (src[parenIdx] !== '(') continue;
    const lineStart = src.lastIndexOf('\n', m.index) + 1;
    const prefix = src.slice(lineStart, m.index).trimStart();
    if (prefix.startsWith('//') || prefix.startsWith('*')) continue;
    let depth = 0;
    let i = parenIdx;
    for (; i < src.length; i += 1) {
      const ch = src[i];
      if (ch === '(') depth += 1;
      else if (ch === ')') {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    if (depth !== 0) continue;
    calls.push({ parenIdx, closeIdx: i, body: src.slice(parenIdx + 1, i) });
  }
  return calls;
}

for (const rel of TARGETS) {
  const p = path.join(ROOT, rel);
  if (!fs.existsSync(p)) {
    console.log(`MISS ${rel}`);
    continue;
  }
  const src = fs.readFileSync(p, 'utf8');
  const calls = findItCalls(src);
  const edits = [];
  for (const c of calls) {
    const trailing = c.body.trimEnd();
    // Đã có tham số timeout? -> giữ nguyên.
    if (/,\s*\d[\d_]*\s*$/.test(trailing)) continue;
    // Chèn `, TIMEOUT` ngay trước dấu `)` đóng.
    edits.push({ at: c.closeIdx, text: `, ${TIMEOUT}` });
  }
  let out = src;
  for (const e of edits.reverse()) {
    out = out.slice(0, e.at) + e.text + out.slice(e.at);
  }
  fs.writeFileSync(p, out);
  console.log(`OK   ${rel} -> ${edits.length} it() thêm timeout ${TIMEOUT}ms`);
}
