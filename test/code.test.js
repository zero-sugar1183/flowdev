import test from 'node:test';
import assert from 'node:assert/strict';
import { execute } from '../src/steps/code-js.js';

test('يرجّع النتيجة والـ logs', async () => {
  const out = await execute({ code: 'console.log("hi"); return data * 2;', data: 21 });
  assert.equal(out.result, 42);
  assert.deepEqual(out.logs, ['hi']);
});
test('يوقف الحلقة اللانهائية', async () => {
  await assert.rejects(() => execute({ code: 'while(true){}', timeoutMs: 200 }));
});
test('لا يرى require ولا process', async () => {
  const out = await execute({ code: 'return [typeof require, typeof process];' });
  assert.deepEqual(out.result, ['undefined', 'undefined']);
});
