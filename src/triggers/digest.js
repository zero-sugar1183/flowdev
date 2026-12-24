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
  save = () => {}, log = console.log, notify = () => {}, now = new Date(), force = false,
}) {
  state.digests ??= {};
  let made = 0;
  for (const repo of repos) {
    if (!force && !digestDue(now, at, state.digests[repo])) continue;
    log(`Building digest for ${repo}...`);
    const run = await runWorkflow(workflow, { trigger: { repo }, env });
    // نسجل إننا جربنا النهارده حتى لو فشل، عشان منكررش كل 5 دقايق
    if (!force) { state.digests[repo] = localDate(now); save(); }
    if (run.status === 'success') {
      log(`  digest saved: ${run.steps.find((s) => s.id === 'save')?.output?.path}`);
      made++;
    } else {
      const error = run.steps.at(-1)?.error;
      log(`  digest FAILED: ${error}`);
      notify({ title: 'Digest failed', message: `${repo}: ${error}` });
    }
  }
  return made;
}
