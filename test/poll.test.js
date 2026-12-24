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

// ---- re-review on new commits ----
const makeEnv = (prsRef) => {
  const runs = [];
  return {
    runs,
    base: {
      repo: 'me/r', workflow: {}, state: { prs: {} }, env: {}, log() {},
      listPrs: { execute: async () => ({ prs: prsRef.list }) },
      runWorkflow: async (wf, { trigger }) => { runs.push(trigger.pr); return { status: 'success', steps: [] }; },
    },
  };
};

test('re-reviews when a new commit is pushed, not otherwise', async () => {
  const prs = { list: [{ number: 1, title: 'a', sha: 'aaaaaaa1' }] };
  const { runs, base } = makeEnv(prs);
  await pollOnce(base);
  await pollOnce(base);
  assert.equal(runs.length, 1);
  prs.list = [{ number: 1, title: 'a', sha: 'bbbbbbb2' }];
  await pollOnce(base);
  await pollOnce(base);
  assert.equal(runs.length, 2);
  assert.equal(base.state.prs['me/r#1'].reviews, 2);
  assert.equal(base.state.prs['me/r#1'].sha, 'bbbbbbb2');
});

test('stops re-reviewing after maxReviews', async () => {
  const prs = { list: [{ number: 1, title: 'a', sha: 's0' }] };
  const { runs, base } = makeEnv(prs);
  for (let i = 1; i <= 6; i++) {
    prs.list = [{ number: 1, title: 'a', sha: `s${i}` }];
    await pollOnce({ ...base, maxReviews: 3 });
  }
  assert.equal(runs.length, 3);
  assert.equal(base.state.prs['me/r#1'].capped, true);
});

test('old record without sha adopts current sha without reviewing', async () => {
  const prs = { list: [{ number: 1, title: 'a', sha: 'abc' }] };
  const { runs, base } = makeEnv(prs);
  base.state.prs['me/r#1'] = { status: 'done', attempts: 1 };
  await pollOnce(base);
  assert.equal(runs.length, 0);
  assert.equal(base.state.prs['me/r#1'].sha, 'abc');
  prs.list = [{ number: 1, title: 'a', sha: 'def' }];
  await pollOnce(base);
  assert.equal(runs.length, 1);
});

test('a seeded (skipped) PR is reviewed once it gets new commits', async () => {
  const prs = { list: [{ number: 1, title: 'a', sha: 'one' }] };
  const { runs, base } = makeEnv(prs);
  await markExisting({ repo: 'me/r', state: base.state, env: {}, listPrs: base.listPrs });
  await pollOnce(base);
  assert.equal(runs.length, 0);
  prs.list = [{ number: 1, title: 'a', sha: 'two' }];
  await pollOnce(base);
  assert.equal(runs.length, 1);
});

test('failure on a new commit gets a fresh set of attempts', async () => {
  const prs = { list: [{ number: 1, title: 'a', sha: 'x1' }] };
  let calls = 0;
  const base = {
    repo: 'me/r', workflow: {}, state: { prs: {} }, env: {}, log() {}, maxAttempts: 2,
    listPrs: { execute: async () => ({ prs: prs.list }) },
    runWorkflow: async () => { calls++; return { status: 'failed', steps: [{ error: 'e' }] }; },
  };
  for (let i = 0; i < 4; i++) await pollOnce(base);
  assert.equal(calls, 2);
  prs.list = [{ number: 1, title: 'a', sha: 'x2' }];
  for (let i = 0; i < 4; i++) await pollOnce(base);
  assert.equal(calls, 4);
});
