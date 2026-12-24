import fs from 'node:fs';
import path from 'node:path';

export const writeFile = {
  type: 'file.write',
  // آمن: بيكتب جوه مجلد reports بس، والاسم بيتنضف من أي مسارات أو رموز غريبة
  async execute({ name, content }, ctx = {}) {
    const safe = String(name ?? '').replace(/[^A-Za-z0-9._-]/g, '_').replace(/^\.+/, '');
    if (!safe) throw new Error('file.write: "name" is required');
    if (typeof content !== 'string') throw new Error('file.write: "content" must be text');
    const dir = ctx.reportsDir ?? 'reports';
    fs.mkdirSync(dir, { recursive: true });
    const full = path.join(dir, safe);
    fs.writeFileSync(full, content, 'utf8');
    return { path: full };
  },
};
