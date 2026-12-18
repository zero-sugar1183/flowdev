// سجل الخطوات: أي خطوة (أو أداة جديدة) بتتسجل هنا باسمها
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const steps = new Map();

export function registerStep(type, fn) {
  steps.set(type, fn);
}

export function getStep(type) {
  const fn = steps.get(type);
  if (!fn) throw new Error(`Unknown step type: "${type}"`);
  return fn;
}

export function listSteps() {
  return [...steps.keys()].sort();
}

// يحمّل أي ملف .js من مجلد plugins ويضيفه كخطوة جديدة
// الملف لازم يصدّر: export const type = '...'; export async function execute(input, ctx) {...}
export async function loadPlugins(dir) {
  const loaded = [];
  if (!fs.existsSync(dir)) return loaded;
  for (const file of fs.readdirSync(dir)) {
    if (!/\.(m?js)$/.test(file)) continue;
    const mod = await import(pathToFileURL(path.resolve(dir, file)).href);
    if (typeof mod.type === 'string' && typeof mod.execute === 'function') {
      registerStep(mod.type, mod.execute);
      loaded.push(mod.type);
    }
  }
  return loaded;
}
