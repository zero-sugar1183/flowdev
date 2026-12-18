import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from '../src/engine/template.js';

const ctx = { trigger: { diff: 'abc' }, a: { result: { n: 5 }, list: [1, 2] } };

test('نص كامل يحافظ على النوع', () => {
  assert.deepEqual(resolve('{{a.result}}', ctx), { n: 5 });
});
test('استبدال داخل نص', () => {
  assert.equal(resolve('diff={{trigger.diff}}!', ctx), 'diff=abc!');
});
test('قيمة ناقصة تبقى نص فاضي', () => {
  assert.equal(resolve('x{{nope.y}}z', ctx), 'xz');
});
test('كائنات ومصفوفات متداخلة', () => {
  assert.deepEqual(resolve({ k: ['{{trigger.diff}}', 7] }, ctx), { k: ['abc', 7] });
});
