/**
 * Página del panel de control: HTML, CSS y JS en un solo archivo, sin compilación.
 * (El JS del navegador no usa plantillas con comillas invertidas para no chocar con este string.)
 */
export function panelPage(): string {
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>ModaNet · Panel</title>
<style>
:root{--denim:#24305e;--denim2:#46527f;--tape:#f4c430;--chalk:#f2f3f7;--paper:#fff;--red:#c8323c;--stone:#616782;--line:#d8dbe6;--ok:#2f7d4f}
*{box-sizing:border-box}
body{margin:0;font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:var(--chalk);color:var(--denim)}
header{background:var(--denim);color:var(--chalk);padding:14px 20px;display:flex;align-items:center;justify-content:space-between;gap:12px}
header b{font-size:20px;letter-spacing:-.02em}
header small{color:#c9cee3;margin-left:8px}
.selvedge{height:6px;background:linear-gradient(#fff 0 2px,var(--red) 2px 4px,#fff 4px 6px)}
main{max-width:1060px;margin:0 auto;padding:20px}
h2{font-size:19px;margin:28px 0 10px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px}
.stat{background:var(--paper);border:1px solid var(--line);border-radius:10px;padding:12px 14px}
.stat .n{font-size:26px;font-weight:700;line-height:1.1}
.stat .l{color:var(--stone);font-size:13px}
.card{background:var(--paper);border:1px solid var(--line);border-radius:12px;padding:18px}
.row{display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end}
.row>label{flex:1 1 240px}
label{display:block;font-weight:600;font-size:14px}
label span{display:block;font-weight:400;color:var(--stone);font-size:12px}
input,select{width:100%;margin-top:4px;padding:10px 12px;border:1px solid var(--line);border-radius:8px;font:inherit;color:inherit;background:#fff}
input:focus,select:focus{outline:3px solid var(--tape);outline-offset:1px}
button{font:inherit;border:0;border-radius:999px;padding:9px 18px;cursor:pointer;font-weight:600;background:var(--paper);color:var(--denim);border:1px solid var(--line)}
button.primary{background:var(--tape);border-color:var(--tape)}
button.dark{background:var(--denim);color:var(--chalk);border-color:var(--denim)}
button.danger{color:var(--red);border-color:#e9b9bc}
button:disabled{opacity:.5;cursor:default}
.providers{display:flex;flex-wrap:wrap;gap:8px;margin:6px 0 16px}
.providers label{flex:0 0 auto;border:1px solid var(--line);border-radius:999px;padding:8px 14px;cursor:pointer;font-weight:600;background:#fff}
.providers input{display:none}
.providers label:has(input:checked){background:var(--denim);color:var(--chalk);border-color:var(--denim)}
.presets{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}
.presets button{padding:4px 10px;font-size:12px;font-weight:500}
.msg{margin-top:12px;padding:10px 12px;border-radius:8px;border-left:4px solid var(--tape);background:#fffbea}
.msg.err{border-color:var(--red);background:#fdf0f1;color:var(--red)}
.msg.ok{border-color:var(--ok);background:#eef8f2;color:var(--ok)}
table{width:100%;border-collapse:collapse;background:var(--paper);border:1px solid var(--line);border-radius:12px;overflow:hidden}
th,td{text-align:left;padding:10px 12px;border-bottom:1px solid var(--line);font-size:14px}
th{color:var(--stone);font-weight:600;background:#fafbfd}
.muted{color:var(--stone)}
.pill{display:inline-block;padding:2px 10px;border-radius:999px;font-size:12px;font-weight:600;background:var(--chalk)}
.pill.on{background:#e6f4ec;color:var(--ok)}.pill.off{background:#fdf0f1;color:var(--red)}
.hidden{display:none!important}
#login{max-width:360px;margin:12vh auto;padding:0 20px}
#login h1{font-size:34px;margin:0 0 4px;letter-spacing:-.03em}
.toggle{display:flex;align-items:center;gap:10px}
@media (max-width:600px){main{padding:14px}th:nth-child(3),td:nth-child(3){display:none}}
</style>
</head>
<body>
<section id="login" class="hidden">
  <h1>ModaNet</h1>
  <div class="selvedge" style="width:90px"></div>
  <p class="muted">Panel de control</p>
  <form id="loginForm">
    <label>Contraseña<input type="password" id="password" autocomplete="current-password" required autofocus></label>
    <div id="loginMsg"></div>
    <p><button class="dark" type="submit" style="width:100%">Entrar</button></p>
  </form>
</section>

<div id="app" class="hidden">
  <header><div><b>ModaNet</b><small>Panel de control</small></div><button id="logout">Salir</button></header>
  <div class="selvedge"></div>
  <main>
    <div id="aiBanner"></div>
    <h2>Estado</h2>
    <div class="grid" id="stats"></div>
    <p class="muted" id="version" style="font-size:13px;margin-top:10px"></p>

    <h2>Inteligencia artificial</h2>
    <div class="card">
      <form id="aiForm">
        <div class="providers">
          <label><input type="radio" name="provider" value="anthropic">Claude (Anthropic)</label>
          <label><input type="radio" name="provider" value="openai">Compatible con OpenAI</label>
          <label><input type="radio" name="provider" value="rules">Sin IA</label>
        </div>
        <div id="anthropicFields" class="row">
          <label>Clave de Anthropic<span id="anthropicKeyHint">Vacío = dejar la actual</span>
            <input id="anthropicApiKey" type="password" autocomplete="off" placeholder="sk-ant-…"></label>
        </div>
        <div id="openaiFields" class="row">
          <label>URL de la API<span>OpenAI, Gemini, OpenRouter, Ollama…</span>
            <input id="openaiBaseUrl" type="url">
            <div class="presets">
              <button type="button" data-url="https://api.openai.com/v1">OpenAI</button>
              <button type="button" data-url="https://generativelanguage.googleapis.com/v1beta/openai">Gemini</button>
              <button type="button" data-url="https://openrouter.ai/api/v1">OpenRouter</button>
              <button type="button" data-url="http://host.docker.internal:11434/v1">Ollama local</button>
            </div></label>
          <label>Clave de la API<span id="openaiKeyHint">Vacío = dejar la actual</span>
            <input id="openaiApiKey" type="password" autocomplete="off"></label>
        </div>
        <div id="modelFields" class="row" style="margin-top:12px">
          <label>Modelo para leer las fotos<span>Análisis de prendas</span><input id="visionModel" list="models"></label>
          <label>Modelo estilista<span>Creación de outfits</span><input id="stylistModel" list="models"></label>
          <datalist id="models">
            <option value="claude-haiku-5-5"><option value="claude-sonnet-5-5">
            <option value="gemini-3.1-flash-lite"><option value="gemini-3.5-flash-lite">
            <option value="gpt-5.4-nano"><option value="gpt-5.4-mini">
          </datalist>
        </div>
        <div class="row" style="margin-top:16px">
          <button type="button" id="testAi">Probar conexión</button>
          <button type="submit" class="primary">Guardar y aplicar</button>
          <button type="button" id="clearKey" class="danger" style="margin-left:auto">Borrar clave guardada</button>
        </div>
        <div id="aiMsg"></div>
      </form>
    </div>

    <h2>Probador virtual</h2>
    <div class="card">
      <p class="muted" style="margin-top:0;font-size:13px">Viste a la persona con el outfit usando su foto. Necesita un modelo de imágenes de pago por uso (Gemini u OpenAI) y la foto se envía a ese servicio. Sin esto, la app funciona igual pero sin esa vista.</p>
      <form id="tryForm">
        <div class="providers">
          <label><input type="radio" name="tryProvider" value="none">Desactivado</label>
          <label><input type="radio" name="tryProvider" value="gemini">Gemini</label>
          <label><input type="radio" name="tryProvider" value="openai">OpenAI</label>
        </div>
        <div id="tryFields" class="row">
          <label>Clave de la API<span id="tryKeyHint">Vacío = dejar la actual</span>
            <input id="tryKey" type="password" autocomplete="off"></label>
          <label>Modelo de imágenes<span>Vacío = el recomendado (el más fiel con tu foto y la ropa)</span><input id="tryModel" list="tryModels"></label>
          <datalist id="tryModels"><option value="gemini-3-pro-image"><option value="gemini-3.1-flash-image"><option value="gpt-image-1"></datalist>
        </div>
        <div class="row" style="margin-top:16px"><button type="submit" class="primary">Guardar y aplicar</button></div>
        <div id="tryMsg"></div>
        <div id="tryErr" class="muted" style="font-size:13px;margin-top:10px"></div>
      </form>
    </div>

    <h2>Mantenimiento</h2>
    <div class="card row">
      <div class="toggle" style="flex:1 1 260px">
        <span>Registro de cuentas nuevas</span> <span id="regPill" class="pill"></span>
        <button type="button" id="regToggle"></button>
      </div>
      <div style="flex:1 1 260px">
        <button type="button" id="retry">Reanalizar prendas con error</button>
        <div id="retryMsg" class="muted" style="font-size:13px;margin-top:6px"></div>
      </div>
    </div>

    <h2>Usuarios</h2>
    <table><thead><tr><th>Nombre</th><th>Email</th><th>Alta</th><th>Prendas</th><th>Outfits</th><th></th></tr></thead>
      <tbody id="users"></tbody></table>
  </main>
</div>

<script>
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var state = { settings: null };

  function api(path, opts) {
    opts = opts || {};
    var init = { method: opts.method || 'GET', headers: {}, credentials: 'same-origin' };
    if (opts.body !== undefined) { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(opts.body); }
    return fetch(path, init).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (res.status === 401 && path !== '/login') { show(false); throw new Error('Sesión caducada'); }
        if (!res.ok) throw new Error((data.error && data.error.message) || ('Error ' + res.status));
        return data;
      });
    });
  }
  function msg(el, text, kind) { el.innerHTML = ''; if (!text) return; var d = document.createElement('div'); d.className = 'msg ' + (kind || ''); d.textContent = text; el.appendChild(d); }
  function esc(s) { var d = document.createElement('div'); d.textContent = s == null ? '' : String(s); return d.innerHTML; }
  function show(logged) { $('login').classList.toggle('hidden', logged); $('app').classList.toggle('hidden', !logged); if (logged) load(); }
  function dur(s) { var d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60); return (d ? d + ' d ' : '') + (h ? h + ' h ' : '') + m + ' min'; }
  function date(iso) { return iso ? new Date(iso).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' }) : '—'; }

  function load() { loadOverview(); loadSettings(); loadUsers(); }

  function loadOverview() {
    api('/api/overview').then(function (o) {
      var c = o.counts;
      var items = [
        [c.users, 'Usuarios'], [c.garments, 'Prendas'], [c.photos, 'Fotos personales'], [c.outfits, 'Outfits creados'],
        [c.outfitsSaved, 'Outfits guardados'], [c.garmentsPending, 'Prendas en análisis'], [c.garmentsFailed, 'Análisis con error'],
        [o.memoryMb + ' MB', 'Memoria'], [dur(o.uptimeSec), 'Encendido']
      ];
      $('stats').innerHTML = items.map(function (i) { return '<div class="stat"><div class="n">' + esc(i[0]) + '</div><div class="l">' + esc(i[1]) + '</div></div>'; }).join('');
      $('version').textContent = 'Versión ' + o.version + (o.commit ? ' (' + o.commit + ')' : '') +
        (o.builtAt ? ', construida ' + date(o.builtAt) : '') + '. Base de datos: ' + o.db + '. Fotos: ' + o.storage + '. Node ' + o.node + '.';
      var b = $('aiBanner');
      if (o.ai.warning) msg(b, o.ai.warning, 'err');
      else msg(b, o.ai.usesRealAi ? 'IA activa: ' + o.ai.provider + ' (' + o.ai.models.stylist + ')' : 'La app funciona sin IA: las prendas y los outfits usan reglas básicas.', o.ai.usesRealAi ? 'ok' : '');
      $('retry').disabled = !c.garmentsFailed;
      var te = o.tryOnLastError, tryErr = $('tryErr');
      if (te) {
        var hint = /limit: 0|RESOURCE_EXHAUSTED|\(429\)/.test(te.message) ? ' Pista: Google no permite generar imágenes en la capa gratuita; hay que activar la facturación de la clave en AI Studio.' : '';
        tryErr.textContent = 'Último error del probador (' + date(te.at) + '): ' + te.message + hint;
      } else tryErr.textContent = '';
    }).catch(function () {});
  }

  function setProvider(p) {
    var r = document.querySelector('input[name=provider][value=' + p + ']'); if (r) r.checked = true;
    $('anthropicFields').classList.toggle('hidden', p !== 'anthropic');
    $('openaiFields').classList.toggle('hidden', p !== 'openai');
    $('modelFields').classList.toggle('hidden', p === 'rules');
    $('clearKey').classList.toggle('hidden', p === 'rules');
  }

  function loadSettings() {
    api('/api/settings').then(function (s) {
      state.settings = s;
      var ai = s.ai;
      setProvider(ai.provider);
      $('openaiBaseUrl').value = ai.openaiBaseUrl;
      $('visionModel').value = ai.visionModel;
      $('stylistModel').value = ai.stylistModel;
      $('anthropicApiKey').value = ''; $('openaiApiKey').value = '';
      $('anthropicKeyHint').textContent = ai.anthropicApiKey ? 'Guardada: ' + ai.anthropicApiKey + '. Vacío = dejarla' : 'No hay ninguna guardada';
      $('openaiKeyHint').textContent = ai.openaiApiKey ? 'Guardada: ' + ai.openaiApiKey + '. Vacío = dejarla' : 'No hay ninguna guardada (Ollama no la necesita)';
      var t = s.tryOn;
      setTry(t.provider);
      $('tryModel').value = t.provider === 'none' ? '' : t.model;
      $('tryKey').value = '';
      $('tryKeyHint').textContent = t.apiKey ? 'Guardada: ' + t.apiKey + '. Vacío = dejarla' : 'No hay ninguna guardada';
      var open = s.registrationOpen;
      $('regPill').textContent = open ? 'Abierto' : 'Cerrado'; $('regPill').className = 'pill ' + (open ? 'on' : 'off');
      $('regToggle').textContent = open ? 'Cerrar registro' : 'Abrir registro';
      state.regOpen = open;
    }).catch(function () {});
  }

  function setTry(p) {
    var r = document.querySelector('input[name=tryProvider][value=' + p + ']'); if (r) r.checked = true;
    $('tryFields').classList.toggle('hidden', p === 'none');
  }

  function loadUsers() {
    api('/api/users').then(function (r) {
      var rows = r.users.map(function (u) {
        return '<tr><td>' + esc(u.name) + '</td><td>' + esc(u.email) + '</td><td>' + esc(date(u.createdAt)) + '</td><td>' + u.garments +
          '</td><td>' + u.outfits + '</td><td><button class="danger" data-del="' + esc(u.id) + '" data-email="' + esc(u.email) + '">Borrar</button></td></tr>';
      });
      $('users').innerHTML = rows.join('') || '<tr><td colspan="6" class="muted">Todavía no hay usuarios.</td></tr>';
    }).catch(function () {});
  }

  function aiDraft() {
    var p = (document.querySelector('input[name=provider]:checked') || {}).value;
    var body = { provider: p, visionModel: $('visionModel').value.trim(), stylistModel: $('stylistModel').value.trim() };
    if (p === 'openai') body.openaiBaseUrl = $('openaiBaseUrl').value.trim();
    var ak = $('anthropicApiKey').value.trim(); if (ak) body.anthropicApiKey = ak;
    var ok = $('openaiApiKey').value.trim(); if (ok) body.openaiApiKey = ok;
    return body;
  }

  $('loginForm').addEventListener('submit', function (e) {
    e.preventDefault();
    api('/login', { method: 'POST', body: { password: $('password').value } })
      .then(function () { $('password').value = ''; msg($('loginMsg'), ''); show(true); })
      .catch(function (err) { msg($('loginMsg'), err.message, 'err'); });
  });
  $('logout').addEventListener('click', function () { api('/logout', { method: 'POST' }).then(function () { show(false); }); });

  document.querySelectorAll('input[name=provider]').forEach(function (r) { r.addEventListener('change', function () { setProvider(r.value); }); });
  document.querySelectorAll('.presets button').forEach(function (b) { b.addEventListener('click', function () { $('openaiBaseUrl').value = b.getAttribute('data-url'); }); });

  $('testAi').addEventListener('click', function () {
    var btn = $('testAi'); btn.disabled = true; msg($('aiMsg'), 'Probando…');
    api('/api/settings/ai/test', { method: 'POST', body: aiDraft() })
      .then(function (r) { msg($('aiMsg'), r.message, r.ok ? 'ok' : 'err'); })
      .catch(function (err) { msg($('aiMsg'), err.message, 'err'); })
      .then(function () { btn.disabled = false; });
  });
  $('aiForm').addEventListener('submit', function (e) {
    e.preventDefault();
    api('/api/settings/ai', { method: 'PUT', body: aiDraft() })
      .then(function (r) { msg($('aiMsg'), r.warning || ('Guardado. IA activa: ' + r.active + '.'), r.warning ? 'err' : 'ok'); loadSettings(); loadOverview(); })
      .catch(function (err) { msg($('aiMsg'), err.message, 'err'); });
  });
  $('clearKey').addEventListener('click', function () {
    var p = (document.querySelector('input[name=provider]:checked') || {}).value;
    var field = p === 'openai' ? 'openaiApiKey' : 'anthropicApiKey';
    if (!confirm('¿Borrar la clave guardada en el panel? Se volverá a usar la del archivo .env, si la hay.')) return;
    var body = {}; body[field] = null;
    api('/api/settings/ai', { method: 'PUT', body: body }).then(function () { msg($('aiMsg'), 'Clave borrada.', 'ok'); loadSettings(); loadOverview(); });
  });
  document.querySelectorAll('input[name=tryProvider]').forEach(function (r) { r.addEventListener('change', function () { setTry(r.value); $('tryModel').value = ''; }); });
  $('tryForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var p = (document.querySelector('input[name=tryProvider]:checked') || {}).value;
    var m = $('tryModel').value.trim();
    var body = { provider: p, model: (m === 'gemini-3-pro-image' || m === 'gpt-image-1') ? '' : m };
    var k = $('tryKey').value.trim(); if (k) body.apiKey = k;
    api('/api/settings/tryon', { method: 'PUT', body: body })
      .then(function (r) {
        msg($('tryMsg'), r.tryOn.active ? 'Guardado. El probador virtual está activo.' : (p === 'none' ? 'Probador desactivado.' : 'Guardado, pero falta la clave: sigue desactivado.'), r.tryOn.active || p === 'none' ? 'ok' : 'err');
        loadSettings();
      })
      .catch(function (err) { msg($('tryMsg'), err.message, 'err'); });
  });
  $('regToggle').addEventListener('click', function () {
    api('/api/settings/registration', { method: 'PUT', body: { open: !state.regOpen } }).then(loadSettings);
  });
  $('retry').addEventListener('click', function () {
    api('/api/garments/retry-failed', { method: 'POST' }).then(function (r) {
      $('retryMsg').textContent = r.requeued ? r.requeued + ' prendas en cola para reanalizar.' : 'No había prendas con error.';
      loadOverview();
    });
  });
  $('users').addEventListener('click', function (e) {
    var id = e.target.getAttribute && e.target.getAttribute('data-del'); if (!id) return;
    if (!confirm('¿Borrar la cuenta de ' + e.target.getAttribute('data-email') + ' con todas sus prendas, fotos y outfits? No se puede deshacer.')) return;
    api('/api/users/' + id, { method: 'DELETE' }).then(function () { loadUsers(); loadOverview(); });
  });

  api('/session').then(function (s) { show(s.loggedIn); });
  setInterval(function () { if (!$('app').classList.contains('hidden')) loadOverview(); }, 15000);
})();
</script>
</body>
</html>`;
}
