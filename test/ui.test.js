import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createUiServer } from '../src/ui/server.js';
import { renderPage } from '../src/ui/page.js';

let server, base, root, port;

before(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'ui-'));
  const w = (f, c) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), c); };
  w('.env', 'GEMINI_API_KEY=TOPSECRET');
  w('flowdev.config.json', JSON.stringify({ repos: ['me/r'], everyMinutes: 5, digestAt: '09:00' }));
  w('data/state.json', JSON.stringify({ prs: {
    'me/r#1': { status: 'done', reviews: 2, sha: 'abcdef1234', at: '2026-12-24T10:00:00Z' },
    '<img src=x onerror=alert(1)>#2': { status: 'failed', attempts: 3, error: 'boom', at: '2026-12-24T11:00:00Z' },
  }, digests: { 'me/r': '2026-12-24' } }));
  w('reports/digest-1.md', '# hello');
  w('reports/notes.txt', 'not a report');
  w('runs/run-1700000000001.json', JSON.stringify({ workflow: 'wf', status: 'success', startedAt: 'x', steps: [{ id: 'a', type: 't', status: 'success', ms: 5, output: 'SECRET-OUTPUT' }] }));
  w('logs/watch.log', ['l1', 'l2', 'l3'].join('\n') + '\n');
  server = createUiServer({ root });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  port = server.address().port;
  base = `http://127.0.0.1:${port}`;
});
after(() => server.close());

test('page: CSP with matching nonce, no innerHTML anywhere', async () => {
  const res = await fetch(base + '/');
  assert.equal(res.status, 200);
  const csp = res.headers.get('content-security-policy');
  const body = await res.text();
  const nonce = /nonce-([A-Za-z0-9+/=]+)/.exec(csp)[1];
  assert.ok(body.includes(`<script nonce="${nonce}">`));
  assert.ok(!renderPage('n').includes('innerHTML'));
  assert.ok(!renderPage('n').includes('eval('));
});

test('state: PRs sorted newest first, watcher not running, config exposed', async () => {
  const s = await (await fetch(base + '/api/state')).json();
  assert.equal(s.watcher.running, false);
  assert.deepEqual(s.config, { repos: ['me/r'], everyMinutes: 5, digestAt: '09:00' });
  assert.equal(s.prs.length, 2);
  assert.equal(s.prs[0].status, 'failed');
  assert.equal(s.prs[1].sha7, 'abcdef1');
  assert.equal(s.prs[1].reviews, 2);
});

test('reports: lists only .md and serves content', async () => {
  const list = await (await fetch(base + '/api/reports')).json();
  assert.deepEqual(list.map((r) => r.name), ['digest-1.md']);
  const r = await (await fetch(base + '/api/reports/digest-1.md')).json();
  assert.equal(r.content, '# hello');
});

test('path traversal and secrets are never served', async () => {
  for (const u of ['/api/reports/..%2F.env', '/api/reports/%2e%2e%2fflowdev.config.json', '/api/reports/notes.txt', '/.env', '/api/env', '/data/state.json']) {
    const res = await fetch(base + u);
    assert.equal(res.status, 404, u);
    assert.ok(!(await res.text()).includes('TOPSECRET'));
  }
});

test('runs: step outputs are not exposed', async () => {
  const text = await (await fetch(base + '/api/runs')).text();
  assert.ok(!text.includes('SECRET-OUTPUT'));
  const runs = JSON.parse(text);
  assert.equal(runs[0].workflow, 'wf');
  assert.equal(runs[0].steps[0].id, 'a');
});

test('log tail', async () => {
  const { lines } = await (await fetch(base + '/api/log')).json();
  assert.deepEqual(lines, ['l1', 'l2', 'l3']);
});

test('rejects foreign Host headers and non-GET methods', async () => {
  const status = (opts) => new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: '/api/state', ...opts }, (res) => { res.resume(); resolve(res.statusCode); });
    req.on('error', reject); req.end();
  });
  assert.equal(await status({ headers: { host: 'evil.example.com' } }), 403);
  assert.equal(await status({ headers: { host: `evil.example.com:${port}` } }), 403);
  assert.equal(await status({ method: 'POST' }), 405);
  assert.equal(await status({ headers: { host: `localhost:${port}` } }), 200);
});

test('page script compiles', async () => {
  const html = renderPage('n');
  const code = /<script nonce="n">([\s\S]*?)<\/script>/.exec(html)[1];
  const vm = await import('node:vm');
  assert.doesNotThrow(() => new vm.Script(code));
});
