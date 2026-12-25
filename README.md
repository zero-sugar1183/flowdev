# FlowDev

A small, local-first **workflow automation engine for developers** — chain AI models, JavaScript and GitHub into automatic workflows, with zero runtime dependencies.

> **Status:** early (v0.1). The engine and the pull-request watcher are tested and in daily use. Desktop notifications and auto-start are Windows-only; everything else runs anywhere Node.js 20+ runs.

## What it does today

**Automatic AI code review for GitHub pull requests.** A background watcher polls your repositories; when a new PR appears it fetches the diff, asks an AI model to review it, posts the review as a PR comment, and shows a desktop notification.

```
new PR ──► github.pr.get ──► ai.gemini ──► github.comment ──► notification
```

No server, no domain, no webhooks: it runs on your own machine and polls.

## Features

- **Workflow engine** — steps run in order, each step's output feeds the next (`{{review.output}}`), with per-step retries and a full run record.
- **AI steps** — Gemini, Claude, and any OpenAI-compatible API (OpenAI, DeepSeek, OpenRouter, Ollama…).
- **Writer / reviewer loop** (`ai.loop`) — one model writes, another reviews, repeat until approved or a round limit is hit.
- **JavaScript step** (`code.js`) and **HTTP step** (`http.request`) for custom logic and any API.
- **GitHub steps** — read PRs and diffs, list open PRs, post comments.
- **Morning digest** — once a day (time configurable) it writes a Markdown report of open PRs to `reports/` and notifies you.
- **Plugins** — drop a `.js` file in `plugins/` to add a new step type, no changes to the engine.
- **Workflows are plain JSON files**, so they can live in version control.
- **Zero dependencies**, 31 automated tests (`npm test`).

## Quick start

Requires [Node.js](https://nodejs.org) 20 or newer.

```bash
git clone https://github.com/zero-sugar1183/flowdev.git
cd flowdev
npm test
node src/cli.js workflows/hello.json
```

### Use the AI steps

1. Copy `.env.example` to `.env`.
2. Add a Gemini API key (free tier available from Google AI Studio). Claude/OpenAI keys are optional.
3. Run a workflow:

```bash
node src/cli.js workflows/write-and-review.example.json
```

### Review pull requests automatically

1. Create a **fine-grained GitHub token** limited to the repositories you want, with *Pull requests: Read and write* and *Contents: Read-only*. Put it in `.env` as `GITHUB_TOKEN`.
2. List your repositories in `flowdev.config.json`:

```json
{
  "repos": ["your-user/your-repo"],
  "workflow": "workflows/pr-review.json",
  "everyMinutes": 5
}
```

3. Start the watcher:

```bash
node src/watch.js --config flowdev.config.json --skip-existing
```

`--skip-existing` marks PRs that are already open as seen, so only new ones are reviewed. Stop it with `node src/watch.js --stop`.

**Windows:** `node src/install-startup.js` runs the watcher hidden at every sign-in (logs in `logs/watch.log`); `--remove` undoes it.

### Morning digest

Add `"digestAt": "09:00"` to `flowdev.config.json`. Once a day, after that time, the watcher writes `reports/digest-<date>-<repo>.md` (open PRs, who opened them, how long they have been open) and shows a notification. If the computer was off at that time, the digest is built as soon as it is back on. Build one right now with:

```bash
node src/watch.js --config flowdev.config.json --digest-now
```

### Dashboard

A small local web dashboard (Arabic, right-to-left, read-only) shows whether the watcher is running, every PR and its review status, daily reports, recent runs and the watcher log:

```bash
node src/ui.js --open     # then it opens http://localhost:4317
```

It listens on `127.0.0.1` only, never reads `.env`, and renders all data as plain text.

## Workflow format

```json
{
  "name": "Review a pull request",
  "steps": [
    { "id": "pr", "type": "github.pr.get",
      "input": { "repo": "{{trigger.repo}}", "number": "{{trigger.pr}}" } },
    { "id": "review", "type": "ai.gemini", "retries": 1,
      "input": { "prompt": "Review this diff:\n{{pr.diff}}" } },
    { "id": "comment", "type": "github.comment",
      "input": { "repo": "{{trigger.repo}}", "number": "{{trigger.pr}}", "body": "{{review.output}}" } }
  ]
}
```

| Step type | Purpose |
|---|---|
| `ai.gemini`, `ai.claude`, `ai.openai` | Call an AI model (`ai.openai` works with any compatible `baseUrl`) |
| `ai.loop` | Writer + reviewer collaboration loop |
| `code.js` | Run JavaScript (`data` in, `return` out) |
| `http.request` | Call any HTTP API |
| `github.pr.get` / `github.pr.list` / `github.comment` | Read PRs and comment |
| `file.write` | Save text into the `reports/` folder (no paths outside it) |
| `notify.desktop` | Windows desktop notification |

## Project layout

```
src/engine/     template resolver, step registry, workflow runner
src/steps/      built-in steps (AI, code, HTTP, GitHub)
src/triggers/   PR polling logic
src/watch.js    background watcher      src/cli.js   run one workflow
plugins/        your own step types     workflows/   example workflows
test/           automated tests
```

## Security and privacy notes

- API keys and tokens live in `.env` (git-ignored) and are never written to run logs.
- **Pull-request diffs are sent to the AI provider you configure.** Don't point this at code you aren't allowed to share with that provider.
- The `code.js` step uses Node's `vm` module, which is **not a hardened sandbox**. Only run workflows you wrote or trust.
- Use fine-grained tokens limited to specific repositories, with short expiry.

## Roadmap

- Desktop UI
- Re-review when new commits are pushed to an open PR
- Cost tracking per run
- More connectors (Telegram, email, Google Sheets)
- Stronger isolation for the code step

## License

MIT
