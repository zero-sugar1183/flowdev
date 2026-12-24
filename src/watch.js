import fs from 'node:fs';
import path from 'node:path';
import { loadEnv } from './env.js';
import { runWorkflow } from './engine/runner.js';
import { loadPlugins, getStep } from './engine/registry.js';
import { registerBuiltins } from './steps/index.js';
import { loadState, saveState, markExisting, pollOnce } from './triggers/poll.js';
import { notify } from './notify.js';
import { acquireLock, touchLock, releaseLock, stopRunning } from './lock.js';
import { runDigests } from './triggers/digest.js';

const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const LOCK = 'data/watch.lock';

if (flag('--stop')) {
  const pid = stopRunning(LOCK);
  console.log(pid ? `Stopped the watcher (pid ${pid}).` : 'No watcher is running.');
  process.exit(0);
}

let cfg = { repos: [], workflow: 'workflows/pr-review.json', everyMinutes: 5 };
if (opt('--config')) cfg = { ...cfg, ...JSON.parse(fs.readFileSync(opt('--config'), 'utf8')) };
if (opt('--repo')) cfg.repos = [opt('--repo')];
if (opt('--every')) cfg.everyMinutes = Number(opt('--every'));
const file = args[0] && !args[0].startsWith('--') ? args[0] : cfg.workflow;

if (!cfg.repos.length) {
  console.log('Usage: node src/watch.js [workflow.json] --repo owner/name [--every 5] [--skip-existing] [--once]');
  console.log('   or: node src/watch.js --config flowdev.config.json [--log-file logs/watch.log]');
  console.log('Stop a running watcher: node src/watch.js --stop');
  process.exit(1);
}

const logFile = opt('--log-file');
if (logFile) {
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  try { if (fs.statSync(logFile).size > 1_000_000) fs.renameSync(logFile, `${logFile}.old`); } catch { /* ملف جديد */ }
}
const log = (m) => {
  const line = `[${new Date().toLocaleString('en-GB')}] ${m}`;
  console.log(line);
  if (logFile) fs.appendFileSync(logFile, line + '\n');
};

loadEnv();

const loadDigestWorkflow = () => JSON.parse(fs.readFileSync(cfg.digestWorkflow ?? 'workflows/digest.json', 'utf8'));
const runLogged = async (wf, opts) => {
  const run = await runWorkflow(wf, opts);
  fs.mkdirSync('runs', { recursive: true });
  fs.writeFileSync(`runs/run-${Date.now()}.json`, JSON.stringify(run, null, 2));
  return run;
};

if (flag('--digest-now')) {
  registerBuiltins();
  await loadPlugins('plugins');
  const made = await runDigests({
    repos: cfg.repos, workflow: loadDigestWorkflow(), state: { prs: {} }, env: process.env,
    runWorkflow: runLogged, log, force: true,
    notify: (n) => notify(n.title, n.message),
  });
  log(`Built ${made} digest(s). Reports are in the reports folder.`);
  process.exit(0);
}

const lock = acquireLock(LOCK);
if (!lock.ok) {
  log(`Another watcher is already running (pid ${lock.pid}). Use: node src/watch.js --stop`);
  process.exit(1);
}
process.on('exit', () => releaseLock(LOCK));
process.on('SIGINT', () => { console.log('\nStopped.'); process.exit(0); });

registerBuiltins();
await loadPlugins('plugins');
const workflow = JSON.parse(fs.readFileSync(file, 'utf8'));
const listPrs = { execute: (input, ctx) => getStep('github.pr.list')(input, ctx) };

const stateFile = 'data/state.json';
const state = loadState(stateFile);
const save = () => saveState(stateFile, state);

if (flag('--skip-existing')) {
  for (const repo of cfg.repos) {
    const known = Object.keys(state.prs).some((k) => k.startsWith(`${repo}#`));
    if (!known) {
      const n = await markExisting({ repo, state, env: process.env, listPrs });
      save();
      log(`${repo}: marked ${n} existing open PR(s) as seen (they will not be reviewed).`);
    }
  }
}

const wrappedRun = async (wf, opts) => {
  const run = await runWorkflow(wf, opts);
  fs.mkdirSync('runs', { recursive: true });
  fs.writeFileSync(`runs/run-${Date.now()}.json`, JSON.stringify(run, null, 2));
  return run;
};
const lastError = new Map();

log(`Watching ${cfg.repos.join(', ')} every ${cfg.everyMinutes} min. Press Ctrl+C to stop.`);

while (true) {
  touchLock(LOCK);
  for (const repo of cfg.repos) {
    try {
      const r = await pollOnce({
        repo, workflow, state, env: process.env,
        runWorkflow: wrappedRun, listPrs, save, log, maxReviews: cfg.maxReviewsPerPr ?? 5,
        notify: (n) => notify(n.title, n.message),
      });
      log(`${repo}: checked ${r.checked} open PR(s), reviewed ${r.processed} new.`);
      lastError.delete(repo);
    } catch (err) {
      log(`${repo}: check failed: ${err.message}`);
      // إشعار مرة واحدة لكل خطأ جديد (مثلاً التوكن خلص)
      if (lastError.get(repo) !== err.message) {
        notify('FlowDev check failed', `${repo}: ${err.message}`);
        lastError.set(repo, err.message);
      }
    }
  }
  if (cfg.digestAt) {
    try {
      await runDigests({
        repos: cfg.repos, workflow: loadDigestWorkflow(), state, env: process.env,
        runWorkflow: wrappedRun, at: cfg.digestAt, save, log,
        notify: (n) => notify(n.title, n.message),
      });
    } catch (err) {
      log(`digest error: ${err.message}`);
    }
  }
  if (flag('--once')) break;
  await new Promise((r) => setTimeout(r, cfg.everyMinutes * 60 * 1000));
}
