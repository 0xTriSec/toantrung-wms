const fs = require('fs');

function load(p) {
  const j = JSON.parse(fs.readFileSync(p, 'utf8'));
  const byFile = new Map();
  const failed = [];
  for (const t of j.testResults || []) {
    // Chuẩn hoá về đường dẫn tương đối tới src/ để so sánh giữa 2 lần chạy
    // ở 2 thư mục gốc khác nhau.
    const key = t.name.replace(/\\/g, '/').replace(/^.*\/src\//, 'src/');
    const n = (t.assertionResults || []).length;
    byFile.set(key, (byFile.get(key) || 0) + n);
    for (const a of t.assertionResults || []) {
      if (a.status === 'failed') failed.push(a.fullName);
    }
  }
  return { byFile, failed, total: j.numTotalTests, passed: j.numPassedTests, failedCount: j.numFailedTests };
}

const base = load(process.argv[2]);
const h2 = load(process.argv[3]);

console.log(`BASE: files=${base.byFile.size} total=${base.total} passed=${base.passed} failed=${base.failedCount}`);
console.log(`H2  : files=${h2.byFile.size} total=${h2.total} passed=${h2.passed} failed=${h2.failedCount}`);

console.log('\n=== FAILURES IN BASE ===');
base.failed.forEach((f) => console.log('  - ' + f));

console.log('\n=== FAILURES IN H2 ===');
h2.failed.forEach((f) => console.log('  - ' + f));

console.log('\n=== ONLY IN BASE (not in H2) ===');
for (const f of base.failed) if (!h2.failed.includes(f)) console.log('  BASE-ONLY: ' + f);

console.log('\n=== ONLY IN H2 (not in BASE) ===');
for (const f of h2.failed) if (!base.failed.includes(f)) console.log('  H2-ONLY: ' + f);

console.log('\n=== PER-FILE COUNT DIFF ===');
for (const [k, v] of h2.byFile) {
  const bv = base.byFile.get(k) ?? 0;
  if (bv !== v) console.log(`  ${k.replace(/.*\/src\//, 'src/')}: base=${bv} h2=${v}`);
}
for (const [k, v] of base.byFile) {
  if (!h2.byFile.has(k)) console.log(`  ONLY-IN-BASE ${k.replace(/.*\/src\//, 'src/')}: base=${v}`);
}
