import test from 'node:test';
import assert from 'node:assert/strict';
import { pollOnce, markExisting } from '../src/triggers/poll.js';

const mk = (prs) => ({ execute: async () => ({ prs }) });
const quiet = () => {};

test('reviews new PRs, skips drafts, and never repeats', async () => {
  const runs = [];
  const runWorkflow = async (wf, { trigger }) => { runs.push(trigger); return { status: 'success', steps: [] }; };
  const state = { prs: {} };
  const listPrs = mk([{ number: 1, title: 'a' }, { number: 2, title: 'b', draft: true }]);
  const base = { repo: 'me/r', workflow: {}, state, env: {}, runWorkflow, listPrs, log: quiet };

  const r1 = await pollOnce(base);
  assert.equal(r1.processed, 1);
  assert.deepEqual(runs, [{ repo: 'me/r', pr: '1' }]);

  const r2 = await pollOnce(base);
  assert.equal(r2.processed, 0);
  assert.equal(runs.length, 1);
});

test('retries failures up to maxAttempts', async () => {
  let calls = 0;
  const runWorkflow = async () => { calls++; return { status: 'failed', steps: [{ error: 'x' }] }; };
  const state = { prs: {} };
  const base = { repo: 'me/r', workflow: {}, state, env: {}, runWorkflow, listPrs: mk([{ number: 1, title: 'a' }]), log: quiet, maxAttempts: 3 };
  for (let i = 0; i < 5; i++) await pollOnce(base);
  assert.equal(calls, 3);
  assert.equal(state.prs['me/r#1'].status, 'failed');
});

test('markExisting prevents reviewing old PRs', async () => {
  let calls = 0;
  const runWorkflow = async () => { calls++; return { status: 'success', steps: [] }; };
  const state = { prs: {} };
  const listPrs = mk([{ number: 1, title: 'old' }]);
  await markExisting({ repo: 'me/r', state, env: {}, listPrs });
  await pollOnce({ repo: 'me/r', workflow: {}, state, env: {}, runWorkflow, listPrs, log: quiet });
  assert.equal(calls, 0);
});
