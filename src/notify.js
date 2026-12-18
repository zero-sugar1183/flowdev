import { spawn, spawnSync } from 'node:child_process';

// إشعار ويندوز بدون برامج إضافية.
// الطريقة الأساسية: Toast (نظام إشعارات ويندوز الحديث، ويفضل في مركز الإشعارات).
// لو فشلت لأي سبب، بنجرب بالون الأيقونة القديم.
// النص بيتبعت عن طريق متغيرات بيئة وبيتحط كنص خام (CreateTextNode)،
// فأي رموز غريبة في عنوان الـ PR متأثرش على الأمر.
const TOAST = [
  "[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null",
  "[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null",
  "$xml = New-Object Windows.Data.Xml.Dom.XmlDocument",
  "$xml.LoadXml(\"<toast><visual><binding template='ToastGeneric'><text/><text/></binding></visual></toast>\")",
  "$t = $xml.GetElementsByTagName('text')",
  "$t.Item(0).AppendChild($xml.CreateTextNode($env:FLOWDEV_TITLE)) | Out-Null",
  "$t.Item(1).AppendChild($xml.CreateTextNode($env:FLOWDEV_MSG)) | Out-Null",
  "$toast = New-Object Windows.UI.Notifications.ToastNotification($xml)",
  "$appId = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe'",
  "[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($appId).Show($toast)",
].join('; ');

const BALLOON = [
  'Add-Type -AssemblyName System.Windows.Forms',
  'Add-Type -AssemblyName System.Drawing',
  '$n = New-Object System.Windows.Forms.NotifyIcon',
  '$n.Icon = [System.Drawing.SystemIcons]::Information',
  '$n.Visible = $true',
  '$n.ShowBalloonTip(8000, $env:FLOWDEV_TITLE, $env:FLOWDEV_MSG, [System.Windows.Forms.ToolTipIcon]::Info)',
  'Start-Sleep -Seconds 9',
  '$n.Dispose()',
].join('; ');

const SCRIPT = `$ErrorActionPreference = 'Stop'; try { ${TOAST} } catch { ${BALLOON} }`;
const ARGS = ['-NoProfile', '-STA', '-Command', SCRIPT];

function envFor(title, message) {
  return {
    ...process.env,
    FLOWDEV_TITLE: String(title).slice(0, 60),
    FLOWDEV_MSG: String(message).slice(0, 240),
  };
}

export function notify(title, message, { platform = process.platform, spawnFn = spawn } = {}) {
  if (platform !== 'win32') return false;
  try {
    const child = spawnFn('powershell.exe', ARGS, {
      env: envFor(title, message),
      stdio: 'ignore',
      windowsHide: true,
    });
    child.on?.('error', () => {});
    child.unref?.();
    return true;
  } catch {
    return false;
  }
}

// فحص:  node src/notify.js --test
// بيجرب الإشعار بشكل ظاهر ويعرض أي خطأ
if (process.argv[1]?.endsWith('notify.js') && process.argv.includes('--test')) {
  if (process.platform !== 'win32') {
    console.log('Windows only.');
  } else {
    console.log('Sending a test notification...');
    const r = spawnSync('powershell.exe', ARGS, {
      env: envFor('FlowDev test', 'If you can read this, notifications work'),
      stdio: 'inherit',
    });
    console.log(`PowerShell exit code: ${r.status}${r.error ? ', error: ' + r.error.message : ''}`);
    console.log('Now look at the bottom-right corner, or press Win+N to open the notification center.');
  }
}
