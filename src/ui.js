import { spawn } from 'node:child_process';
import { createUiServer } from './ui/server.js';

const args = process.argv.slice(2);
const port = Number(args.includes('--port') ? args[args.indexOf('--port') + 1] : 4317);
const url = `http://localhost:${port}`;

const server = createUiServer({ root: process.cwd() });
server.on('error', (e) => {
  console.log(e.code === 'EADDRINUSE' ? `Port ${port} is busy. Try: node src/ui.js --port ${port + 1}` : e.message);
  process.exit(1);
});
server.listen(port, '127.0.0.1', () => {
  console.log(`Dashboard running at ${url}  (Ctrl+C to stop)`);
  if (args.includes('--open') && process.platform === 'win32') {
    spawn('cmd', ['/c', 'start', '', url], { stdio: 'ignore', detached: true }).unref();
  }
});
