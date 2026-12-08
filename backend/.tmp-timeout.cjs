/**
 * Gắn timeout riêng cho các file test FE nặng (render form/drawer/modal AntD).
 *
 * VÌ SAO (BA yêu cầu 2026-12-07, việc 1 của Bước B):
 *   22 test có thời gian chạy 8–28s. Khi vitest chạy SONG SONG 75 file (jsdom,
 *   máy dev tải nặng) thì các test này vượt mốc `testTimeout: 15000` mặc định
 *   trong vitest.config.ts -> đỏ giả (timeout), DỦ khi chạy riêng thì xanh.
 *   Sửa đúng chỗ: đặt timeout riêng cho nhóm test nặng, KHÔNG nâng toàn cục
 *   (để lỗi thật vẫn bị bắt kịp thời).
 *
 * Cách làm: thêm tham số thứ 3 của `describe(name, fn, timeout)`.
 */
const fs = require('fs');
const path = require('path');

const ROOT = 'E:/toantrung-wms/frontend/src';

/** file -> (timeout ms, ly do) */
const TARGETS = [
  [
    'features/inbound-voucher/inboundRegression.test.tsx',
    60_000,
    'render form phiếu nhập + tra cứu danh mục (module nặng)',
  ],
  [
    'features/inbound-voucher/purchaseOrderRecovery.test.tsx',
    60_000,
    'render PurchaseOrderFormPage (form nhập + form thu hồi)',
  ],
  [
    'features/inbound-voucher/recoverySubmit.test.tsx',
    60_000,
    'render PurchaseOrderFormPage (kho thu hồi)',
  ],
  [
    'features/inbound-voucher/recoveryAdjust.test.tsx',
    60_000,
    'render form điều chỉnh phiếu thu hồi',
  ],
  [
    'features/inbound-voucher/recoveryCancelAndDate.test.tsx',
    60_000,
    'render bảng kê + modal hủy phiếu thu hồi',
  ],
  [
    'features/supplier-portal/SupplierPortal.test.tsx',
    45_000,
    'render trang cổng NCC (bảng + modal chi tiết)',
  ],
  [
    'features/project-site/ProjectManagement.test.tsx',
    45_000,
    'render drawer công trình + modal phiếu xuất',
  ],
];

/** Tìm `describe(` đầu tiên và chèn tham số timeout vào cuối lời gọi. */
function addTimeoutToFirstDescribe(src, timeout) {
  const idx = src.indexOf('describe(');
  if (idx === -1) return { out: src, ok: false };

  // Dò cân bằng ngoặc để tìm dấu `)` đóng lời gọi describe đầu tiên.
  let depth = 0;
  let i = idx + 'describe'.length;
  // Bỏ qua khoảng trắng, tìm '('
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
  // Nếu đã có tham số timeout (3 tham số) thì bỏ qua.
  if (/\},\s*\d[\d_]*\s*\)\s*;?\s*$/.test(body.trimEnd())) {
    return { out: src, ok: false, reason: 'đã có timeout' };
  }
  const newCall = `describe(${body.trimEnd()}, ${timeout})`;
  return { out: src.slice(0, open + 1) + newCall.slice('describe('.length) + src.slice(i + 1), ok: true };
}

for (const [rel, timeout, reason] of TARGETS) {
  const p = path.join(ROOT, rel);
  if (!fs.existsSync(p)) {
    console.log(`MISS  ${rel}`);
    continue;
  }
  const src = fs.readFileSync(p, 'utf8');
  const { out, ok, reason: r } = addTimeoutToFirstDescribe(src, timeout);
  if (!ok) {
    console.log(`SKIP  ${rel} (${r || 'không tìm thấy describe'})`);
    continue;
  }
  fs.writeFileSync(p, out);
  console.log(`OK    ${rel} -> ${timeout}ms  (${reason})`);
}
