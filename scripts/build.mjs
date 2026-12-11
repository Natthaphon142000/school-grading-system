// สร้างหน้าเว็บสำหรับ GitHub Pages จากไฟล์ Apps Script ใน src/
// ใช้งาน: node scripts/build.mjs  → ได้โฟลเดอร์ _site/ (index.html + config.js)
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'src'), out = join(root, '_site');
let html = readFileSync(join(src, 'Index.html'), 'utf8');
let first = true;
html = html.replace(/<\?!=\s*include\('([\w-]+)'\);?\s*\?>/g, (_, name) => {
  const f = join(src, name + '.html');
  if (!existsSync(f)) throw new Error('ไม่พบไฟล์ ' + name + '.html');
  let content = readFileSync(f, 'utf8');
  // โหลด config.js ก่อนสคริปต์แรกของระบบ
  if (name.startsWith('JS_') && first) { first = false; content = '<script src="config.js"></script>\n' + content; }
  return content;
});
if (/<\?/.test(html)) throw new Error('ยังมีแท็ก Apps Script ที่แปลงไม่ได้ใน Index.html');
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'index.html'), html);
copyFileSync(join(root, 'web', 'config.js'), join(out, 'config.js'));
writeFileSync(join(out, '.nojekyll'), '');
console.log('สร้าง _site/index.html แล้ว (' + Math.round(html.length / 1024) + ' KB)');
