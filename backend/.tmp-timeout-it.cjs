/**
 * Đặt timeout RIÊNG cho từng `it(...)` trong các file test FE nặng.
 *
 * VÌ SAO (BA yêu cầu 2026-12-07, việc 1 của Bước B):
 *   22 test FE có thời gian chạy 8–28s (jsdom + render form/drawer/modal AntD).
 *   Khi vitest chạy SONG SONG 75 file trên máy dev tải nặng, các test này vượt
 *   mốc `testTimeout: 15000` mặc định -> ĐỎ GIẢ (timeout), DỦ chạy riêng thì xanh.
 *
 *   LƯU Ý KỸ THUẬT: timeout truyền cho `describe(name, fn, timeout)` KHÔNG áp
 *   cho các `it` bên trong — Vitest chỉ dùng timeout đó cho thân của describe.
 *   Vì vậy phải đặt timeout ở TỪNG `it` (tham số thứ 3 của `it`).
 *
 *   KHÔNG nâng `testTimeout` toàn cục trong vitest.config.ts: làm vậy lỗi thật
 *   (logic sai, treo promise) sẽ bị phát hiện muộn hơn.
 */
const fs = require('fs');
const path = require('path');

const ROOTS = process.argv.slice(2);

const TARGETS = [
  ['features/inbound-voucher/inboundRegression.test.tsx', 60000],
  ['features/inbound-voucher/purchaseOrderRecovery.test.tsx', 60000],
  ['features/inbound-voucher/recoverySubmit.test.tsx', 60000],
  ['features/inbound-voucher/recoveryAdjust.test.tsx', 60000],
  ['features/inbound-voucher/recoveryCancelAndDate.test.tsx', 60000],
  ['features/supplier-portal/SupplierPortal.test.tsx', 45000],
  ['features/project-site/ProjectManagement.test.tsx', 45000],
];

/**
 * Tìm tất cả lời gọi `it(` / `test(` ở cấp top-level của describe và chèn
 * tham số timeout vào cuối lời gọi (trước dấu `);`).
 */
function addTimeoutToIts(src, timeout) {
  let out = src;
  let changed = 0;

  // Regex: khớp `it('...', async () => { ... });` không lồng nhau.
  // Dùng cách quét cân bằng ngoặc để tìm đúng dấu `)` đóng lời gọi `it`.
  const re = /\b(it|test)\s*\(/g;
  let m;
  const edits = [];
  while ((m = re.exec(src)) !== null) {
    // Bỏ qua nếu là `it.each` / `it.skip` / `it.only`... chỉ lấy `it(`/`test(`.
    const after = src[m.index + m[0].length - 1];
    if (after !== '(') continue;
    // Không sửa `it(` nằm trong chuỗi hoặc comment (heuristic đủ cho repo này).
    const lineStart = src.lastIndexOf('\n', m.index) + 1;
    const linePrefix = src.slice(lineStart, m.index);
    if (linePrefix.trimStart().startsWith('//') || linePrefix.trimStart().startsWith('*'))
      continue;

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
    // Đã có sẵn tham số timeout? -> `it('...', fn, 30000)`
    const body = src.slice(m.index + m[0].length, i);
    const trailing = body.trimEnd();
    if (/,\s*\d[\d_]*\s*$/.test(trailing)) continue;

    edits.push({ start: i, end: i });
    changed += 1;
  }

  // Chèn từ cuối về đầu để không lệch chỉ số.
  for (const e of edits.reverse()) {
    out = out.slice(0, e.start) + `, ${timeout}` + out.slice(e.start);
  }
  return { out, changed };
}

for (const root of ROOTS) {
  for (const [rel, timeout] of TARGETS) {
    const p = path.join(root, rel);
    if (!fs.existsSync(p)) {
      console.log(`MISS  ${root} :: ${rel}`);
      continue;
    }
    const src = fs.readFileSync(p, 'utf8');
    const { out, changed } = addTimeoutToIts(src, timeout);
    if (!changed) {
      console.log(`SKIP  ${rel} (không có it() nào để sửa)`);
      continue;
    }
    fs.writeFileSync(p, out);
    console.log(`OK    ${rel} -> ${changed} it() đặt timeout ${timeout}ms`);
  }
}
