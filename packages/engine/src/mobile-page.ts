/**
 * Self-contained phone page for remote approvals (no external resources; CSP nonce placeholder __NONCE__).
 * The token arrives in the #t= fragment, is kept in sessionStorage and removed from the address bar.
 * Data from the engine is rendered with textContent only.
 */
export const MOBILE_PAGE = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>AgentCity · Aprobaciones</title>
<style nonce="__NONCE__">
:root{color-scheme:dark;--bg:#0b1020;--card:#141b31;--ink:#e8ecf7;--mute:#97a0bd;--line:#243052;--ok:#1f9d55;--no:#d64545;--warn:#f2b84b}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;padding:16px;padding-bottom:40px}
header{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:16px}
h1{font-size:20px;margin:0}
#status{font-size:13px;color:var(--mute)}
#status.bad{color:var(--warn)}
.empty{color:var(--mute);text-align:center;padding:48px 8px;border:1px dashed var(--line);border-radius:14px}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px;margin-bottom:14px}
.meta{font-size:13px;color:var(--mute);display:flex;flex-wrap:wrap;gap:4px 12px}
.action{font-size:18px;font-weight:600;margin:6px 0 4px}
.target{font:14px/1.4 ui-monospace,Consolas,monospace;background:#0b1226;border-radius:8px;padding:8px;overflow-wrap:anywhere;white-space:pre-wrap;max-height:160px;overflow:auto}
.reason{font-size:14px;color:var(--warn);margin-top:6px}
.row{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:12px}
button{min-height:52px;border:0;border-radius:12px;font-size:17px;font-weight:600;color:#fff;cursor:pointer}
button:focus-visible{outline:3px solid #fff;outline-offset:2px}
button:disabled{opacity:.5}
.allow{background:var(--ok)}.deny{background:var(--no)}
.note{font-size:12px;color:var(--mute);margin-top:24px}
</style>
</head>
<body>
<header><h1 id="title">Aprobaciones</h1><span id="status" role="status"></span></header>
<main id="list" aria-live="polite"></main>
<p class="note" id="note"></p>
<script nonce="__NONCE__">
{
  const es = !/^en/i.test(navigator.language || '');
  const T = es ? {
    title: 'Aprobaciones', empty: 'Nada pendiente. Esta página se actualiza sola.', allow: 'Permitir', deny: 'Denegar',
    live: 'Conectado', offline: 'Sin conexión con AgentCity', unauthorized: 'Enlace no válido o caducado: vuelve a escanear el QR.',
    locked: 'Demasiados intentos. Espera un minuto.', gone: 'Ya se decidió o caducó.',
    note: 'Solo ves acciones que esperan tu decisión. Nada de esto sale de tu red local.',
    reasons: { 'the agent explicitly requested human approval': 'El agente pidió aprobación humana explícitamente.' }
  } : {
    title: 'Approvals', empty: 'Nothing pending. This page refreshes by itself.', allow: 'Allow', deny: 'Deny',
    live: 'Connected', offline: 'Cannot reach AgentCity', unauthorized: 'Invalid or expired link: scan the QR code again.',
    locked: 'Too many attempts. Wait a minute.', gone: 'Already decided or expired.',
    note: 'You only see actions waiting for your decision. Nothing here leaves your local network.',
    reasons: {}
  };
  document.documentElement.lang = es ? 'es' : 'en';
  document.title = 'AgentCity · ' + T.title;
  document.getElementById('title').textContent = T.title;
  document.getElementById('note').textContent = T.note;

  const m = location.hash.match(/[#&]t=([A-Za-z0-9_-]+)/);
  let token = '';
  try {
    if (m) sessionStorage.setItem('agentcity-token', m[1]);
    token = (m && m[1]) || sessionStorage.getItem('agentcity-token') || '';
  } catch { token = (m && m[1]) || ''; }
  if (m) history.replaceState(null, '', location.pathname);

  const list = document.getElementById('list');
  const status = document.getElementById('status');
  const busy = new Set();
  let stopped = false;
  let offline = false;
  let last = [];

  const setStatus = (text, bad) => { status.textContent = text; status.className = bad ? 'bad' : ''; };
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const api = (path, init) => fetch(path, Object.assign({}, init, {
    headers: Object.assign({ authorization: 'Bearer ' + token, 'content-type': 'application/json' }, (init && init.headers) || {}),
    cache: 'no-store'
  }));

  const render = (items) => {
    list.replaceChildren();
    if (!items.length) { list.append(el('div', 'empty', T.empty)); return; }
    for (const a of items) {
      const card = el('article', 'card');
      const meta = el('div', 'meta');
      meta.append(el('span', '', a.tool), el('span', '', a.project || ''), el('span', '', new Date(a.createdAt).toLocaleTimeString()));
      card.append(meta, el('div', 'action', a.action || a.category || '?'));
      if (a.target) card.append(el('div', 'target', a.target));
      if (a.reason) card.append(el('div', 'reason', T.reasons[a.reason] || a.reason));
      const row = el('div', 'row');
      for (const d of ['allow', 'deny']) {
        const b = el('button', d, T[d]);
        b.type = 'button';
        b.disabled = busy.has(a.requestId) || offline;
        b.addEventListener('click', () => decide(a.requestId, d));
        row.append(b);
      }
      card.append(row);
      list.append(card);
    }
  };

  const handle = (r) => {
    if (r.status === 401) { stopped = true; setStatus(T.unauthorized, true); list.replaceChildren(); return false; }
    if (r.status === 429) { setStatus(T.locked, true); return false; }
    return true;
  };

  const refresh = async () => {
    if (stopped) return;
    try {
      const r = await api('/api/approvals');
      if (!handle(r)) return;
      last = await r.json();
      offline = false;
      render(last);
      setStatus(T.live, false);
    } catch {
      // keep the last list visible but never let a stale card be decided
      offline = true;
      render(last);
      setStatus(T.offline, true);
    }
  };

  const decide = async (id, decision) => {
    busy.add(id);
    try {
      const r = await api('/api/approvals/' + encodeURIComponent(id), { method: 'POST', body: JSON.stringify({ decision }) });
      if (handle(r) && r.status === 404) setStatus(T.gone, true);
    } catch { setStatus(T.offline, true); }
    busy.delete(id);
    refresh();
  };

  if (!token) { stopped = true; setStatus(T.unauthorized, true); }
  refresh();
  setInterval(refresh, 2000);
}
</script>
</body>
</html>
`;
