import fs from 'node:fs';

// قراءة ملف .env بسيطة (بدون مكتبات). مش بتغيّر متغير موجود أصلاً.
export function loadEnv(file = '.env') {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!m || line.trim().startsWith('#')) continue;
    const val = m[2].replace(/^["']|["']$/g, '');
    if (val && process.env[m[1]] === undefined) process.env[m[1]] = val;
  }
}
