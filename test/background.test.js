import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { notify } from '../src/notify.js';
import { acquireLock, releaseLock, stopRunning } from '../src/lock.js';
import { buildVbs, encodeVbs, startupDir } from '../src/install-startup.js';
import { pollOnce } from '../src/triggers/poll.js';

const tmp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'fd-')), 'watch.lock');
const sleeper = () => spawn(process.execPath, ['-e', 'setTimeout(()=>{},60000)'], { stdio: 'ignore' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('notify does nothing outside Windows', () => {
  assert.equal(notify('t', 'm', { platform: 'linux' }), false);
});

test('notify passes text through env, not the command line', () => {
  let call;
  const spawnFn = (cmd, args, opts) => { call = { cmd, args, opts }; return { on() {}, unref() {} }; };
  const bad = `x"; Remove-Item *; "`;
  assert.equal(notify('Title', bad, { platform: 'win32', spawnFn }), true);
  assert.equal(call.opts.env.FLOWDEV_MSG, bad);
  assert.ok(!call.args.join(' ').includes('Remove-Item'));
});

test('lock: first wins, second refused, release frees', () => {
  const f = tmp();
  assert.equal(acquireLock(f).ok, true);
  const child = sleeper();
  fs.writeFileSync(f, String(child.pid));
  const r = acquireLock(f);
  assert.equal(r.ok, false);
  assert.equal(r.pid, child.pid);
  child.kill();
});

test('lock: dead pid is taken over', () => {
  const f = tmp();
  fs.writeFileSync(f, '99999999');
  assert.equal(acquireLock(f).ok, true);
  releaseLock(f);
  assert.equal(fs.existsSync(f), false);
});

test('lock: lock older than last boot is ignored', () => {
  const f = tmp();
  const child = sleeper();
  fs.writeFileSync(f, String(child.pid));
  fs.utimesSync(f, new Date(0), new Date(0));
  assert.equal(acquireLock(f).ok, true);
  child.kill();
});

test('stopRunning kills the watcher', async () => {
  const f = tmp();
  const child = sleeper();
  fs.writeFileSync(f, String(child.pid));
  assert.equal(stopRunning(f), child.pid);
  await wait(300);
  assert.throws(() => process.kill(child.pid, 0));
  assert.equal(stopRunning(f), null);
});

test('startup script: quotes, hidden window, UTF-16 BOM', () => {
  const vbs = buildVbs({ nodePath: 'C:\\Program Files\\nodejs\\node.exe', projectDir: 'C:\\Users\\Dell\\flow dev' });
  assert.match(vbs, /sh\.CurrentDirectory = "C:\\Users\\Dell\\flow dev"/);
  assert.match(vbs, /"""C:\\Program Files\\nodejs\\node\.exe"" src\\watch\.js .*", 0, False/);
  const buf = encodeVbs(vbs);
  assert.deepEqual([buf[0], buf[1]], [0xff, 0xfe]);
  assert.match(startupDir('C:\\AppData'), /Startup$/);
});

test('poll sends notifications for success and failure', async () => {
  const sent = [];
  const listPrs = { execute: async () => ({ prs: [{ number: 1, title: 'a' }, { number: 2, title: 'b' }] }) };
  const runWorkflow = async (wf, { trigger }) =>
    trigger.pr === '1' ? { status: 'success', steps: [] } : { status: 'failed', steps: [{ error: 'boom' }] };
  await pollOnce({
    repo: 'me/r', workflow: {}, state: { prs: {} }, env: {}, runWorkflow, listPrs,
    log() {}, notify: (n) => sent.push(n),
  });
  assert.deepEqual(sent.map((n) => n.ok), [true, false]);
  assert.match(sent[1].message, /boom/);
});

test('notify script uses toast with raw text nodes and a balloon fallback', async () => {
  let call;
  const spawnFn = (cmd, args) => { call = args; return { on() {}, unref() {} }; };
  notify('T', 'M', { platform: 'win32', spawnFn });
  const script = call.at(-1);
  assert.match(script, /ToastNotificationManager/);
  assert.match(script, /CreateTextNode\(\$env:FLOWDEV_MSG\)/);
  assert.match(script, /catch \{[^}]*NotifyIcon/);
  assert.ok(!script.includes("'M'"));
});
