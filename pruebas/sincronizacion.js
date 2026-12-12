// Sincronización entre dispositivos (Mi Rutina Plus) de punta a punta: servidor real (Pages Functions con
// Wrangler y base D1 local) y dos «dispositivos» (contextos de navegador con almacenamiento separado).
// Requiere internet la primera vez para que npx descargue Wrangler.
const { chromium } = require('playwright');
const http = require('http'), path = require('path'), fs = require('fs'), os = require('os');
const { spawn } = require('child_process');

const RAIZ = path.join(__dirname, '..');
const libre = () => new Promise((ok) => { const s = http.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** Crea un perfil local de Mi Rutina en la página (correo y contraseña de este dispositivo). */
async function crearPerfil(p, correo, clave) {
  await p.fill('#acceso', correo); await p.click('#formAcceso button[type=submit]');
  await p.fill('#clave', clave); await p.fill('#clave2', clave);
  for (const c of ['#cEdad', '#cTerminos', '#cSalud']) await p.check(c);
  await p.click('#formCrear button[type=submit]');
  await p.waitForSelector('#codigoMostrado', { timeout: 8000 });
  await p.click('[data-action=codigo-listo]'); await p.locator('.aviso-sesion #mSi').click({ timeout: 4000 }).catch(() => {});
  await p.locator('[data-tour=saltar]').click({ timeout: 4000 }).catch(() => {});
}
const sesion = (id, fecha, nombre) => ({ id, fecha, archivo: 'entrenamiento_' + fecha + '.txt',
  registros: [{ rutina: 'PECHO SECRETO', ej: { grupo: 'PECHO', nombre, series: 1, objetivo: '10' }, series: 1, reps: '10', pesos: '40' }] });

module.exports = async (_BASE, FOTOS) => {
  const r = [];
  const ok = (n, c, d) => r.push((c ? 'OK    ' : 'FALLA ') + n + (d !== undefined ? '  [' + d + ']' : ''));
  const pApp = await libre(), datos = fs.mkdtempSync(path.join(os.tmpdir(), 'mirutina-d1-'));
  const wr = spawn('npx', ['-y', 'wrangler@4.173.1', 'pages', 'dev', '.', '--port', String(pApp), '--ip', '0.0.0.0', '--d1', 'DB', '--persist-to', datos,
    '--binding', 'MP_ACCESS_TOKEN=APP_USR-prueba', 'MP_API=http://127.0.0.1:9', '--show-interactive-dev-session=false'],
  { cwd: RAIZ, env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' } });
  let salida = ''; wr.stdout.on('data', (x) => { salida += x; }); wr.stderr.on('data', (x) => { salida += x; });
  const ORIGEN = 'http://127.0.0.2:' + pApp, LOCAL = 'http://127.0.0.1:' + pApp;
  const api = (metodo, ruta, d, token, extra = {}) => fetch(LOCAL + ruta, { method: metodo,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...extra }, body: d ? JSON.stringify(d) : undefined })
    .then(async (x) => ({ s: x.status, j: await x.json().catch(() => ({})) }));
  const sobre = JSON.stringify({ v: 1, z: 0, iv: 'AAAAAAAAAAAAAAAA', d: 'QUJDRA==' });
  let b;
  try {
    for (let i = 0; i < 120; i++) { try { const x = await fetch(LOCAL + '/api/estado'); if (x.status === 401) break; } catch (e) { /* aún no */ } await esperar(1000); }

    // --- Servidor directo
    let x = await api('POST', '/api/registro', { correo: 'api@correo.cl', clave: 'ClaveSegura2026', acepta: true });
    const t = x.j.token;
    x = await api('GET', '/api/sync', null, t);
    ok('Cuenta nueva: la nube está vacía (versión 0)', x.s === 200 && x.j.version === 0, JSON.stringify(x.j));
    x = await api('GET', '/api/sync', null, 'x'.repeat(43));
    ok('Sin sesión no se puede leer la nube', x.s === 401);
    x = await api('POST', '/api/sync', { base: 0, datos: JSON.stringify({ rutinas: ['PECHO'] }) }, t);
    ok('El servidor rechaza datos sin cifrar', x.s === 400, x.s);
    x = await api('POST', '/api/sync', { base: 0, datos: sobre }, t, { Origin: 'https://sitio-malicioso.com' });
    ok('Rechaza subir desde otro sitio', x.s === 403);
    x = await api('POST', '/api/sync', { base: 0, datos: sobre }, t);
    ok('Guarda la primera copia cifrada (versión 1)', x.s === 200 && x.j.version === 1, JSON.stringify(x.j));
    x = await api('POST', '/api/sync', { base: 0, datos: sobre }, t);
    ok('Si otro dispositivo subió antes, responde conflicto con la versión actual', x.s === 409 && x.j.version === 1);
    x = await api('POST', '/api/sync', { base: 1, datos: sobre }, t);
    ok('Con la versión correcta, actualiza (versión 2)', x.s === 200 && x.j.version === 2);
    x = await api('POST', '/api/sync', { base: 2, datos: JSON.stringify({ v: 1, iv: 'AAAAAAAAAAAAAAAA', d: 'A'.repeat(1950000) }) }, t);
    ok('Rechaza copias demasiado grandes', x.s === 413 || x.s === 400, x.s);
    x = await api('POST', '/api/sync/borrar', null, t); const x2 = await api('GET', '/api/sync', null, t);
    ok('Borrar la copia de la nube la elimina', x.s === 200 && x2.j.version === 0);
    await api('POST', '/api/sync', { base: 0, datos: sobre }, t);
    await api('POST', '/api/borrar', { clave: 'ClaveSegura2026' }, t);
    x = await api('POST', '/api/registro', { correo: 'api@correo.cl', clave: 'ClaveSegura2026', acepta: true });
    const t2 = x.j.token; const x3 = await api('GET', '/api/sync', null, t2);
    ok('Eliminar la cuenta Plus borra también su copia de la nube', x3.s === 200 && x3.j.version === 0);
    x = await api('POST', '/api/sync', { base: 0, datos: sobre }, t2);
    ok('Sin Plus activo no se puede sincronizar (402)', x.s === 402 && /Mi Rutina Plus/.test(x.j.error), x.s);

    // --- Dos dispositivos: «celular» y «web» (almacenamiento separado, misma cuenta Plus)
    b = await chromium.launch();
    const errores = [];
    const abrir = async (movil) => {
      const ctx = await b.newContext(movil ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 860 } });
      const p = await ctx.newPage(); p.on('pageerror', (e) => errores.push(e.message));
      await p.goto(ORIGEN + '/'); await p.waitForSelector('#vista > *'); return p;
    };
    const cel = await abrir(true), web = await abrir(false);
    await crearPerfil(cel, 'atleta@correo.cl', 'Pesas2026Fuerte');
    await crearPerfil(web, 'otro@correo.cl', 'Distinta2026Web');
    await cel.evaluate(async (s) => {
      estado.rutinas.push({ nombre: 'PECHO SECRETO', objetivo: 'HIPERTROFIA', ejercicios: [{ grupo: 'PECHO', nombre: 'PRESS BANCA', series: 3, objetivo: '10' }] });
      estado.historial.push(s); estado.usuario.peso = 80; await guardar();
      await Plus.registrar('sync@correo.cl', 'PlusSync2026x', true);
      location.hash = 'perfil'; render();
    }, sesion('cel-1', '2026-12-01', 'PRESS BANCA'));
    await cel.waitForSelector('#bloqueSync [data-action=sync-activar]');
    ok('Perfil muestra la sincronización dentro de Plus', /Sincronización entre dispositivos/i.test(await cel.textContent('#bloqueSync')));
    await cel.screenshot({ path: FOTOS + '/sync-1-activar.png' });
    // Contraseña equivocada: no se activa
    await cel.click('[data-action=sync-activar]');
    ok('Antes de activar advierte que sin la contraseña de Plus la copia no se recupera', /no se puede recuperar/.test(await cel.textContent('#capaModal')));
    await cel.fill('#mClave', 'Equivocada2026'); await cel.click('#mSi');
    await cel.waitForTimeout(3000);
    ok('Con una contraseña de Plus equivocada no se activa', await cel.evaluate(() => !estado.sync));
    await cel.click('[data-action=sync-activar]'); await cel.fill('#mClave', 'PlusSync2026x'); await cel.click('#mSi');
    await cel.waitForFunction(() => estado.sync && estado.sync.version === 1 && estado.sync.ultima, null, { timeout: 20000 });
    ok('Celular: activa y sube su primera copia', await cel.evaluate(() => /Activada/.test(document.querySelector('#bloqueSync').innerText)));
    await cel.screenshot({ path: FOTOS + '/sync-2-activa.png' });
    const tokenCel = await cel.evaluate(() => estado.plus.token);
    x = await api('GET', '/api/sync', null, tokenCel);
    ok('En el servidor la copia está cifrada (no se lee el nombre de la rutina ni el peso)', x.j.version === 1 && !/PECHO|SECRETO|PRESS|atleta/.test(x.j.datos) && JSON.parse(x.j.datos).z === 1, x.j.datos && x.j.datos.slice(0, 60));
    ok('La llave de sincronización no va en el respaldo', await cel.evaluate(async () => !(await Respaldo.crear('Pesas2026Fuerte', estado)).includes(estado.sync.clave)));

    // Web: tiene sus propios datos; al activar, se juntan con los del celular
    await web.evaluate(async (s) => { estado.historial.push(s); await guardar(); await Plus.entrar('sync@correo.cl', 'PlusSync2026x'); }, sesion('web-1', '2026-12-05', 'SENTADILLA'));
    const rWeb = await web.evaluate(() => Sync.activar('PlusSync2026x'));
    ok('Web: al activar, junta lo de la nube con lo suyo', rWeb === 'mezclado' && await web.evaluate(() => estado.historial.map((s) => s.id).sort().join() === 'cel-1,web-1'
      && estado.rutinas.some((r) => r.nombre === 'PECHO SECRETO') && estado.usuario.peso === 80), rWeb);
    ok('Web: no cambia su contacto local por el del celular', await web.evaluate(() => estado.usuario.correo === 'otro@correo.cl'));
    await cel.evaluate(() => Sync.sincronizar());
    ok('Celular recibe el entrenamiento hecho en la web', await cel.evaluate(() => estado.historial.map((s) => s.id).sort().join() === 'cel-1,web-1'));

    // Cambios automáticos: guardar en un dispositivo sube solo (en unos segundos)
    await esperar(4500);
    const vAntes = await Promise.all([cel, web].map((p) => p.evaluate(() => estado.sync.version)));
    await esperar(4500);
    const vDespues = await Promise.all([cel, web].map((p) => p.evaluate(() => estado.sync.version)));
    ok('Sin cambios, los dispositivos no suben copias de más', vAntes.join() === vDespues.join(), vAntes.join() + ' → ' + vDespues.join());
    await web.evaluate(async () => { estado.historial = estado.historial.filter((s) => s.id !== 'cel-1'); estado.usuario.altura = 181; await guardar(); });
    await web.waitForFunction((v) => estado.sync.version > v && !estado.sync.base.includes('cel-1'), vDespues[1], { timeout: 15000 });
    ok('Al guardar, la web sube el cambio sola', true);
    await cel.evaluate(() => Sync.sincronizar());
    ok('Un borrado en la web se refleja en el celular', await cel.evaluate(() => estado.historial.map((s) => s.id).join() === 'web-1' && estado.usuario.altura === 181));
    // Cambios en los dos a la vez (sin conexión entre ellos): se juntan
    await cel.evaluate(async (s) => { estado.historial.push(s); }, sesion('cel-2', '2026-12-10', 'REMO'));
    await web.evaluate(async (s) => { estado.historial.push(s); }, sesion('web-2', '2026-12-11', 'JALÓN'));
    await web.evaluate(() => Sync.sincronizar()); await cel.evaluate(() => Sync.sincronizar()); await web.evaluate(() => Sync.sincronizar());
    const ids = await Promise.all([cel, web].map((p) => p.evaluate(() => estado.historial.map((s) => s.id).sort().join())));
    ok('Entrenamientos nuevos en los dos dispositivos a la vez: quedan todos en ambos', ids[0] === 'cel-2,web-1,web-2' && ids[1] === ids[0], ids.join(' | '));
    // Mezcla de tres vías (casos borde)
    const m = await cel.evaluate(() => {
      const D = (h, peso) => ({ usuario: { nombre: null, apellido: null, peso, altura: null }, rutinas: [], historial: h, resumenes: [], coach: { reco: null, recoFecha: null, agente: false } });
      const a = { id: 'a', fecha: '2026-01-01', v: 1 }, a2 = { ...a, v: 2 }, b2 = { id: 'b', fecha: '2026-01-02' };
      const r1 = Sync._mezclar(D([a, b2], 70), D([a2, b2], 70), D([b2], 72)); // borrado en la nube, editado aquí → se conserva; peso cambiado en la nube
      const r2 = Sync._mezclar(D([a, b2], 70), D([a], 75), D([a, b2], 72)); // borrado aquí, sin cambios allá → se borra; peso cambiado en ambos → gana este
      return [r1.historial.map((x) => x.id + (x.v || '')).join(), r1.usuario.peso, r2.historial.map((x) => x.id).join(), r2.usuario.peso].join(' ');
    });
    ok('Mezcla: respeta borrados y ediciones de cada lado', m === 'a2,b 72 a 75', m);
    // Desactivar y borrar la copia
    await cel.evaluate(() => { location.hash = 'perfil'; render(); });
    ok('En celular la tarjeta con sincronización no desborda', await cel.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await web.evaluate(() => { location.hash = 'perfil'; render(); });
    await web.click('[data-action=sync-borrar]'); await web.click('#mSi');
    await web.waitForFunction(() => !estado.sync);
    x = await api('GET', '/api/sync', null, tokenCel);
    ok('Borrar la copia de la nube: el servidor queda vacío y los datos locales se mantienen', x.j.version === 0 && await web.evaluate(() => estado.historial.length === 3));
    ok('Sin errores de JavaScript', !errores.length, errores.join(' | '));
  } catch (e) {
    ok('Prueba de sincronización sin errores inesperados', false, e.message + ' | ' + salida.slice(-600));
  } finally {
    if (b) await b.close();
    wr.kill('SIGTERM');
    try { fs.rmSync(datos, { recursive: true, force: true }); } catch (e) { /* nada */ }
  }
  console.log(r.join('\n'));
  return r.filter((x) => x.startsWith('FALLA')).length;
};
