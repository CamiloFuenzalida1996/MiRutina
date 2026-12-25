// Cuenta de Mi Rutina en la nube, de punta a punta: servidor real (Pages Functions con Wrangler y base D1 local)
// y varios «dispositivos» (contextos de navegador con almacenamiento separado). Comprueba que con el mismo
// correo y contraseña se entra desde cualquier dispositivo y aparecen los mismos datos, sin respaldos.
// Requiere internet la primera vez para que npx descargue Wrangler.
const { chromium } = require('playwright');
const http = require('http'), path = require('path'), fs = require('fs'), os = require('os'), crypto = require('crypto');
const { spawn } = require('child_process');

const RAIZ = path.join(__dirname, '..');
const libre = () => new Promise((ok) => { const s = http.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));
const CORREO = 'atleta@correo.cl', CLAVE = 'Pesas2026Fuerte', CLAVE2 = 'NuevaClave2026x', CLAVE3 = 'Tercera2026clave';

const sesion = (id, fecha, nombre) => ({ id, fecha, archivo: 'entrenamiento_' + fecha + '.txt',
  registros: [{ rutina: 'PECHO SECRETO', ej: { grupo: 'PECHO', nombre, series: 1, objetivo: '10' }, series: 1, reps: '10', pesos: '40' }] });

module.exports = async (_BASE, FOTOS) => {
  const r = [];
  const ok = (n, c, d) => r.push((c ? 'OK    ' : 'FALLA ') + n + (d !== undefined ? '  [' + d + ']' : ''));
  const pApp = await libre(), datos = fs.mkdtempSync(path.join(os.tmpdir(), 'mirutina-d1-'));
  const wr = spawn('npx', ['-y', 'wrangler@4.173.1', 'pages', 'dev', '.', '--port', String(pApp), '--ip', '0.0.0.0', '--d1', 'DB', '--persist-to', datos,
    '--binding', 'MP_ACCESS_TOKEN=APP_USR-prueba', 'MP_API=http://127.0.0.1:9', '--show-interactive-dev-session=false'],
  { cwd: RAIZ, detached: true, env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' } }); // grupo propio: se cierra entero al final
  let salida = ''; wr.stdout.on('data', (x) => { salida += x; }); wr.stderr.on('data', (x) => { salida += x; });
  const ORIGEN = 'http://127.0.0.2:' + pApp, LOCAL = 'http://127.0.0.1:' + pApp;
  const api = (metodo, ruta, d, token, extra = {}) => fetch(LOCAL + ruta, { method: metodo,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...extra }, body: d ? JSON.stringify(d) : undefined })
    .then(async (x) => ({ s: x.status, j: await x.json().catch(() => ({})) }));
  // Credencial de prueba armada como la app (PBKDF2-SHA256 + HMAC «mirutina-verificar»; llaves envueltas falsas pero con formato válido)
  const b64 = (b) => Buffer.from(b).toString('base64');
  const verif = (texto, sal, it) => b64(crypto.createHmac('sha256', crypto.pbkdf2Sync(texto, Buffer.from(sal, 'base64'), it, 32, 'sha256')).update('mirutina-verificar').digest());
  const credApi = (clave) => { const sal = b64(crypto.randomBytes(16)), salCod = b64(crypto.randomBytes(16)), env = b64(crypto.randomBytes(12)) + ':' + b64(crypto.randomBytes(48));
    return { clave: verif(clave, sal, 100000), hashCod: verif('ABCDEFGHJKLM', salCod, 100000), cred: { sal, it: 100000, llaveClave: env, salCod, itCod: 100000, llaveCodigo: env } }; };
  const mr1 = 'mr1:z:AAAAAAAAAAAAAAAA:QUJDRA==';
  let b;
  try {
    for (let i = 0; i < 120; i++) { try { const x = await fetch(LOCAL + '/api/estado'); if (x.status === 401) break; } catch (e) { /* aún no */ } await esperar(1000); }

    // ------------------------------------------------------------ Servidor
    let x = await api('POST', '/api/cuenta/sal', { correo: 'nadie@correo.cl' });
    ok('Una cuenta que no existe se informa como tal', x.s === 200 && x.j.existe === false);
    const c1 = credApi('Clave2026api');
    x = await api('POST', '/api/registro', { correo: 'api@correo.cl', clave: c1.clave, acepta: true, hashCod: c1.hashCod, cred: { ...c1.cred, llaveClave: 'no es base64' } });
    ok('Rechaza una credencial con formato inválido', x.s === 400, x.s);
    x = await api('POST', '/api/registro', { correo: 'api@correo.cl', clave: c1.clave, acepta: true, hashCod: c1.hashCod, cred: c1.cred });
    const t = x.j.token;
    ok('Crea la cuenta en la nube (la prueba de Plus se ofrece al suscribirse)', x.s === 201 && t && x.j.acceso === false && x.j.prueba_disponible === true, x.s);
    x = await api('POST', '/api/cuenta/sal', { correo: 'api@correo.cl' });
    ok('Entrega las sales (no secretas) para calcular el verificador', x.j.existe && x.j.nube && x.j.sal === c1.cred.sal && x.j.it === 100000 && x.j.salCod === c1.cred.salCod && !('llaveClave' in x.j));
    x = await api('POST', '/api/entrar', { correo: 'api@correo.cl', clave: verif('Clave2026api', c1.cred.sal, 100000) });
    ok('Con el verificador correcto entra y recibe la llave envuelta', x.s === 200 && x.j.token && x.j.cred && x.j.cred.llaveClave === c1.cred.llaveClave && !('hash' in x.j.cred));
    x = await api('POST', '/api/entrar', { correo: 'api@correo.cl', clave: verif('Otra2026api', c1.cred.sal, 100000) });
    ok('Con otra contraseña no entra', x.s === 401);
    x = await api('POST', '/api/entrar', { correo: 'api@correo.cl', codigo: verif('ABCDEFGHJKLM', c1.cred.salCod, 100000) });
    ok('Con el código de recuperación también entra', x.s === 200 && x.j.cred && x.j.cred.llaveCodigo);
    x = await api('POST', '/api/entrar', { correo: 'api@correo.cl', codigo: verif('ZZZZZZZZZZZZ', c1.cred.salCod, 100000) });
    ok('Con un código equivocado no entra', x.s === 401 && /Código/.test(x.j.error));
    x = await api('GET', '/api/sync', null, t);
    ok('Cuenta nueva: la nube está vacía (versión 0)', x.s === 200 && x.j.version === 0);
    x = await api('POST', '/api/sync', { base: 0, datos: JSON.stringify({ rutinas: ['PECHO'] }) }, t);
    ok('El servidor rechaza datos sin cifrar', x.s === 400, x.s);
    x = await api('POST', '/api/sync', { base: 0, datos: mr1 }, t, { Origin: 'https://sitio-malicioso.com' });
    ok('Rechaza subir desde otro sitio', x.s === 403);
    x = await api('POST', '/api/sync', { base: 0, datos: mr1 }, t);
    ok('Guarda la copia cifrada sin exigir Plus (versión 1)', x.s === 200 && x.j.version === 1, x.s);
    x = await api('POST', '/api/sync', { base: 0, datos: mr1 }, t);
    ok('Si otro dispositivo subió antes, responde conflicto con la versión actual', x.s === 409 && x.j.version === 1);
    x = await api('POST', '/api/sync', { base: 1, datos: 'mr1:z:AAAAAAAAAAAAAAAA:' + 'A'.repeat(1950000) }, t);
    ok('Rechaza copias demasiado grandes', x.s === 413 || x.s === 400, x.s);
    // Cambio de contraseña: el código se mantiene y los otros dispositivos deben volver a entrar
    const tOtro = (await api('POST', '/api/entrar', { correo: 'api@correo.cl', clave: c1.clave })).j.token;
    const sal2 = b64(crypto.randomBytes(16));
    const cambio = { clave: verif('Nueva2026api', sal2, 100000), cred: { sal: sal2, it: 100000, llaveClave: c1.cred.llaveClave } };
    ok('Con una sesión robada no se puede cambiar la contraseña: pide la actual', (await api('POST', '/api/cuenta/cred', cambio, t)).s === 403
      && (await api('POST', '/api/cuenta/cred', { ...cambio, actual: verif('Otra2026api', c1.cred.sal, 100000) }, t)).s === 403);
    x = await api('POST', '/api/cuenta/cred', { ...cambio, actual: c1.clave }, t);
    ok('Cambiar la contraseña actualiza la credencial', x.s === 200);
    ok('Después del cambio, la contraseña anterior ya no sirve y la nueva sí',
      (await api('POST', '/api/entrar', { correo: 'api@correo.cl', clave: c1.clave })).s === 401 && (await api('POST', '/api/entrar', { correo: 'api@correo.cl', clave: verif('Nueva2026api', sal2, 100000) })).s === 200);
    ok('El código de recuperación sigue sirviendo', (await api('POST', '/api/entrar', { correo: 'api@correo.cl', codigo: verif('ABCDEFGHJKLM', c1.cred.salCod, 100000) })).s === 200);
    ok('Los otros dispositivos deben volver a entrar', (await api('GET', '/api/estado', null, tOtro)).s === 401 && (await api('GET', '/api/estado', null, t)).s === 200);
    x = await api('POST', '/api/borrar', { clave: verif('Nueva2026api', sal2, 100000) }, t);
    ok('Eliminar la cuenta borra también su copia de la nube', x.s === 200 && (await api('POST', '/api/cuenta/sal', { correo: 'api@correo.cl' })).j.existe === false);

    // ------------------------------------------------------------ Dispositivos
    b = await chromium.launch();
    const errores = [];
    const abrir = async (movil) => {
      const ctx = await b.newContext(movil ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 860 } });
      const p = await ctx.newPage(); p.on('pageerror', (e) => errores.push(e.message));
      await p.goto(ORIGEN + '/'); await p.waitForSelector('#vista > *'); return p;
    };
    const continuar = async (p) => {
      await p.locator('.aviso-sesion #mSi').click({ timeout: 4000 }).catch(() => {});
      await p.locator('[data-tour=saltar]').click({ timeout: 3000 }).catch(() => {});
    };
    const aceptarTerminos = async (p) => { for (const c of ['#cEdad', '#cTerminos', '#cSalud']) await p.check(c); await p.click('#formTerminos button[type=submit]'); await continuar(p); };
    const ids = (p) => p.evaluate(() => estado.historial.map((s) => s.id).sort().join());

    // 1) Celular: crea su cuenta. Queda en la nube solo, sin configurar nada.
    const cel = await abrir(true);
    await cel.fill('#acceso', CORREO); await cel.click('#formAcceso button[type=submit]');
    await cel.waitForSelector('#formCrear');
    ok('Un correo nuevo lleva a crear la cuenta', /No hay una cuenta/.test(await cel.textContent('#formCrear')));
    await cel.fill('#clave', CLAVE); await cel.fill('#clave2', CLAVE);
    for (const c of ['#cEdad', '#cTerminos', '#cSalud']) await cel.check(c);
    await cel.click('#formCrear button[type=submit]');
    await cel.waitForSelector('#codigoMostrado');
    const CODIGO = (await cel.textContent('#codigoMostrado')).trim();
    await cel.click('[data-action=codigo-listo]'); await continuar(cel);
    await cel.waitForFunction(() => Nube.vinculado(), null, { timeout: 20000 });
    await cel.evaluate(async (s) => {
      estado.rutinas.push({ nombre: 'PECHO SECRETO', objetivo: 'HIPERTROFIA', ejercicios: [{ grupo: 'PECHO', nombre: 'PRESS BANCA', series: 3, objetivo: '10' }] });
      estado.historial.push(s); estado.usuario.peso = 80; estado.usuario.nombre = 'Camila'; await guardar();
    }, sesion('cel-1', '2026-12-01', 'PRESS BANCA'));
    await cel.waitForFunction(() => estado.sync && estado.sync.version >= 1 && estado.sync.base && estado.sync.base.includes('cel-1'), null, { timeout: 15000 });
    ok('Celular: al guardar, los datos suben solos a la cuenta', true);
    const tokCel = await cel.evaluate(() => estado.plus.token);
    x = await api('GET', '/api/sync', null, tokCel);
    ok('En el servidor la copia está cifrada (no se lee el nombre, la rutina ni el peso)', /^mr1:z:/.test(x.j.datos) && !/PECHO|SECRETO|PRESS|Camila|atleta/.test(x.j.datos));
    x = await api('POST', '/api/cuenta/sal', { correo: CORREO });
    ok('El servidor no guarda la contraseña: solo sales y llaves envueltas', x.j.nube && !JSON.stringify(x.j).includes(CLAVE));
    await cel.evaluate(() => { location.hash = 'perfil'; render(); });
    ok('Perfil muestra que los datos están en la cuenta', /Tus datos están en tu cuenta/.test(await cel.textContent('#tarjetaNube')));
    await cel.screenshot({ path: FOTOS + '/cuenta-1-celular.png' });

    // 2) Computador: entra con el mismo correo y contraseña. Aparecen los mismos datos, sin respaldo.
    const web = await abrir(false);
    await web.fill('#acceso', CORREO); await web.click('#formAcceso button[type=submit]');
    await web.waitForSelector('#formNube');
    ok('En otro dispositivo encuentra la cuenta y pide solo la contraseña', /Encontramos tu cuenta/.test(await web.textContent('#formNube')));
    await web.screenshot({ path: FOTOS + '/cuenta-2-entrar.png' });
    await web.fill('#clave', 'Equivocada2026'); await web.click('#formNube button[type=submit]');
    await web.waitForFunction(() => /incorrecta/.test(document.querySelector('#errAcceso')?.textContent), null, { timeout: 15000 });
    ok('Con una contraseña equivocada no entra', await web.evaluate(() => !estado));
    await web.fill('#clave', CLAVE); await web.click('#formNube button[type=submit]');
    await web.waitForSelector('#formTerminos', { timeout: 15000 }); await aceptarTerminos(web);
    await web.waitForFunction(() => estado && estado.historial.some((s) => s.id === 'cel-1'), null, { timeout: 15000 });
    ok('Computador: aparecen las rutinas, el historial y el perfil del celular',
      await web.evaluate(() => estado.rutinas.some((r) => r.nombre === 'PECHO SECRETO') && estado.usuario.peso === 80 && estado.usuario.nombre === 'Camila' && estado.usuario.correo === 'atleta@correo.cl'));
    await web.evaluate(() => { location.hash = 'historial'; render(); });
    await web.screenshot({ path: FOTOS + '/cuenta-3-computador.png' });

    // 3) Cambios en ambos sentidos
    await web.evaluate(async (s) => { estado.historial.push(s); await guardar(); }, sesion('web-1', '2026-12-05', 'SENTADILLA'));
    await web.waitForFunction(() => estado.sync.base && estado.sync.base.includes('web-1'), null, { timeout: 15000 });
    await cel.evaluate(() => Sync.sincronizar());
    ok('El celular recibe el entrenamiento hecho en el computador', (await ids(cel)) === 'cel-1,web-1');
    await web.evaluate(async () => { estado.historial = estado.historial.filter((s) => s.id !== 'cel-1'); estado.usuario.altura = 181; await guardar(); });
    await web.waitForFunction(() => !estado.sync.base.includes('cel-1'), null, { timeout: 15000 });
    await cel.evaluate(async () => { await Sync.sincronizar(); await Sync.sincronizar(); });
    ok('Un borrado en el computador se refleja en el celular', (await ids(cel)) === 'web-1' && await cel.evaluate(() => estado.usuario.altura === 181),
      (await ids(cel)) + ' / altura ' + await cel.evaluate(() => estado.usuario.altura));
    await cel.evaluate((s) => { estado.historial.push(s); }, sesion('cel-2', '2026-12-10', 'REMO'));
    await web.evaluate((s) => { estado.historial.push(s); }, sesion('web-2', '2026-12-11', 'JALÓN'));
    await web.evaluate(() => Sync.sincronizar()); await cel.evaluate(() => Sync.sincronizar()); await web.evaluate(() => Sync.sincronizar());
    const ambos = await Promise.all([ids(cel), ids(web)]);
    ok('Entrenamientos nuevos en los dos a la vez: quedan todos en ambos', ambos[0] === 'cel-2,web-1,web-2' && ambos[1] === ambos[0], ambos.join(' | '));
    const m = await cel.evaluate(() => {
      const D = (h, peso) => ({ usuario: { peso }, rutinas: [], historial: h, resumenes: [], coach: { reco: null, recoFecha: null, agente: false } });
      const a = { id: 'a', fecha: '2026-01-01', v: 1 }, a2 = { ...a, v: 2 }, bb = { id: 'b', fecha: '2026-01-02' };
      const r1 = Sync._mezclar(D([a, bb], 70), D([a2, bb], 70), D([bb], 72));
      const r2 = Sync._mezclar(D([a, bb], 70), D([a], 75), D([a, bb], 72));
      return [r1.historial.map((y) => y.id + (y.v || '')).join(), r1.usuario.peso, r2.historial.map((y) => y.id).join(), r2.usuario.peso].join(' ');
    });
    ok('Mezcla: respeta borrados y ediciones de cada lado', m === 'a2,b 72 a 75', m);

    // 4) Cambiar la contraseña en el celular: vale en todos lados
    await cel.evaluate(() => { location.hash = 'perfil'; render(); });
    await cel.fill('#cActual', CLAVE); await cel.fill('#cNueva', CLAVE2); await cel.fill('#cNueva2', CLAVE2);
    await cel.click('#formClave button[type=submit]');
    await cel.waitForFunction(() => /Contraseña actualizada en todos tus dispositivos/.test(document.body.innerText), null, { timeout: 15000 });
    ok('Cambiar la contraseña la cambia en la cuenta', true);
    // El computador (tenía el perfil guardado con la contraseña anterior): al cerrar sesión y volver a entrar vale la NUEVA
    await web.evaluate(() => cerrarSesion());
    await web.fill('#acceso', CORREO); await web.click('#formAcceso button[type=submit]'); await web.waitForSelector('#formEntrar');
    await web.fill('#clave', CLAVE); await web.click('#formEntrar button[type=submit]');
    await web.waitForFunction(() => /incorrecta/.test(document.querySelector('#errAcceso')?.textContent), null, { timeout: 15000 });
    ok('En otro dispositivo, la contraseña anterior ya no sirve para entrar', await web.evaluate(() => !estado));
    await web.fill('#clave', CLAVE2); await web.click('#formEntrar button[type=submit]');
    await web.waitForFunction(() => estado && Nube.vinculado(), null, { timeout: 20000 }); await continuar(web);
    ok('Entra con la contraseña nueva, con sus datos y conectado', (await ids(web)) === 'cel-2,web-1,web-2');
    await web.evaluate(() => cerrarSesion());
    await web.context().route('**/api/**', (rt) => rt.abort());
    await web.fill('#acceso', CORREO); await web.click('#formAcceso button[type=submit]'); await web.waitForSelector('#formEntrar');
    await web.fill('#clave', CLAVE2); await web.click('#formEntrar button[type=submit]');
    await web.waitForFunction(() => estado !== null, null, { timeout: 15000 }); await continuar(web);
    ok('Sin internet entra con la contraseña nueva (este dispositivo ya la guardó)', (await ids(web)) === 'cel-2,web-1,web-2');
    await web.context().unroute('**/api/**');
    await web.evaluate(() => Nube.alAbrir(true));
    await web.waitForFunction(() => Nube.vinculado(), null, { timeout: 15000 });
    // Un tercer dispositivo entra con la contraseña nueva (la anterior ya no sirve)
    const pc = await abrir(false);
    await pc.fill('#acceso', CORREO); await pc.click('#formAcceso button[type=submit]'); await pc.waitForSelector('#formNube');
    await pc.fill('#clave', CLAVE); await pc.click('#formNube button[type=submit]');
    await pc.waitForFunction(() => /incorrecta/.test(document.querySelector('#errAcceso')?.textContent), null, { timeout: 15000 });
    await pc.fill('#clave', CLAVE2); await pc.click('#formNube button[type=submit]');
    await pc.waitForSelector('#formTerminos', { timeout: 15000 }); await aceptarTerminos(pc);
    await pc.waitForFunction(() => estado && estado.historial.length === 3, null, { timeout: 15000 });
    ok('Otro dispositivo entra con la contraseña nueva (no con la anterior)', (await ids(pc)) === 'cel-2,web-1,web-2');

    // 5) Olvidé mi contraseña en un dispositivo nuevo: se recupera con el código de la cuenta
    const nuevo = await abrir(true);
    await nuevo.fill('#acceso', CORREO); await nuevo.click('#formAcceso button[type=submit]'); await nuevo.waitForSelector('#formNube');
    await nuevo.click('[data-action=nube-olvide]'); await nuevo.waitForSelector('#formNubeRecuperar');
    await nuevo.fill('#codigoRec', 'AAAA-BBBB-CCCC'); await nuevo.fill('#clave', CLAVE3); await nuevo.fill('#clave2', CLAVE3);
    await nuevo.click('#formNubeRecuperar button[type=submit]');
    await nuevo.waitForFunction(() => /incorrecto/.test(document.querySelector('#errAcceso')?.textContent), null, { timeout: 15000 });
    ok('Con un código equivocado no recupera', await nuevo.evaluate(() => !estado));
    await nuevo.fill('#codigoRec', CODIGO.toLowerCase()); await nuevo.click('#formNubeRecuperar button[type=submit]');
    await nuevo.waitForSelector('#codigoMostrado', { timeout: 20000 });
    const CODIGO2 = (await nuevo.textContent('#codigoMostrado')).trim();
    await nuevo.click('[data-action=codigo-listo]');
    await nuevo.waitForSelector('#formTerminos', { timeout: 15000 }); await aceptarTerminos(nuevo);
    await nuevo.waitForFunction(() => estado && estado.historial.length === 3, null, { timeout: 15000 });
    ok('Con el código recupera la cuenta en un dispositivo nuevo, con todos sus datos', CODIGO2 !== CODIGO && (await ids(nuevo)) === 'cel-2,web-1,web-2');
    x = await api('POST', '/api/cuenta/sal', { correo: CORREO });
    ok('Tras recuperar, la contraseña nueva vale en la cuenta', (await api('POST', '/api/entrar', { correo: CORREO, clave: verif(CLAVE3, x.j.sal, x.j.it) })).s === 200
      && (await api('POST', '/api/entrar', { correo: CORREO, clave: verif(CLAVE2, x.j.sal, x.j.it) })).s === 401);

    // 6) Un perfil creado sin internet con el mismo correo se une a la cuenta sin perder datos
    const sinRed = await b.newContext({ viewport: { width: 390, height: 844 } }); const off = await sinRed.newPage(); off.on('pageerror', (e) => errores.push(e.message));
    await sinRed.route('**/api/**', (rt) => rt.abort());
    await off.goto(ORIGEN + '/'); await off.waitForSelector('#vista > *');
    await off.fill('#acceso', CORREO); await off.click('#formAcceso button[type=submit]'); await off.waitForSelector('#formCrear');
    await off.fill('#clave', 'Local2026clave'); await off.fill('#clave2', 'Local2026clave');
    for (const c of ['#cEdad', '#cTerminos', '#cSalud']) await off.check(c);
    await off.click('#formCrear button[type=submit]'); await off.waitForSelector('#codigoMostrado');
    await off.click('[data-action=codigo-listo]'); await continuar(off);
    await off.evaluate(async (s) => { estado.historial.push(s); await guardar(); }, sesion('off-1', '2026-12-12', 'DOMINADAS'));
    await sinRed.unroute('**/api/**');
    await off.evaluate(() => Nube.alAbrir(true));
    await off.waitForFunction(() => Nube.estadoPerfil().conflicto === 'clave', null, { timeout: 15000 });
    await off.evaluate(() => { location.hash = 'perfil'; render(); });
    await off.click('[data-action=nube-unir]'); await off.fill('#mClave', CLAVE3); await off.click('#mSi');
    await off.waitForFunction(() => Nube.vinculado() && estado.historial.length === 4, null, { timeout: 20000 });
    ok('Al unir, junta lo hecho sin internet con la cuenta (no se borra nada)', (await ids(off)) === 'cel-2,off-1,web-1,web-2');
    await cel.evaluate(() => Plus.revisar(true)); // el celular quedó con la sesión anterior a la recuperación
    await cel.waitForFunction(() => Nube.estadoPerfil().conflicto === 'cambio', null, { timeout: 15000 });
    await cel.evaluate(() => { location.hash = 'perfil'; render(); });
    ok('Un dispositivo con la sesión abierta avisa que la contraseña cambió y la pide', /Tu contraseña cambió/.test(await cel.textContent('#tarjetaNube')));
    await cel.click('[data-action=nube-unir]'); await cel.fill('#mClave', 'Tercera2026clave'); await cel.click('#mSi');
    await cel.waitForFunction(() => estado.historial.length === 4, null, { timeout: 15000 });
    ok('Los demás dispositivos también reciben lo hecho sin internet', (await ids(cel)) === 'cel-2,off-1,web-1,web-2');

    // 7) Cuenta Plus anterior (sin nube): al entrar desde la app pasa a ser cuenta en la nube
    x = await api('POST', '/api/registro', { correo: 'antigua@correo.cl', clave: 'PlusVieja2026clave', acepta: true });
    const ant = await abrir(false);
    await ant.fill('#acceso', 'antigua@correo.cl'); await ant.click('#formAcceso button[type=submit]'); await ant.waitForSelector('#formNube');
    await ant.fill('#clave', 'PlusVieja2026clave'); await ant.click('#formNube button[type=submit]');
    await ant.waitForSelector('#codigoMostrado', { timeout: 20000 }).catch(async () => { throw new Error('Cuenta anterior: ' + await ant.textContent('#errAcceso')); });
    await ant.click('[data-action=codigo-listo]'); await ant.waitForSelector('#formTerminos', { timeout: 15000 }); await aceptarTerminos(ant);
    await ant.waitForFunction(() => Nube.vinculado(), null, { timeout: 15000 });
    x = await api('POST', '/api/cuenta/sal', { correo: 'antigua@correo.cl' });
    ok('Una cuenta Plus anterior entra con su contraseña y queda en la nube', x.j.existe && x.j.nube && x.j.salCod);

    // 7b) Perfil con celular que ya tenía Plus en una cuenta anterior con otro correo: adopta esa cuenta (no se queda «Conectando…»)
    const plusViejo = (await api('POST', '/api/registro', { correo: 'plus.viejo@correo.cl', clave: 'PlusAnterior2026x', acepta: true })).j;
    const ctxCel = await b.newContext({ viewport: { width: 390, height: 844 } }); const pc2 = await ctxCel.newPage(); pc2.on('pageerror', (e) => errores.push(e.message));
    await ctxCel.route('**/api/**', (rt) => rt.abort());
    await pc2.goto(ORIGEN + '/'); await pc2.waitForSelector('#vista > *');
    await pc2.fill('#acceso', '9 1234 5678'); await pc2.click('#formAcceso button[type=submit]'); await pc2.waitForSelector('#formCrear');
    await pc2.fill('#clave', 'Celular2026clave'); await pc2.fill('#clave2', 'Celular2026clave');
    for (const c of ['#cEdad', '#cTerminos', '#cSalud']) await pc2.check(c);
    await pc2.click('#formCrear button[type=submit]'); await pc2.waitForSelector('#codigoMostrado');
    await pc2.click('[data-action=codigo-listo]'); await continuar(pc2);
    await pc2.evaluate(async ([s, j]) => { estado.historial.push(s); estado.plus = Plus.armar(j, j.token); await guardar(); }, [sesion('cel9-1', '2026-12-12', 'PRENSA'), plusViejo]);
    await ctxCel.unroute('**/api/**');
    await pc2.evaluate(() => Nube.alAbrir(true));
    await pc2.waitForFunction(() => Nube.vinculado() && estado.sync && estado.sync.version >= 1, null, { timeout: 20000 });
    await pc2.evaluate(() => { location.hash = 'perfil'; render(); });
    ok('Un perfil con celular y Plus en otro correo se conecta a esa cuenta (sin quedarse «Conectando»)',
      /Tus datos están en tu cuenta/.test(await pc2.textContent('#tarjetaNube')) && /plus\.viejo@correo\.cl/.test(await pc2.textContent('#tarjetaNube')) && await pc2.evaluate(() => estado.plus.correo === 'plus.viejo@correo.cl'));
    x = await api('POST', '/api/cuenta/sal', { correo: 'plus.viejo@correo.cl' });
    ok('Esa cuenta pasa a la nube con la contraseña del perfil', x.j.nube === true && (await api('POST', '/api/entrar', { correo: 'plus.viejo@correo.cl', clave: verif('Celular2026clave', x.j.sal, x.j.it) })).s === 200);
    const pc3 = await abrir(false);
    await pc3.fill('#acceso', 'plus.viejo@correo.cl'); await pc3.click('#formAcceso button[type=submit]'); await pc3.waitForSelector('#formNube');
    await pc3.fill('#clave', 'Celular2026clave'); await pc3.click('#formNube button[type=submit]');
    await pc3.waitForSelector('#formTerminos', { timeout: 15000 }); await aceptarTerminos(pc3);
    await pc3.waitForFunction(() => estado && estado.historial.some((s) => s.id === 'cel9-1'), null, { timeout: 15000 });
    ok('En otro dispositivo entra con ese correo y aparecen los datos del perfil del celular', true);

    // 9) Navegador con un perfil guardado de antes (otra contraseña, nunca unido): entra con la contraseña nueva de la cuenta
    const espiar = `window.__red = []; const f0 = window.fetch; window.fetch = async (u, o) => { const r = await f0(u, o); try { if (String(u).includes('/api/sync')) { const c = await r.clone().json(); const q = o && o.body ? JSON.parse(o.body) : {}; window.__red.push(Date.now() % 100000 + ' ' + ((o && o.method) || 'GET') + ' b' + (q.base ?? '-') + ' -> ' + r.status + ' v' + c.version + ' ' + (q.datos || c.datos || '').length); } } catch (e) {} return r; };`;
    const crearLocal = async (correo, clave, idSesion) => {
      const ctx = await b.newContext({ viewport: { width: 1280, height: 860 } }); await ctx.addInitScript(espiar); const p = await ctx.newPage(); p.on('pageerror', (e) => errores.push(e.message));
      await ctx.route('**/api/**', (rt) => rt.abort());
      await p.goto(ORIGEN + '/'); await p.waitForSelector('#vista > *');
      await p.fill('#acceso', correo); await p.click('#formAcceso button[type=submit]'); await p.waitForSelector('#formCrear');
      await p.fill('#clave', clave); await p.fill('#clave2', clave);
      for (const c of ['#cEdad', '#cTerminos', '#cSalud']) await p.check(c);
      await p.click('#formCrear button[type=submit]'); await p.waitForSelector('#codigoMostrado');
      await p.click('[data-action=codigo-listo]'); await continuar(p);
      await p.evaluate(async (s) => { estado.historial.push(s); estado.usuario.nombre = 'Alex'; await guardar(); await cerrarSesion(); }, sesion(idSesion, '2026-11-20', 'SENTADILLA'));
      await ctx.unroute('**/api/**'); return p;
    };
    const crearEnNube = async (correo, clave, idSesion) => {
      const p = await abrir(true); await p.evaluate(espiar);
      await p.fill('#acceso', correo); await p.click('#formAcceso button[type=submit]'); await p.waitForSelector('#formCrear');
      await p.fill('#clave', clave); await p.fill('#clave2', clave);
      for (const c of ['#cEdad', '#cTerminos', '#cSalud']) await p.check(c);
      await p.click('#formCrear button[type=submit]'); await p.waitForSelector('#codigoMostrado');
      p.codigo = (await p.textContent('#codigoMostrado')).trim();
      await p.click('[data-action=codigo-listo]'); await continuar(p);
      await p.waitForFunction(() => Nube.vinculado(), null, { timeout: 20000 });
      await p.evaluate(async (s) => { estado.historial.push(s); await guardar(); }, sesion(idSesion, '2026-12-10', 'REMO'));
      await p.waitForFunction((id) => estado.sync && estado.sync.base && estado.sync.base.includes(id), idSesion, { timeout: 15000 });
      return p;
    };
    const entrar = async (p, correo, clave) => {
      await p.fill('#acceso', correo); await p.click('#formAcceso button[type=submit]'); await p.waitForSelector('#formEntrar');
      await p.fill('#clave', clave); await p.click('#formEntrar button[type=submit]');
    };
    const opera = await crearLocal('opera@correo.cl', 'Anterior2026clave', 'op-1');
    const celOpera = await crearEnNube('opera@correo.cl', 'Nueva2026clave', 'ph-1');
    await celOpera.evaluate(async (s) => { const espera = Sync.sincronizar(); estado.historial.push(s); await guardar(); await espera; }, sesion('ph-0', '2026-12-09', 'CURL'));
    await celOpera.waitForFunction(async () => { const r = await Plus.llamar('GET', '/api/sync'); const t = await Seguridad.descifrar(r.datos); return t && t.includes('ph-0') && t.includes('ph-1'); }, null, { timeout: 20000, polling: 1000 }).catch(() => {});
    ok('Lo que se guarda mientras se sube una copia también llega a la nube', await celOpera.evaluate(async () => { const r = await Plus.llamar('GET', '/api/sync'); const t = await Seguridad.descifrar(r.datos); return Boolean(t && t.includes('ph-0') && t.includes('ph-1')); }));
    await entrar(opera, 'opera@correo.cl', 'Nueva2026clave');
    await continuar(opera);
    await opera.waitForFunction(() => estado && Nube.vinculado() && estado.historial.some((s) => s.id === 'ph-1') && estado.historial.some((s) => s.id === 'ph-0'), null, { timeout: 45000 })
      .catch(async () => { throw new Error('Perfil de antes: ' + await opera.evaluate(() => JSON.stringify({ e: Boolean(estado), v: Nube.estadoPerfil(), h: estado && estado.historial.map((s) => s.id), s: estado && estado.sync, red: window.__red })).catch((e) => e.message) + ' DESCIFRAR ' + await opera.evaluate(async () => { const r = await Plus.llamar('GET', '/api/sync'); const t = await Seguridad.descifrar(r.datos); return r.version + ' ' + (t ? t.slice(0, 160) : 'NULO'); }).catch((e) => e.message) + ' CEL ' + await celOpera.evaluate(() => JSON.stringify([estado.sync.version, window.__red])).catch((e) => e.message)); });
    ok('Un perfil guardado de antes entra con la contraseña nueva de la cuenta y queda conectado', (await ids(opera)) === 'ph-0,ph-1');
    await opera.evaluate(() => { location.hash = 'perfil'; render(); });
    ok('Los datos que tenía con la contraseña anterior no se pierden: quedan aparte para unirlos', /contraseña anterior/.test(await opera.textContent('#tarjetaNube')));
    await opera.screenshot({ path: FOTOS + '/cuenta-9-anterior.png' });
    await opera.click('[data-action=anterior-unir]'); await opera.fill('#mClave', 'Equivocada2026x'); await opera.click('#mSi');
    await opera.waitForTimeout(1500);
    ok('Con otra contraseña no abre los datos anteriores', await opera.evaluate(() => Nube.estadoPerfil().anterior && estado.historial.length === 2));
    await opera.click('[data-action=anterior-unir]'); await opera.fill('#mClave', 'Anterior2026clave'); await opera.click('#mSi');
    await opera.waitForFunction(() => estado.historial.length === 3 && !Nube.estadoPerfil().anterior, null, { timeout: 15000 });
    await opera.waitForFunction(() => estado.sync.base && estado.sync.base.includes('op-1'), null, { timeout: 15000 });
    ok('Con la contraseña anterior se unen a la cuenta (no se borra nada)', (await ids(opera)) === 'op-1,ph-0,ph-1' && await opera.evaluate(() => estado.usuario.nombre === 'Alex'));
    await opera.evaluate(() => cerrarSesion());
    await entrar(opera, 'opera@correo.cl', 'Anterior2026clave');
    await opera.waitForFunction(() => /incorrecta/.test(document.querySelector('#errAcceso')?.textContent), null, { timeout: 15000 });
    ok('Después, en ese navegador la contraseña anterior ya no sirve', await opera.evaluate(() => !estado));

    const igual = await crearLocal('igual@correo.cl', 'Misma2026clave', 'ig-1');
    const celIgual = await crearEnNube('igual@correo.cl', 'Misma2026clave', 'ig-2');
    await entrar(igual, 'igual@correo.cl', 'Misma2026clave'); await continuar(igual);
    await igual.waitForFunction(() => estado && Nube.vinculado() && estado.historial.length === 2, null, { timeout: 45000 })
      .catch(async () => { throw new Error('Misma contraseña: ' + await igual.evaluate(() => JSON.stringify({ e: Boolean(estado), v: Nube.estadoPerfil(), h: estado && estado.historial.map((s) => s.id), s: estado && estado.sync, d: window.__dbg, red: window.__red })).catch((e) => e.message) + ' DESCIFRAR ' + await igual.evaluate(async () => { const r = await Plus.llamar('GET', '/api/sync'); const t = await Seguridad.descifrar(r.datos); return r.version + ' ' + (t ? t.slice(0, 160) : 'NULO'); }).catch((e) => e.message) + ' CEL ' + await celIgual.evaluate(() => JSON.stringify([estado.sync.version, window.__red])).catch((e) => e.message)); });
    await igual.waitForFunction(() => estado.sync.base && estado.sync.base.includes('ig-1'), null, { timeout: 15000 });
    ok('Si la contraseña es la misma, entra y junta los datos de ese navegador con la cuenta de una vez', (await ids(igual)) === 'ig-1,ig-2' && await igual.evaluate(() => !Nube.estadoPerfil().anterior));

    // 10) Olvidé mi contraseña en un dispositivo que YA tiene la cuenta: la nueva debe valer en la cuenta y en todos lados
    const rec = await crearEnNube('rec@correo.cl', 'Olvidada2026x', 'rec-1'), CODREC = rec.codigo;
    const recuperarAqui = async (p, correo, cod, nueva) => {
      await p.fill('#acceso', correo); await p.click('#formAcceso button[type=submit]'); await p.waitForSelector('#formEntrar');
      await p.click('[data-action=olvide-clave]'); await p.waitForSelector('#formRecuperar');
      await p.fill('#codigoRec', cod); await p.fill('#clave', nueva); await p.fill('#clave2', nueva); await p.click('#formRecuperar button[type=submit]');
    };
    const valeEnCuenta = async (correo, clave) => { const y = (await api('POST', '/api/cuenta/sal', { correo })).j; return (await api('POST', '/api/entrar', { correo, clave: verif(clave, y.sal, y.it) })).s === 200; };
    await rec.evaluate(() => cerrarSesion());
    await rec.context().route('**/api/**', (rt) => rt.abort());
    await recuperarAqui(rec, 'rec@correo.cl', CODREC, 'Recuperada2026x');
    await rec.waitForFunction(() => document.querySelector('#codigoMostrado') || document.querySelector('#errAcceso')?.textContent.length > 12, null, { timeout: 15000 });
    ok('Recuperar la contraseña de una cuenta en la nube sin internet: avisa y no cambia nada a medias', await rec.evaluate(() => !document.querySelector('#codigoMostrado') && /internet/.test(document.querySelector('#errAcceso').textContent)));
    await rec.context().unroute('**/api/**');
    if (await rec.locator('#formRecuperar').count()) await rec.click('#formRecuperar button[type=submit]');
    await rec.waitForSelector('#codigoMostrado', { timeout: 20000 });
    const CODREC2 = (await rec.textContent('#codigoMostrado')).trim();
    await rec.click('[data-action=codigo-listo]'); await continuar(rec);
    await rec.waitForFunction(() => estado && Nube.vinculado(), null, { timeout: 20000 });
    ok('Recuperar en un dispositivo que ya tenía la cuenta: la contraseña nueva vale en la cuenta y la anterior no', await valeEnCuenta('rec@correo.cl', 'Recuperada2026x') && !(await valeEnCuenta('rec@correo.cl', 'Olvidada2026x')) && CODREC2 !== CODREC && (await ids(rec)) === 'rec-1');
    await rec.evaluate(() => cerrarSesion()); await entrar(rec, 'rec@correo.cl', 'Recuperada2026x');
    await rec.waitForFunction(() => estado !== null, null, { timeout: 20000 }); await continuar(rec);
    ok('Y vuelve a entrar en el mismo dispositivo con la nueva', (await ids(rec)) === 'rec-1');

    // 11) Cambiar la contraseña sin internet: al volver la conexión llega a la cuenta
    await rec.waitForFunction(() => Nube.vinculado(), null, { timeout: 20000 });
    await rec.context().route('**/api/**', (rt) => rt.abort());
    await rec.evaluate(() => { location.hash = 'perfil'; render(); });
    for (const [a1, n1] of [['Recuperada2026x', 'SinRed2026uno'], ['SinRed2026uno', 'SinRed2026dos']]) {
      await rec.fill('#cActual', a1); await rec.fill('#cNueva', n1); await rec.fill('#cNueva2', n1); await rec.click('#formClave button[type=submit]');
      await rec.waitForFunction(() => /cuando vuelva internet/.test(document.querySelector('#capaAviso')?.textContent || document.body.innerText), null, { timeout: 15000 }); await rec.waitForTimeout(3200);
    }
    await rec.context().unroute('**/api/**');
    await rec.evaluate(() => Nube.alAbrir(true));
    for (let i = 0; i < 20 && !(await valeEnCuenta('rec@correo.cl', 'SinRed2026dos')); i++) await esperar(3000);
    ok('Una contraseña cambiada sin internet (dos veces) llega a la cuenta al volver la conexión', await valeEnCuenta('rec@correo.cl', 'SinRed2026dos') && !(await valeEnCuenta('rec@correo.cl', 'Recuperada2026x')) && await rec.evaluate(() => !almacen.perfiles[almacen.activo].credPendiente));

    // 8) Eliminar el perfil elimina también la cuenta en la nube
    await ant.evaluate(() => { location.hash = 'perfil'; render(); });
    await ant.click('[data-action=eliminar-perfil]'); await ant.fill('#mClave', 'PlusVieja2026clave'); await ant.click('#mSi');
    await ant.waitForFunction(() => !estado, null, { timeout: 15000 });
    ok('Eliminar el perfil elimina la cuenta en la nube', (await api('POST', '/api/cuenta/sal', { correo: 'antigua@correo.cl' })).j.existe === false);
    ok('En celular la tarjeta de la cuenta no desborda', await cel.evaluate(() => { location.hash = 'perfil'; render(); return document.documentElement.scrollWidth <= innerWidth; }));
    ok('Sin errores de JavaScript', !errores.length, errores.join(' | '));
  } catch (e) {
    ok('Prueba de la cuenta en la nube sin errores inesperados', false, e.message + ' | ' + salida.slice(-600));
  } finally {
    if (b) await b.close();
    try { process.kill(-wr.pid, 'SIGTERM'); } catch (e) { wr.kill('SIGTERM'); }
    try { fs.rmSync(datos, { recursive: true, force: true }); } catch (e) { /* nada */ }
  }
  console.log(r.join('\n'));
  return r.filter((x) => x.startsWith('FALLA')).length;
};
