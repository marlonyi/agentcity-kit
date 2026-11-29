/**
 * Account page of the team server (self-contained; CSP nonce placeholder __NONCE__, CSRF token __CSRF__).
 * Data from the API is rendered with textContent only.
 */
export const ACCOUNT_PAGE = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<meta name="agentcity-csrf" content="__CSRF__">
<title>AgentCity · Servidor de equipo</title>
<style nonce="__NONCE__">
:root{color-scheme:light dark;--bg:light-dark(#f6f7fb,#0b1020);--card:light-dark(#fff,#141b31);--ink:light-dark(#141a2e,#e8ecf7);--mute:light-dark(#5b6480,#97a0bd);--line:light-dark(#dde2ee,#243052);--accent:#2d6cdf;--no:#c93b3b}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
main{max-width:860px;margin:0 auto;padding:28px 18px 60px}
h1{font-size:26px;margin:0 0 4px}h2{font-size:18px;margin:0 0 10px}
.mute{color:var(--mute)}.small{font-size:13px}
section{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:18px;margin-top:18px}
table{width:100%;border-collapse:collapse;font-size:14px}td,th{text-align:left;padding:8px 6px;border-top:1px solid var(--line)}
th{font-weight:600;color:var(--mute);border-top:0}
button,.btn{min-height:40px;padding:0 14px;border-radius:10px;border:1px solid var(--line);background:var(--card);color:var(--ink);font:600 14px inherit;cursor:pointer;text-decoration:none;display:inline-flex;align-items:center}
.primary{background:var(--accent);border-color:var(--accent);color:#fff}.danger{color:var(--no)}
button:focus-visible,.btn:focus-visible,input:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
input{min-height:40px;padding:0 10px;border-radius:10px;border:1px solid var(--line);background:var(--bg);color:var(--ink);font:16px inherit}
.row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
pre{background:var(--bg);border:1px solid var(--line);border-radius:10px;padding:10px;overflow-x:auto;white-space:pre-wrap;overflow-wrap:anywhere}
.hidden{display:none}
</style>
</head>
<body>
<main>
<h1 id="t-title"></h1>
<p class="mute" id="t-intro"></p>
<section id="anon" class="hidden"><p id="t-anon"></p><a class="btn primary" href="/auth/login" id="t-login"></a></section>
<div id="app" class="hidden">
  <section>
    <div class="row" style="justify-content:space-between">
      <div><strong id="me-name"></strong> <span class="mute" id="me-meta"></span></div>
      <button type="button" id="logout"></button>
    </div>
  </section>
  <section>
    <h2 id="t-tokens"></h2>
    <p class="mute small" id="t-tokens-intro"></p>
    <form id="new-token" class="row"><label class="small" for="token-name" id="t-token-name"></label>
      <input id="token-name" maxlength="60" required><button class="primary" type="submit" id="t-create"></button></form>
    <div id="created" class="hidden"><p class="small" id="t-once"></p><pre id="created-cmd"></pre></div>
    <table><thead><tr><th id="t-col-name"></th><th id="t-col-created"></th><th id="t-col-used"></th><th></th></tr></thead><tbody id="tokens"></tbody></table>
  </section>
  <section id="admin" class="hidden">
    <h2 id="t-members"></h2>
    <table><thead><tr><th id="t-col-person"></th><th id="t-col-handle"></th><th id="t-col-role"></th><th></th></tr></thead><tbody id="users"></tbody></table>
    <h2 style="margin-top:18px" id="t-log"></h2>
    <table><tbody id="log"></tbody></table>
  </section>
</div>
</main>
<script nonce="__NONCE__">
{
  const es = !/^en/i.test(navigator.language || '');
  const T = es ? {
    title: 'Servidor de equipo', intro: 'Tu equipo ve a sus agentes en la ciudad desde cualquier sitio. Aquí gestionas tus dispositivos.',
    anon: 'Entra con la cuenta de tu empresa para gestionar tus dispositivos.', login: 'Entrar con SSO', logout: 'Salir',
    tokens: 'Dispositivos', tokensIntro: 'Cada PC usa un token propio. Revócalo si pierdes el equipo.', tokenName: 'Nombre del PC', create: 'Crear token',
    once: 'Copia esta línea en ese PC. El token no se vuelve a mostrar:', colName: 'Nombre', colCreated: 'Creado', colUsed: 'Último uso', revoke: 'Revocar',
    members: 'Miembros', colPerson: 'Persona', colHandle: 'Nombre en la ciudad', colRole: 'Rol', deactivate: 'Desactivar', activate: 'Activar',
    log: 'Accesos recientes', never: 'nunca', admin: 'administración', member: 'miembro', inactive: 'desactivado', error: 'Error: '
  } : {
    title: 'Team server', intro: 'Your team sees its agents in the city from anywhere. Manage your devices here.',
    anon: 'Sign in with your company account to manage your devices.', login: 'Sign in with SSO', logout: 'Sign out',
    tokens: 'Devices', tokensIntro: 'Each PC uses its own token. Revoke it if you lose the machine.', tokenName: 'PC name', create: 'Create token',
    once: 'Copy this line on that PC. The token is not shown again:', colName: 'Name', colCreated: 'Created', colUsed: 'Last used', revoke: 'Revoke',
    members: 'Members', colPerson: 'Person', colHandle: 'Name in the city', colRole: 'Role', deactivate: 'Deactivate', activate: 'Activate',
    log: 'Recent access', never: 'never', admin: 'admin', member: 'member', inactive: 'deactivated', error: 'Error: '
  };
  document.documentElement.lang = es ? 'es' : 'en';
  const $ = (id) => document.getElementById(id);
  const txt = (id, s) => { $(id).textContent = s; };
  for (const [id, k] of [['t-title','title'],['t-intro','intro'],['t-anon','anon'],['t-login','login'],['logout','logout'],['t-tokens','tokens'],
    ['t-tokens-intro','tokensIntro'],['t-token-name','tokenName'],['t-create','create'],['t-once','once'],['t-col-name','colName'],
    ['t-col-created','colCreated'],['t-col-used','colUsed'],['t-members','members'],['t-col-person','colPerson'],['t-col-handle','colHandle'],
    ['t-col-role','colRole'],['t-log','log']]) txt(id, T[k]);
  const csrf = document.querySelector('meta[name="agentcity-csrf"]').content;
  const el = (tag, text) => { const e = document.createElement(tag); if (text != null) e.textContent = text; return e; };
  const when = (s) => s ? new Date(s).toLocaleString() : T.never;
  const api = async (path, method = 'GET', body) => {
    const r = await fetch(path, { method, headers: { 'content-type': 'application/json', 'x-agentcity-csrf': csrf }, body: body ? JSON.stringify(body) : undefined });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.status);
    return r.json();
  };
  const fail = (e) => alertBox(T.error + e.message);
  const alertBox = (m) => { const p = el('p', m); p.className = 'danger small'; $('app').prepend(p); setTimeout(() => p.remove(), 6000); };

  async function load() {
    let me;
    try { me = await api('/api/me'); } catch { $('anon').classList.remove('hidden'); return; }
    $('app').classList.remove('hidden');
    txt('me-name', me.name);
    txt('me-meta', me.email + ' · ' + me.handle + ' · ' + T[me.role]);
    await tokens();
    if (me.role === 'admin') { $('admin').classList.remove('hidden'); await admin(me); }
  }
  async function tokens() {
    const list = await api('/api/tokens');
    const tb = $('tokens'); tb.replaceChildren();
    for (const t of list) {
      const tr = el('tr'); tr.append(el('td', t.name), el('td', when(t.createdAt)), el('td', when(t.lastUsedAt)));
      const td = el('td'); const b = el('button', T.revoke); b.type = 'button'; b.className = 'danger';
      b.onclick = () => api('/api/tokens/' + encodeURIComponent(t.id), 'DELETE').then(tokens, fail);
      td.append(b); tr.append(td); tb.append(tr);
    }
  }
  async function admin(me) {
    const users = await api('/api/users');
    const tb = $('users'); tb.replaceChildren();
    for (const u of users) {
      const tr = el('tr'); tr.append(el('td', u.name + ' · ' + u.email), el('td', u.handle), el('td', u.active ? T[u.role] : T.inactive));
      const td = el('td');
      if (u.id !== me.id) {
        const b = el('button', u.active ? T.deactivate : T.activate); b.type = 'button'; if (u.active) b.className = 'danger';
        b.onclick = () => api('/api/users/' + encodeURIComponent(u.id) + '/active', 'POST', { active: !u.active }).then(() => admin(me), fail);
        td.append(b);
      }
      tr.append(td); tb.append(tr);
    }
    const log = await api('/api/access-log');
    const lb = $('log'); lb.replaceChildren();
    for (const a of log.slice(0, 30)) { const tr = el('tr'); tr.append(el('td', when(a.ts)), el('td', a.actor), el('td', a.action + (a.target ? ' · ' + a.target : ''))); lb.append(tr); }
  }
  $('new-token').addEventListener('submit', (e) => {
    e.preventDefault();
    api('/api/tokens', 'POST', { name: $('token-name').value }).then((r) => {
      $('created').classList.remove('hidden');
      txt('created-cmd', 'agentcity sync join ' + location.origin + ' --token ' + r.token);
      $('token-name').value = '';
      return tokens();
    }, fail);
  });
  $('logout').addEventListener('click', () => api('/auth/logout', 'POST').then(() => location.reload(), () => location.reload()));
  load();
}
</script>
</body>
</html>
`;
