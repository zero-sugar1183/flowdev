import test from 'node:test';
import assert from 'node:assert/strict';
import { getPr, comment } from '../src/steps/github.js';

const env = { GITHUB_TOKEN: 'tok' };
function mockFetch(handler) {
  const calls = [];
  globalThis.fetch = async (url, opts = {}) => {
    calls.push({ url, opts });
    const { status = 200, body } = handler(url, opts);
    return { ok: status < 400, status, text: async () => body };
  };
  return calls;
}

test('reads PR info and diff', async () => {
  const calls = mockFetch((url, o) =>
    o.headers.accept.includes('diff')
      ? { body: 'diff --git a/x b/x' }
      : { body: JSON.stringify({ title: 'T', body: null, user: { login: 'me' }, html_url: 'u' }) }
  );
  const out = await getPr.execute({ repo: 'me/r', number: 1 }, { env });
  assert.equal(out.title, 'T');
  assert.equal(out.diff, 'diff --git a/x b/x');
  assert.equal(calls[0].opts.headers.authorization, 'Bearer tok');
});

test('truncates long diffs', async () => {
  mockFetch((url, o) =>
    o.headers.accept.includes('diff') ? { body: 'x'.repeat(100) } : { body: '{}' }
  );
  const out = await getPr.execute({ repo: 'me/r', number: 1, maxDiffChars: 10 }, { env });
  assert.equal(out.diff.length, 10);
  assert.equal(out.truncated, true);
});

test('posts a comment', async () => {
  const calls = mockFetch(() => ({ body: JSON.stringify({ id: 5, html_url: 'link' }) }));
  const out = await comment.execute({ repo: 'me/r', number: 2, body: 'hi' }, { env });
  assert.equal(out.url, 'link');
  assert.match(calls[0].url, /issues\/2\/comments$/);
  assert.equal(JSON.parse(calls[0].opts.body).body, 'hi');
});

test('rejects bad repo, bad number, missing token', async () => {
  await assert.rejects(() => getPr.execute({ repo: '../x', number: 1 }, { env }), /owner\/name/);
  await assert.rejects(() => getPr.execute({ repo: 'a/b', number: 'x' }, { env }), /number/);
  await assert.rejects(() => getPr.execute({ repo: 'a/b', number: 1 }, { env: {} }), /GITHUB_TOKEN/);
});

test('surfaces GitHub errors', async () => {
  mockFetch(() => ({ status: 404, body: 'Not Found' }));
  await assert.rejects(() => getPr.execute({ repo: 'a/b', number: 1 }, { env }), /404/);
});

test('lists open PRs', async () => {
  const { listPrs } = await import('../src/steps/github.js');
  mockFetch(() => ({ body: JSON.stringify([{ number: 3, title: 'x', draft: true, user: { login: 'u' }, head: { sha: 's' }, created_at: 'c', updated_at: 'u2', html_url: 'h' }]) }));
  const out = await listPrs.execute({ repo: 'me/r' }, { env });
  assert.deepEqual(out.prs, [{ number: 3, title: 'x', draft: true, author: 'u', sha: 's', created: 'c', updated: 'u2', url: 'h' }]);
});

test('PR info includes the head commit sha', async () => {
  mockFetch((url, o) =>
    o.headers.accept.includes('diff')
      ? { body: 'd' }
      : { body: JSON.stringify({ title: 'T', head: { sha: 'abcdef1234567890' } }) }
  );
  const out = await getPr.execute({ repo: 'me/r', number: 1 }, { env });
  assert.equal(out.sha, 'abcdef1234567890');
  assert.equal(out.sha7, 'abcdef1');
});
