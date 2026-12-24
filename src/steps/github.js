// خطوات GitHub: قراءة Pull Request وكتابة تعليق عليه
// التوكن بيتقرا من env (GITHUB_TOKEN) ومش بيتسجل في أي لوج.
const API = 'https://api.github.com';

function check(repo, number) {
  const parts = String(repo ?? '').split('/');
  const ok = parts.length === 2 && parts.every((p) => /^[\w.-]+$/.test(p) && p !== '.' && p !== '..');
  if (!ok) {
    throw new Error('github: "repo" must look like owner/name');
  }
  if (!/^\d+$/.test(String(number ?? ''))) {
    throw new Error('github: "number" must be a pull request number');
  }
}

function headers(env, accept = 'application/vnd.github+json') {
  const token = env.GITHUB_TOKEN;
  if (!token) throw new Error('Missing GitHub token: set GITHUB_TOKEN in your .env file');
  return {
    accept,
    authorization: `Bearer ${token}`,
    'x-github-api-version': '2022-11-28',
    'user-agent': 'flowdev',
  };
}

async function call(url, options) {
  const res = await fetch(url, { ...options, signal: AbortSignal.timeout(30000) });
  const text = await res.text();
  if (!res.ok) throw new Error(`GitHub request failed (${res.status}): ${text.slice(0, 200)}`);
  return text;
}

export const getPr = {
  type: 'github.pr.get',
  async execute({ repo, number, maxDiffChars = 60000 }, { env }) {
    check(repo, number);
    const base = `${API}/repos/${repo}/pulls/${number}`;
    const info = JSON.parse(await call(base, { headers: headers(env) }));
    const diff = await call(base, { headers: headers(env, 'application/vnd.github.diff') });
    return {
      title: info.title,
      body: info.body ?? '',
      author: info.user?.login,
      url: info.html_url,
      sha: info.head?.sha,
      sha7: (info.head?.sha ?? '').slice(0, 7),
      diff: diff.slice(0, maxDiffChars),
      truncated: diff.length > maxDiffChars,
    };
  },
};

export const comment = {
  type: 'github.comment',
  async execute({ repo, number, body }, { env }) {
    check(repo, number);
    if (!body || typeof body !== 'string') throw new Error('github.comment: "body" is required');
    const data = JSON.parse(
      await call(`${API}/repos/${repo}/issues/${number}/comments`, {
        method: 'POST',
        headers: { ...headers(env), 'content-type': 'application/json' },
        body: JSON.stringify({ body: body.slice(0, 60000) }),
      })
    );
    return { id: data.id, url: data.html_url };
  },
};

export const listPrs = {
  type: 'github.pr.list',
  async execute({ repo }, { env }) {
    check(repo, 1);
    const data = JSON.parse(
      await call(`${API}/repos/${repo}/pulls?state=open&per_page=50`, { headers: headers(env) })
    );
    return {
      prs: data.map((p) => ({
        number: p.number,
        title: p.title,
        draft: Boolean(p.draft),
        author: p.user?.login,
        sha: p.head?.sha,
        created: p.created_at,
        updated: p.updated_at,
        url: p.html_url,
      })),
    };
  },
};
