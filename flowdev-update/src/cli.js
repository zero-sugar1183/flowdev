import fs from 'node:fs';
import { runWorkflow } from './engine/runner.js';
import { loadPlugins, listSteps } from './engine/registry.js';
import { registerBuiltins } from './steps/index.js';

// قراءة ملف .env بسيطة (بدون مكتبات)
function loadEnv(file = '.env') {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!m || line.trim().startsWith('#')) continue;
    const val = m[2].replace(/^["']|["']$/g, '');
    if (val && process.env[m[1]] === undefined) process.env[m[1]] = val;
  }
}

const args = process.argv.slice(2);
const file = args[0] && !args[0].startsWith('--') ? args[0] : undefined;
if (!file) {
  console.log('Usage: node src/cli.js workflows/hello.json [--trigger \'{"a":1}\']');
  process.exit(1);
}
const tIdx = args.indexOf('--trigger');
const trigger = tIdx >= 0 ? JSON.parse(args[tIdx + 1]) : {};
// طريقة أسهل في CMD: --set repo=owner/name --set pr=1
args.forEach((a, i) => {
  if (a === '--set' && args[i + 1]?.includes('=')) {
    const [k, ...rest] = args[i + 1].split('=');
    trigger[k] = rest.join('=');
  }
});

loadEnv();
registerBuiltins();
const plugins = await loadPlugins('plugins');
if (plugins.length) console.log(`plugins: ${plugins.join(', ')}`);

const workflow = JSON.parse(fs.readFileSync(file, 'utf8'));
console.log(`▶ ${workflow.name ?? file}  (available steps: ${listSteps().join(', ')})\n`);

const run = await runWorkflow(workflow, {
  trigger,
  onEvent: ({ event, step }) => {
    if (event === 'step:start') console.log(`… ${step.id} (${step.type})`);
    else console.log(`${step.status === 'success' ? '✔' : '✘'} ${step.id}  ${step.ms}ms${step.error ? '  ' + step.error : ''}`);
  },
});

const last = run.steps[run.steps.length - 1];
console.log(`\nResult: ${run.status}`);
if (last?.output !== undefined) console.log(JSON.stringify(last.output, null, 2));
fs.mkdirSync('runs', { recursive: true });
fs.writeFileSync(`runs/run-${Date.now()}.json`, JSON.stringify(run, null, 2));
process.exit(run.status === 'success' ? 0 : 1);
