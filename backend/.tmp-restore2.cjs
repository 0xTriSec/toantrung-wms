/**
 * Khôi phục file từ git (byte-safe, giữ UTF-8) vào bản nền.
 * Dùng `git cat-file` + fs.writeFileSync(buffer) — KHÔNG dùng `git show > file`
 * trong PowerShell (ghi UTF-16 -> vite:oxc báo "File appears to be binary").
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const REPO = 'E:/toantrung-wms';
const DEST_ROOT = 'E:/wms-baseline';

const files = process.argv.slice(2);

for (const f of files) {
  const buf = execFileSync('git', ['show', `HEAD:${f}`], {
    cwd: REPO,
    encoding: 'buffer',
    maxBuffer: 50 * 1024 * 1024,
  });
  const dest = path.join(DEST_ROOT, f);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, buf);
  const head = [...buf.subarray(0, 3)];
  const utf8 = head[0] === 0xef || (head[0] >= 0x20 && head[0] <= 0x7e);
  console.log(
    `restored ${f} len=${buf.length} head=${head.join(',')} ${utf8 ? 'UTF-8 OK' : '!! NON-UTF8'}`,
  );
}
