import test from 'node:test';
import assert from 'node:assert/strict';
import { runWorkflow } from '../src/engine/runner.js';
import { registerStep } from '../src/engine/registry.js';
import { execute as loop } from '../src/steps/ai-loop.js';

let flaky = 0;
registerStep('t.echo', async (i) => ({ out: i.v }));
registerStep('t.fail', async () => { throw new Error('boom'); });
registerStep('t.flaky', async () => { if (++flaky < 3) throw new Error('later'); return { ok: true }; });

test('يمرر ناتج كل خطوة للي بعدها', async () => {
  const run = await runWorkflow(
    { steps: [
      { id: 'a', type: 't.echo', input: { v: '{{trigger.x}}' } },
      { id: 'b', type: 't.echo', input: { v: 'got {{a.out}}' } },
    ] },
    { trigger: { x: 'hi' } }
  );
  assert.equal(run.status, 'success');
  assert.equal(run.steps[1].output.out, 'got hi');
});

test('يوقف عند أول فشل ويسجل الخطأ', async () => {
  const run = await runWorkflow(
    { steps: [{ id: 'a', type: 't.fail' }, { id: 'b', type: 't.echo' }] },
    { retryDelayMs: 1 }
  );
  assert.equal(run.status, 'failed');
  assert.equal(run.steps.length, 1);
  assert.equal(run.steps[0].error, 'boom');
});

test('يعيد المحاولة ثم ينجح', async () => {
  const run = await runWorkflow(
    { steps: [{ id: 'a', type: 't.flaky', retries: 2 }] },
    { retryDelayMs: 1 }
  );
  assert.equal(run.status, 'success');
  assert.equal(run.steps[0].attempts, 3);
});

test('خطوة غير معروفة تفشل برسالة واضحة', async () => {
  const run = await runWorkflow({ steps: [{ id: 'a', type: 'nope' }] });
  assert.match(run.steps[0].error, /Unknown step type/);
});

test('حلقة التعاون: تتوقف عند APPROVED', async () => {
  let drafts = 0;
  const run = async (type, input) => {
    if (type === 'fake.writer') return { output: `draft${++drafts}` };
    return { output: input.prompt.includes('draft2') ? 'APPROVED' : 'CHANGES NEEDED\n1. fix' };
  };
  const out = await loop(
    { task: 't', writer: { type: 'fake.writer' }, reviewer: { type: 'fake.reviewer' }, maxRounds: 3 },
    { run }
  );
  assert.equal(out.approved, true);
  assert.equal(out.rounds, 2);
  assert.equal(out.output, 'draft2');
});

test('حلقة التعاون: تقف عند أقصى عدد لفات', async () => {
  const run = async (type) => ({ output: type === 'fake.writer' ? 'x' : 'CHANGES NEEDED' });
  const out = await loop(
    { task: 't', writer: { type: 'fake.writer' }, reviewer: { type: 'fake.reviewer' }, maxRounds: 2 },
    { run }
  );
  assert.equal(out.approved, false);
  assert.equal(out.rounds, 2);
});
