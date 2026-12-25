import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// قفل بسيط عشان نسخة واحدة بس من المراقب تشتغل (متراجعش نفس الـ PR مرتين)
function alive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

function readPid(file) {
  try { return Number(fs.readFileSync(file, 'utf8').trim()) || null; } catch { return null; }
}

// القفل اللي اتكتب قبل آخر تشغيل للجهاز قديم أكيد (الأرقام بتتكرر بعد الريستارت)
function writtenBeforeBoot(file) {
  try {
    const boot = Date.now() - os.uptime() * 1000;
    return fs.statSync(file).mtimeMs < boot - 5000;
  } catch { return true; }
}

export function acquireLock(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const pid = readPid(file);
  if (pid && pid !== process.pid && alive(pid) && !writtenBeforeBoot(file)) return { ok: false, pid };
  fs.writeFileSync(file, String(process.pid));
  return { ok: true };
}

export function touchLock(file) {
  try { const t = new Date(); fs.utimesSync(file, t, t); } catch { /* مش مهم */ }
}

export function releaseLock(file) {
  try { if (readPid(file) === process.pid) fs.unlinkSync(file); } catch { /* مش مهم */ }
}

// يوقف المراقب الشغال (حتى لو مخفي) ويرجّع رقم العملية، أو null لو مفيش
export function stopRunning(file) {
  const pid = readPid(file);
  if (pid && pid !== process.pid && alive(pid) && !writtenBeforeBoot(file)) {
    try { process.kill(pid); } catch { return null; }
    try { fs.unlinkSync(file); } catch { /* مش مهم */ }
    return pid;
  }
  return null;
}

// حالة المراقب (شغال ولا لأ) من غير ما نغيّر حاجة
export function lockStatus(file) {
  const pid = readPid(file);
  const running = Boolean(pid && alive(pid) && !writtenBeforeBoot(file));
  return { running, pid: running ? pid : null };
}
