// صفحة لوحة التحكم (عربي، من اليمين لليسار). كل البيانات بتتعرض بـ textContent
// (مش innerHTML) عشان عنوان PR فيه كود خبيث ميشتغلش في الصفحة.
export function renderPage(nonce) {
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>FlowDev</title>
<style nonce="${nonce}">
  :root { --bg:#f6f7f9; --card:#fff; --text:#1c2128; --muted:#667085; --line:#e4e7ec; --ok:#16794c; --bad:#b42318; --warn:#b54708; --accent:#2f6feb; }
  @media (prefers-color-scheme: dark) {
    :root { --bg:#0e1116; --card:#161b22; --text:#e6edf3; --muted:#8b949e; --line:#2a313c; --ok:#3fb950; --bad:#f85149; --warn:#d29922; --accent:#58a6ff; }
  }
  * { box-sizing: border-box; }
  body { margin:0; background:var(--bg); color:var(--text); font-family: system-ui, "Segoe UI", Tahoma, sans-serif; line-height:1.6; }
  header { padding:16px 20px; border-bottom:1px solid var(--line); display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; }
  h1 { font-size:20px; margin:0; }
  main { max-width:1000px; margin:0 auto; padding:16px; display:grid; gap:16px; }
  section { background:var(--card); border:1px solid var(--line); border-radius:12px; padding:14px 16px; overflow-x:auto; }
  h2 { font-size:15px; margin:0 0 10px; color:var(--muted); font-weight:600; }
  table { width:100%; border-collapse:collapse; font-size:14px; }
  th, td { text-align:start; padding:8px 6px; border-bottom:1px solid var(--line); white-space:nowrap; }
  th { color:var(--muted); font-weight:600; }
  tr:last-child td { border-bottom:none; }
  .badge { padding:2px 10px; border-radius:999px; font-size:12px; border:1px solid currentColor; }
  .ok { color:var(--ok); } .bad { color:var(--bad); } .warn { color:var(--warn); } .muted { color:var(--muted); }
  .dot { display:inline-block; width:10px; height:10px; border-radius:50%; margin-inline-end:6px; background:currentColor; }
  pre { margin:0; padding:10px; background:var(--bg); border-radius:8px; font-size:12px; max-height:260px; overflow:auto; white-space:pre-wrap; word-break:break-word; text-align:left; }
  a { color:var(--accent); text-decoration:none; } a:hover { text-decoration:underline; }
  button { font:inherit; background:none; border:none; color:var(--accent); cursor:pointer; padding:0; }
  .row { display:flex; flex-wrap:wrap; gap:6px 24px; }
  .empty { color:var(--muted); font-size:14px; }
  #reportView { margin-top:10px; }
</style>
</head>
<body>
<header>
  <h1>FlowDev — لوحة التحكم</h1>
  <span class="muted" id="updated">…</span>
</header>
<main>
  <section>
    <h2>الحالة</h2>
    <div class="row" id="status"></div>
  </section>
  <section>
    <h2>الـ Pull Requests</h2>
    <div id="prs"></div>
  </section>
  <section>
    <h2>التقارير</h2>
    <div id="reports"></div>
    <div id="reportView"></div>
  </section>
  <section>
    <h2>آخر التشغيلات</h2>
    <div id="runs"></div>
  </section>
  <section>
    <h2>سجل المراقب (آخر الأسطر)</h2>
    <pre id="log" dir="ltr"></pre>
  </section>
</main>
<script nonce="${nonce}">
(function () {
  var $ = function (id) { return document.getElementById(id); };
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }
  function el(tag, text, cls) {
    var e = document.createElement(tag);
    if (text !== undefined && text !== null) e.textContent = String(text);
    if (cls) e.className = cls;
    return e;
  }
  function get(path) {
    return fetch(path, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error(path + ' ' + r.status);
      return r.json();
    });
  }
  function ago(iso) {
    if (!iso) return '-';
    var s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
    if (s < 60) return 'الآن';
    var m = Math.floor(s / 60); if (m < 60) return 'منذ ' + m + ' دقيقة';
    var h = Math.floor(m / 60); if (h < 48) return 'منذ ' + h + ' ساعة';
    return 'منذ ' + Math.floor(h / 24) + ' يوم';
  }
  function table(headers, rows) {
    var t = el('table'), thead = el('thead'), hr = el('tr');
    headers.forEach(function (h) { hr.appendChild(el('th', h)); });
    thead.appendChild(hr); t.appendChild(thead);
    var tb = el('tbody');
    rows.forEach(function (cells) {
      var tr = el('tr');
      cells.forEach(function (c) {
        var td = el('td');
        if (c instanceof Node) td.appendChild(c); else td.textContent = c;
        tr.appendChild(td);
      });
      tb.appendChild(tr);
    });
    t.appendChild(tb); return t;
  }
  function badge(text, cls) { return el('span', text, 'badge ' + cls); }

  var STATUS = {
    done: ['تمت المراجعة', 'ok'], failed: ['فشلت', 'bad'],
    skipped: ['تم تخطيها', 'muted'], running: ['جارية', 'warn'],
    success: ['نجح', 'ok']
  };
  function statusBadge(s) { var x = STATUS[s] || [s, 'muted']; return badge(x[0], x[1]); }

  function prLink(key) {
    var m = /^([\\w.-]+\\/[\\w.-]+)#(\\d+)$/.exec(key);
    if (!m) return el('span', key);
    var a = el('a', key);
    a.href = 'https://github.com/' + m[1] + '/pull/' + m[2];
    a.target = '_blank'; a.rel = 'noopener noreferrer';
    return a;
  }

  function renderState(s) {
    var st = $('status'); clear(st);
    var w = el('div');
    var dot = el('span', '', 'dot ' + (s.watcher.running ? 'ok' : 'bad'));
    w.appendChild(dot);
    w.appendChild(document.createTextNode(s.watcher.running ? 'المراقب شغال (PID ' + s.watcher.pid + ')' : 'المراقب واقف'));
    st.appendChild(w);
    st.appendChild(el('div', 'الفحص كل ' + s.config.everyMinutes + ' دقايق'));
    if (s.config.digestAt) st.appendChild(el('div', 'التقرير الصباحي الساعة ' + s.config.digestAt));
    var repos = el('div'); repos.appendChild(document.createTextNode('المستودعات: '));
    var rs = el('span', s.config.repos.join(', ') || '-'); rs.dir = 'ltr'; repos.appendChild(rs);
    st.appendChild(repos);

    var box = $('prs'); clear(box);
    if (!s.prs.length) { box.appendChild(el('div', 'لسه مفيش Pull Requests اتراجعت.', 'empty')); return; }
    box.appendChild(table(
      ['PR', 'الحالة', 'المراجعات', 'آخر commit', 'آخر تحديث'],
      s.prs.map(function (p) {
        var state = el('span');
        state.appendChild(statusBadge(p.status));
        if (p.capped) state.appendChild(el('span', ' (وصل للحد الأقصى)', 'muted'));
        if (p.status === 'failed' && p.error) state.appendChild(el('span', ' ' + p.error, 'bad'));
        return [prLink(p.key), state, String(p.reviews), p.sha7 || '-', ago(p.at)];
      })
    ));
  }

  function renderReports(list) {
    var box = $('reports'); clear(box);
    if (!list.length) { box.appendChild(el('div', 'لسه مفيش تقارير.', 'empty')); return; }
    box.appendChild(table(['التقرير', 'آخر تعديل', ''], list.map(function (r) {
      var b = el('button', 'عرض');
      b.addEventListener('click', function () { openReport(r.name); });
      var name = el('span', r.name); name.dir = 'ltr';
      return [name, ago(r.modified), b];
    })));
  }
  function openReport(name) {
    get('/api/reports/' + encodeURIComponent(name)).then(function (r) {
      var v = $('reportView'); clear(v);
      var pre = el('pre', r.content); pre.dir = 'ltr';
      v.appendChild(pre);
    }).catch(function () {});
  }

  function renderRuns(list) {
    var box = $('runs'); clear(box);
    if (!list.length) { box.appendChild(el('div', 'لسه مفيش تشغيلات.', 'empty')); return; }
    box.appendChild(table(['الـ workflow', 'النتيجة', 'الخطوات', 'الوقت'], list.map(function (r) {
      var steps = r.steps.map(function (s) { return s.id + (s.status === 'success' ? ' ✔' : ' ✘'); }).join('  ');
      var sp = el('span', steps); sp.dir = 'ltr';
      return [r.workflow, statusBadge(r.status), sp, ago(r.startedAt)];
    })));
  }

  function refresh() {
    Promise.all([get('/api/state'), get('/api/reports'), get('/api/runs'), get('/api/log')])
      .then(function (a) {
        renderState(a[0]); renderReports(a[1]); renderRuns(a[2]);
        var pre = $('log'); pre.textContent = a[3].lines.join('\\n') || '(فاضي)';
        pre.scrollTop = pre.scrollHeight;
        $('updated').textContent = 'اتحدثت ' + new Date().toLocaleTimeString('ar-EG');
      })
      .catch(function () { $('updated').textContent = 'تعذر الاتصال بالبرنامج'; });
  }
  refresh();
  setInterval(refresh, 10000);
})();
</script>
</body>
</html>`;
}
