import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { renderPage } from './page.js';
import { lockStatus } from '../lock.js';

// لوحة تحكم محلية (قراءة بس). بتسمع على 127.0.0.1 بس، ومبتقراش .env أبداً.
const readJson = (file, fallback) => {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
};

function tailLines(file, n) {
  try {
    const st = fs.statSync(file);
    const size = Math.min(st.size, 200_000);
    const fd = fs.openSync(file, 'r');
    const buf = Buffer.alloc(size);
    fs.readSync(fd, buf, 0, size, st.size - size);
    fs.closeSync(fd);
    let lines = buf.toString('utf8').split(/\r?\n/).filter(Boolean);
    if (size < st.size) lines = lines.slice(1); // أول سطر ممكن يكون مقطوع
    return lines.slice(-n);
  } catch { return []; }
}

const REPORT_NAME = /^[A-Za-z0-9._-]+\.md$/;

export function createUiServer({ root = process.cwd() } = {}) {
  const p = (...x) => path.join(root, ...x);

  const api = {
    state() {
      const state = readJson(p('data', 'state.json'), { prs: {} });
      const cfg = readJson(p('flowdev.config.json'), {});
      const prs = Object.entries(state.prs ?? {})
        .map(([key, r]) => ({
          key, status: r.status, reviews: r.reviews ?? 0, sha7: (r.sha ?? '').slice(0, 7),
          at: r.at, attempts: r.attempts, error: r.error, capped: Boolean(r.capped),
        }))
        .sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''));
      return {
        watcher: lockStatus(p('data', 'watch.lock')),
        config: { repos: cfg.repos ?? [], everyMinutes: cfg.everyMinutes ?? 5, digestAt: cfg.digestAt ?? null },
        digests: state.digests ?? {},
        prs,
      };
    },
    log() { return { lines: tailLines(p('logs', 'watch.log'), 40) }; },
    reports() {
      try {
        return fs.readdirSync(p('reports'))
          .filter((f) => REPORT_NAME.test(f))
          .map((name) => { const st = fs.statSync(p('reports', name)); return { name, size: st.size, modified: st.mtime.toISOString() }; })
          .sort((a, b) => b.modified.localeCompare(a.modified))
          .slice(0, 50);
      } catch { return []; }
    },
    report(name) {
      if (!REPORT_NAME.test(name) || name.startsWith('.')) return null;
      try { return { name, content: fs.readFileSync(p('reports', name), 'utf8').slice(0, 100_000) }; } catch { return null; }
    },
    runs() {
      try {
        return fs.readdirSync(p('runs'))
          .filter((f) => /^run-\d+\.json$/.test(f))
          .sort().reverse().slice(0, 15)
          .map((f) => {
            const r = readJson(p('runs', f), null);
            if (!r) return null;
            return {
              workflow: r.workflow, status: r.status, startedAt: r.startedAt,
              // من غير مخرجات الخطوات (ممكن تكون كبيرة أو فيها كود)
              steps: (r.steps ?? []).map((s) => ({ id: s.id, type: s.type, status: s.status, ms: s.ms, error: s.error })),
            };
          })
          .filter(Boolean);
      } catch { return []; }
    },
  };

  const server = http.createServer((req, res) => {
    const send = (code, body, type = 'application/json; charset=utf-8', extra = {}) => {
      res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...extra });
      res.end(typeof body === 'string' ? body : JSON.stringify(body));
    };

    // حماية من مواقع بتحاول تقرا اللوحة من المتصفح (DNS rebinding)
    const port = server.address()?.port;
    const host = req.headers.host ?? '';
    if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) return send(403, { error: 'forbidden host' });
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, { error: 'read-only' });

    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); } catch { return send(400, { error: 'bad url' }); }

    if (pathname === '/') {
      const nonce = crypto.randomBytes(16).toString('base64');
      const csp = `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;
      return send(200, renderPage(nonce), 'text/html; charset=utf-8', { 'content-security-policy': csp });
    }
    if (pathname === '/api/state') return send(200, api.state());
    if (pathname === '/api/log') return send(200, api.log());
    if (pathname === '/api/reports') return send(200, api.reports());
    if (pathname === '/api/runs') return send(200, api.runs());
    if (pathname.startsWith('/api/reports/')) {
      const r = api.report(pathname.slice('/api/reports/'.length));
      return r ? send(200, r) : send(404, { error: 'not found' });
    }
    return send(404, { error: 'not found' });
  });
  return server;
}
