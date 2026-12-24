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
    state.prs[`${repo}#${pr.number}`] ??= {
      status: 'skipped', attempts: 0, reviews: 0, sha: pr.sha, at: new Date().toISOString(),
    };
  }
  return prs.length;
}

// يقرر: نراجع الـ PR ده دلوقتي ولا لأ؟
//  - PR جديد: نراجع
//  - نفس آخر commit اتراجع: لأ
//  - commit جديد اتضاف: نراجع من جديد (لحد حد أقصى عشان التكلفة)
//  - فشل قبل كده: نحاول تاني لحد maxAttempts لنفس الـ commit
export function decide(rec, pr, { maxAttempts, maxReviews }) {
  if (!rec) return { run: true, attempts: 1 };
  const finished = rec.status === 'done' || rec.status === 'skipped';
  // سجل قديم من غير sha: نسجل الـ sha الحالي من غير مراجعة
  if (rec.sha === undefined && finished && pr.sha !== undefined) return { adopt: true };
  const newCommits = rec.sha !== pr.sha;
  if (newCommits && (rec.reviews ?? 0) >= maxReviews) return { capped: true };
  if (finished) return newCommits ? { run: true, attempts: 1 } : { skip: true };
  if (newCommits) return { run: true, attempts: 1 };
  return rec.attempts >= maxAttempts ? { skip: true } : { run: true, attempts: rec.attempts + 1 };
}

// فحص واحد: يجيب الـ PRs المفتوحة ويراجع الجديد بس
export async function pollOnce({
  repo, workflow, state, env, runWorkflow, listPrs,
  save = () => {}, log = console.log, notify = () => {}, maxAttempts = 3, maxReviews = 5,
}) {
  const { prs } = await listPrs.execute({ repo }, { env });
  let processed = 0;
  for (const pr of prs) {
    if (pr.draft) continue;
    const key = `${repo}#${pr.number}`;
    const rec = state.prs[key];
    const d = decide(rec, pr, { maxAttempts, maxReviews });

    if (d.adopt) { rec.sha = pr.sha; save(); continue; }
    if (d.capped) {
      if (!rec.capped) {
        rec.capped = true;
        save();
        log(`${key}: reached the limit of ${maxReviews} reviews, ignoring new commits.`);
      }
      continue;
    }
    if (!d.run) continue;

    const reviews = rec?.reviews ?? 0;
    const sha7 = (pr.sha ?? '').slice(0, 7);
    // نسجل المحاولة قبل التشغيل، عشان لو البرنامج اتقفل نصها منكررش للأبد
    state.prs[key] = { status: 'running', attempts: d.attempts, reviews, sha: pr.sha, at: new Date().toISOString() };
    save();
    log(`Reviewing ${key}${sha7 ? ` @${sha7}` : ''} (attempt ${d.attempts}${reviews ? `, review #${reviews + 1}` : ''}): ${pr.title}`);

    const run = await runWorkflow(workflow, { trigger: { repo, pr: String(pr.number) }, env });
    const ok = run.status === 'success';
    state.prs[key] = {
      status: ok ? 'done' : 'failed',
      attempts: d.attempts,
      reviews: reviews + (ok ? 1 : 0),
      sha: pr.sha,
      at: new Date().toISOString(),
      ...(ok ? {} : { error: run.steps.at(-1)?.error }),
    };
    save();
    log(`  ${ok ? 'OK' : 'FAILED: ' + state.prs[key].error}`);
    notify(
      ok
        ? { ok: true, title: 'PR reviewed', message: `${key}: ${pr.title}` }
        : { ok: false, title: 'PR review failed', message: `${key}: ${state.prs[key].error}` }
    );
    processed++;
  }
  return { checked: prs.length, processed };
}
