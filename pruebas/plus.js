// Mi Rutina Plus de punta a punta: servidor real (Pages Functions con Wrangler y base D1 local),
// Mercado Pago simulado y la app en un dominio de prueba (en localhost el cobro no aplica).
// Requiere internet la primera vez para que npx descargue Wrangler.
const { chromium } = require('playwright');
const http = require('http'), crypto = require('crypto'), path = require('path'), fs = require('fs'), os = require('os');
const { spawn } = require('child_process');

const RAIZ = path.join(__dirname, '..');
const libre = () => new Promise((ok) => { const s = http.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });

/** Mercado Pago de mentira: guarda suscripciones y tiene una página de pago. */
function simuladorMP(puerto) {
  const subs = new Map(), llamadas = [], claude = [], sim = { subs, llamadas, claude, fallar: null }; // fallar(metodo, ruta) → true: responde error 500
  const srv = http.createServer((req, res) => {
    let cuerpo = ''; req.on('data', (c) => { cuerpo += c; });
    req.on('end', () => {
      const u = new URL(req.url, 'http://x'), d = cuerpo ? JSON.parse(cuerpo) : {};
      llamadas.push(req.method + ' ' + u.pathname + ' ' + (req.headers.authorization || ''));
      const enviar = (s, o) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
      if (sim.fallar && sim.fallar(req.method, u.pathname)) return enviar(500, { message: 'caído' });
      let m;
      if (req.method === 'POST' && u.pathname === '/preapproval') {
        const id = 'pre' + crypto.randomBytes(6).toString('hex');
        subs.set(id, { id, status: 'pending', ...d, init_point: 'http://127.0.0.1:' + puerto + '/pagar?id=' + id });
        return enviar(201, subs.get(id));
      }
      if ((m = /^\/preapproval\/(\w+)$/.exec(u.pathname))) {
        const s = subs.get(m[1]); if (!s) return enviar(404, { message: 'no existe' });
        if (req.method === 'PUT') Object.assign(s, d);
        return enviar(200, s);
      }
      if (u.pathname === '/pagar') { // página de pago: al pagar autoriza y vuelve a la app
        const s = subs.get(u.searchParams.get('id'));
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        return res.end(`<!doctype html><title>Mercado Pago</title><p id="monto">${s.auto_recurring.transaction_amount} ${s.auto_recurring.currency_id} · ${s.payer_email}${s.auto_recurring.free_trial ? ' · prueba ' + s.auto_recurring.free_trial.frequency + ' ' + s.auto_recurring.free_trial.frequency_type : ''}</p>
          <a id="pagar" href="/autorizar?id=${s.id}">Pagar</a>`);
      }
      if (req.method === 'POST' && u.pathname === '/v1/messages') { // Claude de mentira
        claude.push({ clave: req.headers['x-api-key'], version: req.headers['anthropic-version'], ...d });
        if (/FALLAR/.test(JSON.stringify(d.messages))) return enviar(529, { type: 'error', error: { type: 'overloaded_error', message: 'ocupado' } });
        // Como Haiku 5.5: sin «thinking: disabled» se gasta max_tokens pensando y no escribe texto
        if (!(d.thinking && d.thinking.type === 'disabled')) return enviar(200, { model: d.model, stop_reason: 'max_tokens', content: [{ type: 'thinking', thinking: '', signature: 'x' }] });
        return enviar(200, { model: d.model, stop_reason: 'end_turn', content: [{ type: 'text', text: 'Sube 2,5 kg en press banca la próxima sesión.' }] });
      }
      if (u.pathname === '/autorizar') {
        const s = subs.get(u.searchParams.get('id'));
        const ft = s.auto_recurring.free_trial; // con prueba gratis, el primer cobro es al terminarla
        s.status = 'authorized'; s.next_payment_date = new Date(Date.parse(s.auto_recurring.start_date) + (ft ? ft.frequency * 86400000 : 0)).toISOString();
        res.writeHead(302, { Location: s.back_url }); return res.end();
      }
      enviar(404, { message: 'ruta' });
    });
  });
  return Object.assign(sim, { srv });
}

module.exports = async (_BASE, FOTOS) => {
  const r = [];
  const ok = (n, c, d) => r.push((c ? 'OK    ' : 'FALLA ') + n + (d !== undefined ? '  [' + d + ']' : ''));
  const pMP = await libre(), pApp = await libre(), SECRETO = 'secreto-webhook-prueba';
  const mp = simuladorMP(pMP); await new Promise((ok) => mp.srv.listen(pMP, '127.0.0.1', ok));
  const datos = fs.mkdtempSync(path.join(os.tmpdir(), 'mirutina-d1-'));
  // Lee la base D1 local (SQLite de Wrangler) para revisar qué se guarda realmente
  const d1Sql = async (sql) => {
    const buscar = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? buscar(path.join(d, e.name)) : /\.sqlite$/.test(e.name) ? [path.join(d, e.name)] : []);
    return buscar(datos).map((f) => { try { return require('child_process').execFileSync('python3', ['-I', '-c', 'import sqlite3,sys; c=sqlite3.connect(sys.argv[1]); print(c.execute(sys.argv[2]).fetchall())', f, sql]).toString(); } catch (e) { return ''; } }).join('\n');
  };
  const wr = spawn('npx', ['-y', 'wrangler@4.173.1', 'pages', 'dev', '.', '--port', String(pApp), '--ip', '0.0.0.0', '--d1', 'DB', '--persist-to', datos,
    '--binding', 'MP_ACCESS_TOKEN=APP_USR-prueba', 'MP_API=http://127.0.0.1:' + pMP, 'MP_WEBHOOK_SECRET=  ' + SECRETO + ' \n', // con espacios y salto de línea, como al pegarla mal
    'ANTHROPIC_API_KEY=sk-ant-prueba', 'ANTHROPIC_API=http://127.0.0.1:' + pMP, '--show-interactive-dev-session=false'],
  { cwd: RAIZ, detached: true, env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' } }); // grupo propio: se cierra entero al final
  let salida = ''; wr.stdout.on('data', (x) => { salida += x; }); wr.stderr.on('data', (x) => { salida += x; });
  // La app se abre en 127.0.0.2: el navegador la trata como segura (como el sitio real con https) y para la app
  // no es «este computador», así que el cobro aplica. En 127.0.0.1 (localhost) todo queda libre.
  const ORIGEN = 'http://127.0.0.2:' + pApp, LOCAL = 'http://127.0.0.1:' + pApp;
  const api = (metodo, ruta, datos, token, extra = {}) => fetch(LOCAL + ruta, { method: metodo,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...extra }, body: datos ? JSON.stringify(datos) : undefined })
    .then(async (x) => ({ s: x.status, j: await x.json().catch(() => ({})) }));
  const firma = (id, reqId, ts) => 'ts=' + ts + ',v1=' + crypto.createHmac('sha256', SECRETO).update('id:' + id + ';request-id:' + reqId + ';ts:' + ts + ';').digest('hex');
  let b;
  try {
    for (let i = 0; i < 120; i++) { try { const x = await fetch(LOCAL + '/api/estado'); if (x.status === 401) break; } catch (e) { /* aún no */ } await new Promise((ok) => setTimeout(ok, 1000)); }

    // --- Servidor directo
    let cfg = await api('GET', '/api/config');
    ok('Con base de datos y Mercado Pago configurados, el interruptor de Plus está encendido', cfg.s === 200 && cfg.j.plus === true && cfg.j.precio === 1990);
    ok('La configuración informa el plan anual y Claude en la web', cfg.j.precio_anual === 17990 && cfg.j.ia === true);
    let x = await api('POST', '/api/registro', { correo: 'mala', clave: 'Corta' });
    ok('Registro rechaza correo inválido', x.s === 400 && /correo válido/.test(x.j.error), x.s);
    x = await api('POST', '/api/registro', { correo: 'api@correo.cl', clave: 'ClaveSegura2026', acepta: false });
    ok('Registro exige aceptar los términos', x.s === 400 && /términos/.test(x.j.error));
    x = await api('POST', '/api/registro', { correo: 'Api@Correo.cl', clave: 'ClaveSegura2026', acepta: true });
    const tApi = x.j.token;
    ok('Registro crea la cuenta sin prueba automática: la prueba se ofrece al suscribirse', x.s === 201 && tApi && x.j.acceso === false && x.j.prueba_disponible === true && x.j.prueba_hasta <= Date.now(), JSON.stringify(x.j).slice(0, 160));
    x = await api('POST', '/api/registro', { correo: 'api@correo.cl', clave: 'OtraClave2026x', acepta: true });
    ok('No permite dos cuentas con el mismo correo', x.s === 409);
    x = await api('POST', '/api/entrar', { correo: 'api@correo.cl', clave: 'Equivocada123' });
    ok('Contraseña equivocada: mensaje genérico', x.s === 401 && /Correo o contraseña incorrectos/.test(x.j.error));
    x = await api('GET', '/api/estado', null, 'x'.repeat(43));
    ok('Sin sesión válida el estado responde 401', x.s === 401);
    x = await api('POST', '/api/suscribir', null, tApi, { Origin: 'https://sitio-malicioso.com' });
    ok('Rechaza llamadas desde otro sitio', x.s === 403);
    x = await api('POST', '/api/suscribir', null, tApi);
    const pre = [...mp.subs.values()].find((s) => s.payer_email === 'api@correo.cl');
    ok('Suscribir crea el cobro en Mercado Pago: $1.990 CLP mensual al correo de la cuenta', x.s === 200 && /\/pagar\?id=/.test(x.j.url) && pre.auto_recurring.transaction_amount === 1990
      && pre.auto_recurring.currency_id === 'CLP' && pre.auto_recurring.frequency === 1 && pre.auto_recurring.frequency_type === 'months', JSON.stringify(pre && pre.auto_recurring));
    ok('La prueba gratis va en Mercado Pago: 7 días con tarjeta registrada', x.j.prueba === true && pre.auto_recurring.free_trial && pre.auto_recurring.free_trial.frequency === 7 && pre.auto_recurring.free_trial.frequency_type === 'days'
      && Math.abs(Date.parse(pre.auto_recurring.start_date) - Date.now()) < 180000, JSON.stringify(pre.auto_recurring));
    const xRe = await api('POST', '/api/suscribir', null, tApi);
    ok('Si se vuelve a tocar Suscribirme con un pago pendiente, reutiliza el mismo enlace (no crea otra suscripción)',
      xRe.s === 200 && xRe.j.url === x.j.url && [...mp.subs.values()].filter((s) => s.payer_email === 'api@correo.cl').length === 1);
    // Plan anual: con un pago mensual pendiente, se cancela ese y se crea el anual
    const xA = await api('POST', '/api/suscribir', { plan: 'anual' }, tApi);
    const preA = [...mp.subs.values()].find((s) => s.payer_email === 'api@correo.cl' && s.auto_recurring.frequency === 12);
    ok('Plan anual: $17.990 CLP cada 12 meses, también con la prueba de 7 días', xA.s === 200 && preA && preA.auto_recurring.transaction_amount === 17990 && preA.auto_recurring.frequency_type === 'months'
      && preA.auto_recurring.free_trial && preA.auto_recurring.free_trial.frequency === 7 && /anual/.test(preA.reason), JSON.stringify(preA && preA.auto_recurring));
    ok('Al elegir el anual, el pago mensual pendiente se cancela (nunca quedan dos)', pre.status === 'cancelled');
    x = await api('POST', '/api/suscribir', { plan: 'mensual' }, tApi);
    const pre2 = [...mp.subs.values()].find((s) => s.payer_email === 'api@correo.cl' && s.status === 'pending' && s.auto_recurring.frequency === 1);
    ok('Y al volver al mensual, se cancela el anual pendiente', x.s === 200 && preA.status === 'cancelled' && pre2);
    ok('El servidor usa el Access Token guardado como secreto', mp.llamadas.some((l) => l.startsWith('POST /preapproval Bearer APP_USR-prueba')));
    // Aviso de Mercado Pago (webhook): firma falsa rechazada, firma buena actualiza
    pre2.status = 'authorized'; pre2.next_payment_date = new Date(Date.now() + 7 * 86400000).toISOString();
    x = await fetch(LOCAL + '/api/mp/webhook?data.id=' + pre2.id + '&type=subscription_preapproval', { method: 'POST', headers: { 'x-signature': 'ts=1,v1=00', 'x-request-id': 'r1' }, body: '{}' });
    ok('Webhook con firma falsa se rechaza', x.status === 401);
    await new Promise((ok) => setTimeout(ok, 500));
    ok('Firma rechazada: deja un diagnóstico en el registro sin revelar la clave', /firma no válida/.test(salida) && /"largoSinEspacios":22/.test(salida) && !salida.includes(SECRETO), salida.split('\n').filter((l) => /firma no válida/.test(l)).pop());
    const ts = String(Date.now());
    x = await fetch(LOCAL + '/api/mp/webhook?data.id=' + pre2.id + '&type=subscription_preapproval', { method: 'POST', headers: { 'x-signature': firma(pre2.id, 'r2', ts), 'x-request-id': 'r2' }, body: '{}' });
    x = await api('GET', '/api/estado', null, tApi);
    ok('Webhook con firma válida activa la suscripción (aunque la clave se haya pegado con espacios)', x.s === 200 && x.j.suscripcion === 'authorized' && x.j.motivo === 'suscripcion' && x.j.plan === 'mensual' && x.j.proximo_cobro > Date.now(), JSON.stringify(x.j).slice(0, 160));
    ok('Al autorizarse, la prueba queda usada: acceso hasta el primer cobro y no se ofrece otra', x.j.acceso === true && x.j.prueba_disponible === false && Math.round((x.j.prueba_mp_hasta - Date.now()) / 86400000) === 7, JSON.stringify(x.j).slice(0, 200));
    // La prueba gratis es una por cuenta de Mercado Pago: otra cuenta de Mi Rutina con el mismo correo de pago no la repite
    x = await api('POST', '/api/registro', { correo: 'otra.cuenta@correo.cl', clave: 'ClaveSegura2026', acepta: true });
    const tOtra = x.j.token, subsAntes = mp.subs.size;
    x = await api('POST', '/api/suscribir', { plan: 'mensual', correo: 'API@correo.cl', esperaPrueba: true }, tOtra);
    ok('Otra cuenta de Mi Rutina con la misma cuenta de Mercado Pago: avisa antes y no crea nada', x.s === 409 && x.j.sinPrueba === true && /ya usó la prueba gratis/.test(x.j.error) && mp.subs.size === subsAntes, JSON.stringify(x.j));
    x = await api('POST', '/api/suscribir', { plan: 'mensual', correo: 'api@correo.cl', esperaPrueba: false }, tOtra);
    let ultima = [...mp.subs.values()].pop();
    ok('Si acepta, se suscribe sin prueba y el primer cobro es hoy', x.s === 200 && x.j.prueba === false && !ultima.auto_recurring.free_trial && Math.abs(Date.parse(ultima.auto_recurring.start_date) - Date.now()) < 180000, JSON.stringify(ultima.auto_recurring));
    x = await api('POST', '/api/suscribir', { plan: 'mensual', correo: 'carla@correo.cl', esperaPrueba: true }, tOtra);
    ultima = [...mp.subs.values()].pop();
    ok('Otro correo de Mercado Pago sí tiene su prueba', x.s === 200 && x.j.prueba === true && ultima.payer_email === 'carla@correo.cl' && ultima.auto_recurring.free_trial);
    ok('Solo se guarda la huella del correo de pago, nunca el correo', await d1Sql("SELECT * FROM pruebas_mp").then((t) => /[0-9a-f]{64}/.test(t) && !/correo\.cl/.test(t)));
    x = await api('POST', '/api/registro', { correo: '+56912345678', clave: 'ClaveSegura2026', acepta: true });
    const tCel = x.j.token;
    x = await api('POST', '/api/suscribir', { plan: 'mensual' }, tCel);
    ok('Una cuenta con celular debe escribir el correo de Mercado Pago', x.s === 400 && x.j.campo === 'correo');
    // Cambio de mensual (autorizado) a anual: la mensual sigue hasta que la anual se autoriza; entonces se cancela
    x = await api('POST', '/api/suscribir', { plan: 'anual' }, tApi);
    const preB = [...mp.subs.values()].find((s) => s.payer_email === 'api@correo.cl' && s.status === 'pending' && s.auto_recurring.frequency === 12);
    ok('Cambiar a anual crea el pago anual y deja la mensual activa mientras tanto', x.s === 200 && preB && pre2.status === 'authorized' && (await api('GET', '/api/estado', null, tApi)).j.plan === 'mensual');
    preB.status = 'authorized'; preB.next_payment_date = new Date(Date.now() + 7 * 86400000).toISOString();
    const ts2 = String(Date.now());
    await fetch(LOCAL + '/api/mp/webhook?data.id=' + preB.id + '&type=subscription_preapproval', { method: 'POST', headers: { 'x-signature': firma(preB.id, 'r3', ts2), 'x-request-id': 'r3' }, body: '{}' });
    x = await api('GET', '/api/estado', null, tApi);
    ok('Al autorizarse el anual, se cancela la mensual: nunca se cobran las dos', x.j.plan === 'anual' && x.j.suscripcion === 'authorized' && pre2.status === 'cancelled', JSON.stringify(x.j).slice(0, 160));
    // Claude en la web: solo Plus, con límite de 3 por día
    x = await api('GET', '/api/ia', null, tApi);
    ok('Claude web: informa el uso y el límite (3 al día, 30 al mes)', x.s === 200 && x.j.activa && x.j.acceso && x.j.quedan === 3 && x.j.limite_dia === 3 && x.j.limite_mes === 30, JSON.stringify(x.j));
    x = await api('POST', '/api/ia', { tipo: 'historiales', datos: 'PERFIL: peso 80 kg\nPRESS BANCA 3x8 40 kg' }, tApi);
    const c1 = mp.claude[mp.claude.length - 1];
    ok('Claude web: responde con el texto de Claude y descuenta una consulta', x.s === 200 && /Sube 2,5 kg/.test(x.j.texto) && x.j.quedan === 2, JSON.stringify(x.j).slice(0, 160));
    ok('Claude web: usa Haiku sin razonamiento, la clave secreta y las instrucciones del informe', c1 && c1.model === 'claude-haiku-5-5' && c1.thinking && c1.thinking.type === 'disabled' && c1.max_tokens === 4096 && c1.clave === 'sk-ant-prueba' && c1.version === '2023-06-01' && /historiales de entrenamiento/.test(c1.system) && /No inventes/.test(c1.system) && /^HISTORIAL DE SESIONES/.test(c1.messages[0].content));
    x = await api('POST', '/api/ia', { tipo: 'rutinas', datos: 'FALLAR' }, tApi);
    ok('Claude web: si Claude falla, avisa (424, no un 502 que Cloudflare tape) y no gasta la consulta', x.s === 424 && /ocupado/.test(x.j.error) && (await api('GET', '/api/ia', null, tApi)).j.quedan === 2, JSON.stringify(x.j));
    x = await api('POST', '/api/ia', { tipo: 'inventado', datos: 'x' }, tApi);
    ok('Claude web: rechaza tipos de informe desconocidos', x.s === 400);
    x = await api('POST', '/api/ia', { tipo: 'rutinas', datos: 'x'.repeat(130000) }, tApi);
    ok('Claude web: rechaza datos demasiado grandes', x.s === 413);
    await api('POST', '/api/ia', { tipo: 'rutinas', datos: 'a' }, tApi); await api('POST', '/api/ia', { tipo: 'rutinas', datos: 'b' }, tApi);
    const antesLim = mp.claude.length;
    x = await api('POST', '/api/ia', { tipo: 'rutinas', datos: 'c' }, tApi);
    ok('Claude web: la cuarta consulta del día se rechaza sin llamar a Claude', x.s === 429 && /3 consultas a Claude por día/.test(x.j.error) && mp.claude.length === antesLim, JSON.stringify(x.j));
    x = await api('POST', '/api/ia', { tipo: 'rutinas', datos: 'x' }, 'y'.repeat(43));
    ok('Claude web: sin sesión no responde', x.s === 401);
    x = await api('POST', '/api/cancelar', null, tApi);
    ok('Cancelar avisa a Mercado Pago y mantiene el acceso del período pagado', x.s === 200 && preB.status === 'cancelled' && x.j.suscripcion === 'cancelled' && x.j.acceso === true);
    x = await api('POST', '/api/borrar', { clave: 'Mala123456' }, tApi);
    ok('Borrar la cuenta pide la contraseña correcta', x.s === 401);
    x = await api('POST', '/api/borrar', { clave: 'ClaveSegura2026' }, tApi);
    const x2 = await api('GET', '/api/estado', null, tApi);
    ok('Borrar elimina la cuenta y su sesión', x.s === 200 && x2.s === 401);
    x = await api('POST', '/api/registro', { correo: 'api@correo.cl', clave: 'ClaveSegura2026', acepta: true });
    const xPrueba = await api('POST', '/api/suscribir', { plan: 'mensual', esperaPrueba: true }, x.j.token);
    ok('Borrar la cuenta y crearla de nuevo no da otra prueba (la huella se conserva)', x.s === 201 && x.j.acceso === false && xPrueba.s === 409 && xPrueba.j.sinPrueba === true, JSON.stringify(xPrueba.j));
    const sinPlus = await api('POST', '/api/ia', { tipo: 'rutinas', datos: 'x' }, x.j.token);
    ok('Claude web: sin Plus no se puede consultar', sinPlus.s === 402 && /Plus/.test(sinPlus.j.error));
    let bloqueado = false;
    for (let i = 0; i < 10; i++) { const y = await api('POST', '/api/entrar', { correo: 'fuerza@correo.cl', clave: 'Intento' + i + 'xxxx' }); if (y.s === 429) { bloqueado = true; break; } }
    ok('Frena los intentos repetidos de contraseña', bloqueado);

    // --- La app en el navegador (dominio de prueba: el cobro aplica)
    b = await chromium.launch();
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }), p = await ctx.newPage();
    const errores = []; p.on('pageerror', (e) => errores.push(e.message));
    await p.goto(ORIGEN + '/'); await p.waitForSelector('#vista > *');
    await p.fill('#acceso', 'atleta@correo.cl'); await p.click('#formAcceso button[type=submit]');
    await p.fill('#clave', 'Pesas2026Fuerte'); await p.fill('#clave2', 'Pesas2026Fuerte');
    for (const c of ['#cEdad', '#cTerminos', '#cSalud']) await p.check(c);
    await p.click('#formCrear button[type=submit]');
    await p.waitForSelector('#codigoMostrado', { timeout: 8000 }).catch(async () => { throw new Error('No se creó la cuenta: ' + (await p.evaluate(() => [...document.querySelectorAll('.error')].map((x) => x.textContent).join(' ') + ' / ' + location.href + ' / ' + window.isSecureContext)) + ' / ' + errores.join(' | ')); });
    await p.click('[data-action=codigo-listo]'); await p.locator('.aviso-sesion #mSi').click({ timeout: 4000 }).catch(() => {});
    await p.locator('[data-tour=saltar]').click({ timeout: 4000 }).catch(() => {});
    // Al crear el perfil, la cuenta de Mi Rutina se crea sola en la nube; la prueba de Plus se inicia en Mercado Pago.
    await p.waitForFunction(() => estado && estado.plus && estado.plus.token && Nube.vinculado(), null, { timeout: 20000 });
    await p.evaluate(() => { location.hash = 'perfil'; render(); });
    await p.waitForSelector('#tarjetaPlus');
    ok('Al crear la cuenta no hay prueba automática: Perfil ofrece probar gratis', await p.evaluate(() => !Plus.activo() && estado.plus.pruebaDisponible
      && /Prueba Mi Rutina Plus 7 días gratis/i.test(document.querySelector('#tarjetaPlus').innerText) && /registra tu tarjeta/.test(document.querySelector('#tarjetaPlus').innerText)));
    ok('La tarjeta ofrece los dos planes', await p.locator('[data-action=plus-suscribir][data-plan=anual]').count() === 1 && /\$17\.990/.test(await p.textContent('#tarjetaPlus')));
    await p.screenshot({ path: FOTOS + '/plus-2-prueba.png' });
    // Con una cuenta de Mercado Pago que ya usó la prueba: avisa antes de crear nada
    await p.click('[data-action=plus-suscribir][data-plan=mensual]');
    ok('La ventana explica la prueba con tarjeta y pide el correo de Mercado Pago', /7 días gratis/.test(await p.textContent('#capaModal')) && /registra tu tarjeta/.test(await p.textContent('#capaModal'))
      && await p.inputValue('#mCorreoPago') === 'atleta@correo.cl');
    await p.fill('#mCorreoPago', 'api@correo.cl'); await p.click('#mSi');
    await p.waitForFunction(() => /ya usó la prueba gratis/.test(document.querySelector('#mErrPago').textContent), null, { timeout: 10000 });
    ok('Si esa cuenta de Mercado Pago ya usó la prueba, avisa y deja seguir sin prueba', await p.evaluate(() => /Continuar sin prueba gratis/.test(document.querySelector('#mSi').textContent) && /primer cobro se hace hoy/.test(document.querySelector('#plusPrueba').textContent)));
    await p.screenshot({ path: FOTOS + '/plus-2b-prueba-usada.png' });
    await p.click('#mNo');
    // Suscribirse con la prueba: ventana → Mercado Pago (simulado) → pagar → volver
    await p.click('[data-action=plus-suscribir][data-plan=mensual]');
    await Promise.all([p.waitForURL(/\/pagar\?id=/), p.click('#mSi')]);
    ok('Lleva a Mercado Pago con el monto, el correo y la prueba de 7 días', /1990 CLP · atleta@correo\.cl · prueba 7 days/.test(await p.textContent('#monto')));
    await Promise.all([p.waitForURL(/127\.0\.0\.2.*#perfil/), p.click('#pagar')]);
    await p.waitForFunction(() => estado && estado.plus && estado.plus.suscripcion === 'authorized', null, { timeout: 15000 });
    ok('Al volver, la app muestra la prueba en curso y la fecha del primer cobro', await p.evaluate(() => !location.search && Plus.activo()
      && /Prueba gratis del plan mensual/i.test(document.querySelector('#tarjetaPlus').innerText) && /primer cobro de \$1\.990/.test(document.querySelector('#tarjetaPlus').innerText)));
    await p.screenshot({ path: FOTOS + '/plus-3-activa.png' });
    await p.evaluate(() => { location.hash = 'mejoras'; render(); });
    await p.waitForSelector('#formInforme');
    // Claude en la web (con la prueba de Plus)
    await p.evaluate(() => { estado.rutinas.push({ nombre: 'PECHO', objetivo: 'FUERZA', ejercicios: [{ grupo: 'PECHO', nombre: 'PRESS BANCA', series: 3, objetivo: '8' }] }); ui.tipoInforme = 'rutinas'; guardar(); render(); });
    await p.waitForFunction(() => /Claude \(Haiku\)/.test(document.querySelector('#formInforme').innerText), null, { timeout: 10000 });
    ok('Mejoras en la web ofrece Claude (Haiku) y explica qué datos viajan', /nunca tu nombre, correo ni celular/.test(await p.textContent('#formInforme')));
    await p.click('#formInforme button[type=submit]');
    await p.waitForFunction(() => estado.reco && /RECOMENDACIÓN DE CLAUDE/.test(estado.reco), null, { timeout: 20000 });
    ok('El informe de la web incluye la respuesta de Claude y el análisis de Mi Coach', await p.evaluate(() => /Sube 2,5 kg/.test(estado.reco) && /INFORME DE MEJORAS/.test(estado.reco)));
    await p.waitForFunction(() => /Consultas a Claude: 1 de 3 hoy/.test(document.querySelector('#formInforme').innerText), null, { timeout: 10000 }).catch(() => {});
    ok('Mejoras muestra cuántas consultas a Claude quedan', /Consultas a Claude: 1 de 3 hoy · 1 de 30 este mes/.test(await p.textContent('#formInforme')));
    await p.screenshot({ path: FOTOS + '/plus-0-claude-web.png' });
    await p.evaluate(() => { estado.agente = true; estado.reco = 'X\n\nY'; guardar(); location.hash = 'entrenar'; render(); });
    await p.click('#formInicioSesion button[type=submit]'); await p.waitForSelector('#formEjercicio');
    ok('Con la prueba, Mi Coach aconseja al entrenar', await p.evaluate(() => !!document.querySelector('.consejo')));
    // Sin acceso (prueba terminada): Mejoras invita a suscribirse y Mi Coach no aconseja
    await p.evaluate(() => { window.__plus = estado.plus; estado.plus = { ...estado.plus, acceso: false, hasta: 0, pruebaHasta: Date.now() - 1000, motivo: 'sin', revisado: Date.now() }; location.hash = 'mejoras'; render(); });
    await p.waitForSelector('#tarjetaPlus');
    ok('Sin Plus, Mejoras muestra la invitación (no el informe)', await p.evaluate(() => !document.querySelector('#formInforme') && /Mi Rutina Plus/i.test(document.querySelector('#tarjetaPlus').innerText)));
    ok('La invitación dice el precio', /\$1\.990 al mes/.test(await p.textContent('#tarjetaPlus')));
    ok('La invitación lista lo que incluye Plus y el plan anual', /Mejoras con Claude/.test(await p.textContent('#tarjetaPlus')) && /Gráficos de progreso/.test(await p.textContent('#tarjetaPlus')) && /\$17\.990 al año/.test(await p.textContent('#tarjetaPlus')));
    await p.evaluate((h) => { estado.historial = h; location.hash = 'historial'; render(); }, [{ id: 'h1', fecha: '2026-12-01', archivo: 'entrenamiento_2026-12-01.txt', registros: [{ rutina: 'PECHO', ej: { grupo: 'PECHO', nombre: 'PRESS BANCA', series: 1, objetivo: '8' }, series: 1, reps: '8', pesos: '40' }] }]);
    ok('Sin Plus, los récords se ven gratis y los gráficos invitan a Plus', await p.evaluate(() => !!document.querySelector('#records .record-fila') && !!document.querySelector('#graficos.plus-teaser') && !document.querySelector('#graficos svg.grafico')), await p.evaluate(() => [location.hash, !!document.querySelector('#records'), document.querySelector('#graficos') && document.querySelector('#graficos').className, Plus.activo()].join()));
    await p.click('[data-action=exportar-excel]');
    ok('Sin Plus, exportar lleva a conocer Plus (no descarga)', await p.evaluate(() => location.hash === '#perfil' && /Exportar a Excel es parte de Mi Rutina Plus/.test(document.body.innerText)));
    await p.evaluate(() => { estado.historial = []; location.hash = 'mejoras'; render(); });
    await p.screenshot({ path: FOTOS + '/plus-1-invitacion.png' });
    await p.evaluate(() => { location.hash = 'entrenar'; render(); });
    ok('Sin Plus, Mi Coach no da consejos al entrenar aunque estuviera activado', await p.evaluate(() => !document.querySelector('.consejo') && !!document.querySelector('#formEjercicio')));
    await p.evaluate(() => { estado.plus = window.__plus; guardar(); });
    ok('El token de la cuenta no queda en los respaldos', await p.evaluate(async () => !(await Respaldo.crear('Pesas2026Fuerte', estado)).includes(estado.plus.token)));
    await p.evaluate(() => { location.hash = 'perfil'; render(); });
    ok('Perfil muestra la cuenta en la nube conectada', /Tus datos están en tu cuenta/.test(await p.textContent('#tarjetaNube')));
    ok('Con el plan mensual, ofrece cambiar al anual', await p.locator('[data-action=plus-suscribir][data-cambio="1"]').count() === 1);
    // Cancelar
    await p.click('[data-action=plus-cancelar]'); await p.click('#mSi');
    await p.waitForFunction(() => estado.plus.suscripcion === 'cancelled');
    ok('Cancelar desde la app: sin más cobros y sigue con acceso', await p.evaluate(() => Plus.activo() && /Cancelaste/i.test(document.querySelector('#tarjetaPlus').innerText)));
    // Sesión vencida en el servidor → la app se vuelve a conectar sola con la credencial del perfil
    await p.evaluate(() => { estado.plus.token = 'x'.repeat(43); estado.plus.revisado = 0; guardar(); });
    await p.evaluate(() => Plus.revisar(true));
    await p.waitForFunction(() => estado.plus && estado.plus.token && estado.plus.token !== 'x'.repeat(43), null, { timeout: 15000 });
    ok('Si la sesión deja de valer, la cuenta se vuelve a conectar sola', await p.evaluate(() => Plus.activo() && Nube.vinculado()));
    ok('En celular la tarjeta Plus no desborda', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    ok('Sin errores de JavaScript', !errores.length, errores.join(' | '));
    await ctx.close();
    // Mientras Mercado Pago no esté configurado (interruptor apagado), en el sitio real todo sigue libre
    const c3 = await b.newContext(); await c3.route('**/api/config', (rt) => rt.fulfill({ status: 200, contentType: 'application/json', body: '{"plus":false}' }));
    const p3 = await c3.newPage(); await p3.goto(ORIGEN + '/'); await p3.waitForSelector('#vista > *');
    await p3.evaluate(() => Plus.aplica()); await p3.waitForFunction(() => localStorage.getItem('mirutina-plus-activo') === '0');
    ok('Con el interruptor apagado, Mi Coach y Mejoras siguen libres', await p3.evaluate(() => Plus.aplica() === false && Plus.activo() === true));
    await c3.close();
    // En localhost (pruebas y escritorio) todo queda libre
    const p2 = await (await b.newContext()).newPage();
    await p2.goto(LOCAL + '/'); await p2.waitForSelector('#vista > *');
    ok('En este computador (localhost) Mi Coach y Mejoras no se bloquean', await p2.evaluate(() => Plus.aplica() === false && Plus.activo() === true));
  } catch (e) {
    ok('Prueba de Plus sin errores inesperados', false, e.message + ' | ' + salida.slice(-600));
  } finally {
    if (b) await b.close();
    try { process.kill(-wr.pid, 'SIGTERM'); } catch (e) { wr.kill('SIGTERM'); } mp.srv.close();
    try { fs.rmSync(datos, { recursive: true, force: true }); } catch (e) { /* nada */ }
  }
  console.log(r.join('\n'));
  return r.filter((x) => x.startsWith('FALLA')).length;
};
module.exports.simuladorMP = simuladorMP;
