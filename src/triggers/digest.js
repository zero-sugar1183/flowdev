// التقرير الصباحي: بيشتغل مرة في اليوم بعد الساعة المحددة (digestAt)
const pad = (n) => String(n).padStart(2, '0');

export function localDate(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// مستحق لو: الوقت عدّى الساعة المحددة، ولسه معملناش تقرير النهارده
// (ولو الجهاز كان مقفول وقت التقرير، بيتعمل أول ما يشتغل)
export function digestDue(now, at, lastDate) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(at ?? '');
  if (!m) return false;
  const due = now.getHours() * 60 + now.getMinutes() >= Number(m[1]) * 60 + Number(m[2]);
  return due && lastDate !== localDate(now);
}

export async function runDigests({
  repos, workflow, state, env, runWorkflow, at,
  save = () => {}, log = console.log, notify = () => {}, now = new Date(),
  force = false, maxFailures = 3,
}) {
  state.digests ??= {};
  state.digestFails ??= {};
  const today = localDate(now);
  let made = 0;

  for (const repo of repos) {
    const f = state.digestFails[repo];
    const fails = f?.date === today ? f.n : 0;
    if (!force && (fails >= maxFailures || !digestDue(now, at, state.digests[repo]))) continue;

    log(`Building digest for ${repo}...`);
    const run = await runWorkflow(workflow, { trigger: { repo }, env });

    if (run.status === 'success') {
      if (!force) {
        state.digests[repo] = today;
        delete state.digestFails[repo];
        save();
      }
      log(`  digest saved: ${run.steps.find((s) => s.id === 'save')?.output?.path}`);
      made++;
    } else {
      // فشل (غالباً النت لسه مرجعش بعد ما الجهاز صحي): نعيد المحاولة في الفحص الجاي،
      // وإحنا بنبلّغ بإشعار بس لو استنفدنا المحاولات
      const error = run.steps.at(-1)?.error;
      const n = fails + 1;
      if (!force) {
        state.digestFails[repo] = { date: today, n };
        save();
      }
      log(`  digest FAILED (${force ? 'manual' : `try ${n}/${maxFailures}`}): ${error}`);
      if (force || n >= maxFailures) {
        notify({ title: 'Digest failed', message: `${repo}: ${error}` });
      }
    }
  }
  return made;
}
