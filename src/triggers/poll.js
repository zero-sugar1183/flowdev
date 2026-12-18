import fs from 'node:fs';
import path from 'node:path';

// الحالة بتتحفظ في ملف عشان نفتكر أنهي PR اتراجع حتى لو قفلت البرنامج
export function loadState(file) {
  try {
    const s = JSON.parse(fs.readFileSync(file, 'utf8'));
    return { prs: {}, ...s };
  } catch {
    return { prs: {}, fresh: true };
  }
}

export function saveState(file, state) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const { fresh, ...clean } = state;
  fs.writeFileSync(file, JSON.stringify(clean, null, 2));
}

// يعلّم كل الـ PRs المفتوحة حالياً على إنها اتشافت (من غير مراجعة)
export async function markExisting({ repo, state, env, listPrs }) {
  const { prs } = await listPrs.execute({ repo }, { env });
  for (const pr of prs) {
    state.prs[`${repo}#${pr.number}`] ??= { status: 'skipped', attempts: 0, at: new Date().toISOString() };
  }
  return prs.length;
}

// فحص واحد: يجيب الـ PRs المفتوحة ويراجع الجديد بس
export async function pollOnce({
  repo, workflow, state, env, runWorkflow, listPrs,
  save = () => {}, log = console.log, notify = () => {}, maxAttempts = 3,
}) {
  const { prs } = await listPrs.execute({ repo }, { env });
  let processed = 0;
  for (const pr of prs) {
    if (pr.draft) continue;
    const key = `${repo}#${pr.number}`;
    const rec = state.prs[key];
    if (rec && (rec.status === 'done' || rec.status === 'skipped' || rec.attempts >= maxAttempts)) continue;

    const attempts = (rec?.attempts ?? 0) + 1;
    // نسجل المحاولة قبل التشغيل، عشان لو البرنامج اتقفل نصها منكررش للأبد
    state.prs[key] = { status: 'running', attempts, at: new Date().toISOString() };
    save();
    log(`Reviewing ${key} (attempt ${attempts}): ${pr.title}`);

    const run = await runWorkflow(workflow, { trigger: { repo, pr: String(pr.number) }, env });
    state.prs[key] = {
      status: run.status === 'success' ? 'done' : 'failed',
      attempts,
      at: new Date().toISOString(),
      ...(run.status === 'success' ? {} : { error: run.steps.at(-1)?.error }),
    };
    save();
    log(`  ${run.status === 'success' ? 'OK' : 'FAILED: ' + state.prs[key].error}`);
    notify(
      run.status === 'success'
        ? { ok: true, title: 'PR reviewed', message: `${key}: ${pr.title}` }
        : { ok: false, title: 'PR review failed', message: `${key}: ${state.prs[key].error}` }
    );
    processed++;
  }
  return { checked: prs.length, processed };
}
