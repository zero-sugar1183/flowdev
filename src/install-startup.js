import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { stopRunning } from './lock.js';

// يبني ملف VBS صغير بيشغّل المراقب مخفي (من غير شاشة سودا)
export function buildVbs({ nodePath, projectDir }) {
  const q = (s) => s.replace(/"/g, '""');
  return [
    'Set sh = CreateObject("WScript.Shell")',
    `sh.CurrentDirectory = "${q(projectDir)}"`,
    `sh.Run """${q(nodePath)}"" src\\watch.js --config flowdev.config.json --log-file logs\\watch.log", 0, False`,
  ].join('\r\n') + '\r\n';
}

export function startupDir(appData = process.env.APPDATA) {
  return path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup');
}

// WSH بيفهم ملفات UTF-16 لو ليها BOM (آمن لو المسار فيه حروف مش إنجليزي)
export function encodeVbs(text) {
  return Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')]);
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('install-startup.js')) {
  if (process.platform !== 'win32') {
    console.log('This installer is for Windows only.');
    process.exit(1);
  }
  const vbsPath = path.join(startupDir(), 'FlowDev.vbs');
  if (process.argv.includes('--remove')) {
    const pid = stopRunning('data/watch.lock');
    if (pid) console.log(`Stopped the running watcher (pid ${pid}).`);
    if (fs.existsSync(vbsPath)) { fs.unlinkSync(vbsPath); console.log('Removed from Windows startup.'); }
    else console.log('Was not installed.');
  } else {
    if (!fs.existsSync('flowdev.config.json')) {
      console.log('Missing flowdev.config.json in this folder.');
      process.exit(1);
    }
    fs.writeFileSync(vbsPath, encodeVbs(buildVbs({ nodePath: process.execPath, projectDir: process.cwd() })));
    console.log('Installed: FlowDev will start automatically (hidden) when you sign in to Windows.');
    spawn('wscript.exe', [vbsPath], { detached: true, stdio: 'ignore' }).unref();
    console.log('Started now in the background. Log file: logs\\watch.log');
  }
}
