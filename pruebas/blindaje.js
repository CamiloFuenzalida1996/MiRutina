// El servidor bajo presión: pedidos simultáneos, datos con formas raras, Mercado Pago caído a medio camino y dos cuentas
// que quieren usar la misma prueba gratis. Servidor real (Pages Functions con Wrangler y base D1 local) y Mercado Pago simulado.
const http = require('http'), crypto = require('crypto'), path = require('path'), fs = require('fs'), os = require('os');
const { spawn } = require('child_process');
const { simuladorMP } = require('./plus.js');

const RAIZ = path.join(__dirname, '..');
const libre = () => new Promise((ok) => { const s = http.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });

module.exports = async () => {
  const r = [];
  const ok = (n, c, d) => r.push((c ? 'OK    ' : 'FALLA ') + n + (d !== undefined ? '  [' + d + ']' : ''));
  const pMP = await libre(), pApp = await libre(), SECRETO = '9f'.repeat(32), datos = fs.mkdtempSync(path.join(os.tmpdir(), 'mirutina-d1-'));
  const mp = simuladorMP(pMP); await new Promise((si) => mp.srv.listen(pMP, '127.0.0.1', si));
  const wr = spawn('npx', ['-y', 'wrangler@4.173.1', 'pages', 'dev', '.', '--port', String(pApp), '--ip', '127.0.0.1', '--d1', 'DB', '--persist-to', datos,
    '--binding', 'MP_ACCESS_TOKEN=APP_USR-prueba', 'MP_API=http://127.0.0.1:' + pMP, 'MP_WEBHOOK_SECRET=Clave ' + SECRETO,
    'ANTHROPIC_API_KEY=sk-ant-prueba', 'ANTHROPIC_API=http://127.0.0.1:' + pMP, '--show-interactive-dev-session=false'],
  { cwd: RAIZ, detached: true, env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' } });
  let salida = ''; wr.stdout.on('data', (x) => { salida += x; }); wr.stderr.on('data', (x) => { salida += x; });
  const LOCAL = 'http://127.0.0.1:' + pApp;
  const api = (metodo, ruta, d, token, extra = {}) => fetch(LOCAL + ruta, { method: metodo, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...extra },
    body: d === undefined ? undefined : typeof d === 'string' ? d : JSON.stringify(d) }).then(async (x) => ({ s: x.status, j: await x.json().catch(() => ({})) }));
  const nueva = async (correo) => (await api('POST', '/api/registro', { correo, clave: 'ClaveDePrueba2026', acepta: true })).j.token;
  const aviso = (id, clave = SECRETO) => { const ts = String(Date.now()), req = 'r' + ts; return api('POST', '/api/mp/webhook?data.id=' + id + '&type=subscription_preapproval', '{}', null,
    { 'x-request-id': req, 'x-signature': 'ts=' + ts + ',v1=' + crypto.createHmac('sha256', clave).update('id:' + id + ';request-id:' + req + ';ts:' + ts + ';').digest('hex') }); };
  const ultima = () => [...mp.subs.values()].at(-1);
  const autorizar = (s) => fetch('http://127.0.0.1:' + pMP + '/autorizar?id=' + s.id, { redirect: 'manual' });
  try {
    for (let i = 0; i < 120; i++) { try { if ((await fetch(LOCAL + '/api/estado')).status === 401) break; } catch (e) { /* aún no */ } await new Promise((si) => setTimeout(si, 1000)); }

    const a = await nueva('uno@correo.cl'), b = await nueva('dos@correo.cl'), c = await nueva('tres@correo.cl'); // el registro admite 10 por hora desde una conexión

    // Cuerpos raros
    const raros = []; for (const cuerpo of ['null', '[]', '5', '"x"', '{', '']) for (const ruta of cuerpo === 'null' ? ['/api/entrar', '/api/registro', '/api/cuenta/sal'] : ['/api/entrar', '/api/cuenta/sal']) raros.push((await api('POST', ruta, cuerpo)).s);
    ok('Un cuerpo vacío, «null» o dañado responde un error claro, nunca una falla del servidor', raros.every((s) => s >= 400 && s < 500), [...new Set(raros)].join());
    ok('Tampoco con la sesión abierta', (await Promise.all(['/api/sync', '/api/ia', '/api/cuenta/cred'].map((x) => api('POST', x, 'null', a)))).every((x) => x.s >= 400 && x.s < 500));
    ok('Otro sitio web no puede usar la API, aunque no mande su origen', (await api('POST', '/api/cuenta/sal', { correo: 'uno@correo.cl' }, null, { 'Sec-Fetch-Site': 'cross-site' })).s === 403);

    // Muchos a la vez
    const dobles = await Promise.all(Array.from({ length: 4 }, () => api('POST', '/api/registro', { correo: 'doble@correo.cl', clave: 'ClaveDePrueba2026', acepta: true })));
    ok('Dos registros a la vez con el mismo correo: se crea una sola cuenta', dobles.filter((x) => x.s === 201).length === 1 && dobles.filter((x) => x.s === 409).length === 3, dobles.map((x) => x.s).join());
    const rafaga = await Promise.all(Array.from({ length: 30 }, () => api('POST', '/api/entrar', { correo: 'uno@correo.cl', clave: 'NoEsEsta2026xx' })));
    ok('30 contraseñas a la vez: solo se prueban 8', rafaga.filter((x) => x.s === 401).length === 8 && rafaga.filter((x) => x.s === 429).length === 22, rafaga.map((x) => x.s).sort().join());
    const borrados = []; for (let i = 0; i < 10; i++) borrados.push((await api('POST', '/api/borrar', { clave: 'NoEsEsta' + i }, a)).s);
    ok('Eliminar la cuenta también limita los intentos de contraseña', borrados.filter((x) => x === 401).length === 8 && borrados.filter((x) => x === 429).length === 2, borrados.join());

    // Prueba gratis: una por cuenta de Mercado Pago, aunque se intente con dos cuentas a la vez
    const pago = 'misma@mercado.cl';
    let x = await api('POST', '/api/suscribir', { plan: 'mensual', correo: pago }, a); const s1 = ultima();
    let y = await api('POST', '/api/suscribir', { plan: 'mensual', correo: pago }, b); const s2 = ultima();
    ok('Si otra cuenta pide la misma prueba gratis, la primera (sin pagar) se cancela', x.j.prueba && y.j.prueba && s1.status === 'cancelled' && s2.status === 'pending');
    await autorizar(s2); // ya autorizada, pero el aviso todavía no llega
    y = await api('POST', '/api/suscribir', { plan: 'mensual', correo: pago, esperaPrueba: true }, c);
    ok('Y si ya se autorizó, la tercera se entera de que está usada y no se toca la pagada', y.s === 409 && y.j.sinPrueba && s2.status === 'authorized', y.s);
    y = await api('POST', '/api/suscribir', { plan: 'constructor', correo: 'otra@mercado.cl' }, c);
    ok('Un plan que no existe se toma como el mensual', y.s === 200 && ultima().auto_recurring.transaction_amount === 1990);

    // Webhook: las palabras que acompañan a la clave pegada no sirven para firmar
    ok('Una firma hecha con la palabra «Clave» no pasa; la de la clave real sí', (await aviso(s2.id, 'Clave')).s === 401 && (await aviso(s2.id)).s === 200);

    // Cambio de plan con Mercado Pago caído justo al cancelar el anterior
    await api('POST', '/api/suscribir', { plan: 'anual' , correo: pago }, b); const anual = ultima(); await autorizar(anual);
    mp.fallar = (m, ruta) => m === 'PUT' && ruta.endsWith(s2.id);
    const primero = await aviso(anual.id), aMedias = (await api('GET', '/api/estado', undefined, b)).j; mp.fallar = null;
    const segundo = await aviso(anual.id), fin = (await api('GET', '/api/estado', undefined, b)).j;
    ok('Si no se puede cancelar el plan anterior, se reintenta: nunca quedan dos cobrando', primero.s === 500 && aMedias.acceso && segundo.s === 200 && s2.status === 'cancelled' && fin.plan === 'anual' && fin.suscripcion === 'authorized',
      [primero.s, segundo.s, s2.status, fin.plan].join());

    // Claude: límite diario con pedidos simultáneos
    const antes = mp.claude.length, ia = await Promise.all(Array.from({ length: 9 }, () => api('POST', '/api/ia', { tipo: 'rutinas', datos: 'PRESS BANCA 3x8' }, b)));
    ok('9 informes a la vez: se hacen 3 y el resto avisa el límite', ia.filter((z) => z.s === 200).length === 3 && ia.filter((z) => z.s === 429 && z.j.limite).length === 6 && mp.claude.length - antes === 3, ia.map((z) => z.s).join());
    ok('Un tipo de informe que no existe no gasta consultas', (await api('POST', '/api/ia', { tipo: 'constructor', datos: 'x' }, b)).s === 400);
  } catch (e) {
    ok('Prueba de blindaje sin errores inesperados', false, e.message + ' | ' + salida.slice(-600));
  } finally {
    try { process.kill(-wr.pid, 'SIGTERM'); } catch (e) { wr.kill('SIGTERM'); } mp.srv.close();
    try { fs.rmSync(datos, { recursive: true, force: true }); } catch (e) { /* nada */ }
  }
  console.log(r.join('\n'));
  return r.filter((x) => x.startsWith('FALLA')).length;
};
