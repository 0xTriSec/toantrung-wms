/**
 * Quét toàn bộ file .ts/.tsx trong 1 thư mục, báo file nào bị "binary" do
 * ghi UTF-16 (BOM FF FE) — nguyên nhân khiến vite:oxc báo "File appears to be binary".
 */
const fs = require('fs');
const path = require('path');

const roots = process.argv.slice(2);
const bad = [];

function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === 'dist' || e.name === '.vite') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(ts|tsx|js|jsx|json|css|html)$/.test(e.name)) {
      const fd = fs.openSync(p, 'r');
      const buf = Buffer.alloc(2);
      const n = fs.readSync(fd, buf, 0, 2, 0);
      fs.closeSync(fd);
      if (n === 2 && buf[0] === 0xff && buf[1] === 0xfe) bad.push(p);
    }
  }
}

for (const r of roots) walk(r);
console.log(`UTF-16 (FF FE) files: ${bad.length}`);
bad.forEach((p) => console.log('  ' + p));
