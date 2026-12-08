/**
 * Liệt kê test có thời gian chạy > 8s trong một báo cáo vitest JSON.
 * Dùng để xác định test nào cần timeout riêng (để không đỏ khi chạy song song).
 */
const fs = require('fs');

const file = process.argv[2];
const threshold = Number(process.argv[3] ?? 8000);
const j = JSON.parse(fs.readFileSync(file, 'utf8'));

const rows = [];
for (const t of j.testResults || []) {
  const f = t.name.replace(/\\/g, '/').replace(/^.*\/src\//, 'src/');
  for (const a of t.assertionResults || []) {
    if ((a.duration ?? 0) > threshold) {
      rows.push({ d: Math.round(a.duration), f, n: a.fullName });
    }
  }
}
rows.sort((x, y) => y.d - x.d);
console.log(`tests > ${threshold}ms: ${rows.length}`);
for (const r of rows) console.log(`${String(r.d).padStart(6)}ms  ${r.f}\n         ${r.n}`);
