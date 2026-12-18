import { resolve } from './template.js';
import { getStep } from './registry.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// يشغّل الـ workflow خطوة خطوة ويرجّع سجل كامل بالنتيجة
export async function runWorkflow(
  workflow,
  { trigger = {}, env = process.env, onEvent = () => {}, retryDelayMs = 1000 } = {}
) {
  const run = {
    workflow: workflow.name ?? 'unnamed',
    status: 'running',
    startedAt: new Date().toISOString(),
    steps: [],
  };
  const context = { trigger };
  // الخطوات تقدر تنادي خطوات تانية (زي حلقة التعاون) من خلال ctx.run
  const runStep = (type, input) => getStep(type)(input, { env, run: runStep });

  for (const step of workflow.steps ?? []) {
    const rec = { id: step.id, type: step.type, status: 'running', attempts: 0 };
    run.steps.push(rec);
    onEvent({ event: 'step:start', step: rec });
    const t0 = Date.now();
    const maxAttempts = 1 + (step.retries ?? 0);

    while (true) {
      rec.attempts++;
      try {
        const input = resolve(step.input ?? {}, context);
        const output = await runStep(step.type, input);
        context[step.id] = output;
        rec.status = 'success';
        rec.output = output;
        break;
      } catch (err) {
        if (rec.attempts < maxAttempts) {
          await sleep(retryDelayMs * rec.attempts);
          continue;
        }
        rec.status = 'failed';
        rec.error = err.message;
        break;
      }
    }

    rec.ms = Date.now() - t0;
    onEvent({ event: 'step:end', step: rec });
    if (rec.status === 'failed') {
      run.status = 'failed';
      run.endedAt = new Date().toISOString();
      return run;
    }
  }

  run.status = 'success';
  run.endedAt = new Date().toISOString();
  return run;
}
