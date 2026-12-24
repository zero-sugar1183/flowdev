import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { digestDue, runDigests, localDate } from '../src/triggers/digest.js';
import { writeFile } from '../src/steps/file.js';
import { execute as codeStep } from '../src/steps/code-js.js';

const at = (h, m) => new Date(2026, 11, 24, h, m);

test('digest is due only after the set time and once per day', () => {
  assert.equal(digestDue(at(8, 59), '09:00', undefined), false);
  assert.equal(digestDue(at(9, 0), '09:00', undefined), true);
  assert.equal(digestDue(at(15, 30), '09:00', '2026-12-23'), true);
  assert.equal(digestDue(at(15, 30), '09:00', localDate(at(15, 30))), false);
  assert.equal(digestDue(at(10, 0), 'garbage', undefined), false);
  assert.equal(digestDue(at(10, 0), undefined, undefined), false);
});

test('runDigests builds once per repo per day, and force ignores the schedule', async () => {
  let runs = 0;
  const runWorkflow = async () => { runs++; return { status: 'success', steps: [{ id: 'save', output: { path: 'p' } }] }; };
  const state = { prs: {} };
  const base = { repos: ['a/b', 'c/d'], workflow: {}, state, env: {}, runWorkflow, at: '09:00', log() {}, now: at(10, 0) };
  assert.equal(await runDigests(base), 2);
  assert.equal(await runDigests(base), 0);
  assert.equal(runs, 2);
  assert.equal(await runDigests({ ...base, state: { prs: {} }, now: at(7, 0), force: true }), 2);
});

test('a failed digest is reported and not retried the same day', async () => {
  const sent = [];
  const runWorkflow = async () => ({ status: 'failed', steps: [{ error: 'boom' }] });
  const state = { prs: {} };
  const base = { repos: ['a/b'], workflow: {}, state, env: {}, runWorkflow, at: '09:00', log() {}, now: at(10, 0), notify: (n) => sent.push(n) };
  assert.equal(await runDigests(base), 0);
  await runDigests(base);
  assert.equal(sent.length, 1);
  assert.match(sent[0].message, /boom/);
});

test('file.write keeps files inside the reports folder', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rep-'));
  const out = await writeFile.execute({ name: '../../evil/x.md', content: 'hi' }, { reportsDir: dir });
  assert.equal(path.dirname(out.path), dir);
  assert.equal(fs.readFileSync(out.path, 'utf8'), 'hi');
  await assert.rejects(() => writeFile.execute({ name: '...', content: 'x' }, { reportsDir: dir }));
  await assert.rejects(() => writeFile.execute({ name: 'a', content: 5 }, { reportsDir: dir }));
});

test('digest workflow builds a readable report from PR data', async () => {
  const wf = JSON.parse(fs.readFileSync('workflows/digest.json', 'utf8'));
  const step = wf.steps.find((s) => s.id === 'report');
  const created = new Date(Date.now() - 3 * 86400000).toISOString();
  const out = await codeStep({
    code: step.input.code,
    data: { repo: 'me/r', prs: [{ number: 4, title: 'Create cart.js', author: 'me', draft: false, created }] },
  });
  assert.match(out.result.text, /- #4 Create cart\.js \(me\) - open 3 day\(s\)/);
  assert.match(out.result.file, /^digest-\d{4}-\d{2}-\d{2}-me-r\.md$/);
  assert.equal(out.result.summary, '1 open PR(s) in me/r');
  const empty = await codeStep({ code: step.input.code, data: { repo: 'me/r', prs: [] } });
  assert.match(empty.result.text, /No open pull requests/);
});
