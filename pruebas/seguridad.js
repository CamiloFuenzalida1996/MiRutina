// Pruebas de seguridad de Mi Rutina web: datos cifrados, sin correo/celular a la vista, migración de
// datos antiguos, CSP que bloquea código inyectado, sesión recordada (hasta «Cerrar sesión») con aviso de seguridad y huellas de la CSP al día.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const { politica } = require('../herramientas/actualizar-seguridad.js');

const entrarCon = async (pg, contacto) => { await pg.fill('#acceso', contacto); await pg.click('#formAcceso button[type=submit]'); await pg.waitForSelector('#formEntrar'); };
module.exports = async (BASE, FOTOS) => {
  const r = [];
  const ok = (n, c, d) => r.push((c ? 'OK    ' : 'FALLA ') + n + (d !== undefined ? '  [' + d + ']' : ''));
  const b = await chromium.launch();

  // 1. La CSP de index.html corresponde al código actual
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const meta = (html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)">/) || [])[1];
  ok('La CSP de index.html está al día (si falla: npm run seguridad)', meta === politica(html));
  const headers = fs.readFileSync(path.join(__dirname, '..', '_headers'), 'utf8');
  ok('_headers trae la misma CSP para Cloudflare', headers.includes(politica(html)));

  // 2. Datos cifrados y sin correo a la vista
  const ctx = await b.newContext(); const p = await ctx.newPage(); const errores = [];
  p.on('pageerror', (e) => errores.push(e.message));
  await p.goto(BASE + '/'); await p.waitForSelector('#vista > *');
  await p.fill('#acceso', 'privado.total@correo.cl'); await p.click('#formAcceso button[type=submit]');
  await p.fill('#clave', 'Secreta2026x'); await p.fill('#clave2', 'Secreta2026x');
  // Botón del ojo: muestra y oculta la contraseña, sin enviar el formulario
  const ojo = p.locator('#formCrear [aria-controls=clave]');
  ok('Cada contraseña tiene el botón del ojo', await p.locator('#formCrear .ver-clave').count() === 2 && await ojo.getAttribute('aria-label') === 'Mostrar contraseña');
  await ojo.click();
  ok('El ojo muestra la contraseña', await p.getAttribute('#clave', 'type') === 'text' && await ojo.getAttribute('aria-label') === 'Ocultar contraseña'
    && await p.getAttribute('#clave2', 'type') === 'password' && await p.isVisible('#formCrear'));
  await p.screenshot({ path: FOTOS + '/71-ver-clave.png' });
  await ojo.click();
  ok('Y la vuelve a ocultar', await p.getAttribute('#clave', 'type') === 'password' && await ojo.getAttribute('aria-pressed') === 'false');
  ok('El ojo queda dentro del campo', await p.evaluate(() => { const i = document.getElementById('clave').getBoundingClientRect(), b = document.querySelector('[aria-controls=clave]').getBoundingClientRect();
    return b.right <= i.right && b.left >= i.left && b.top >= i.top - 1 && b.bottom <= i.bottom + 1 && document.documentElement.scrollWidth <= innerWidth; }));
  for (const c of ['#cEdad', '#cTerminos', '#cSalud']) await p.check(c);
  await p.click('#formCrear button[type=submit]'); await p.waitForSelector('#codigoMostrado');
  const codigo = await p.textContent('#codigoMostrado');
  await p.click('[data-action=codigo-listo]'); await p.waitForFunction(() => estado !== null); await p.click('.aviso-sesion #mSi'); await p.waitForSelector('[data-tour=saltar]'); await p.click('[data-tour=saltar]');
  await p.evaluate(() => { estado.usuario.nombre = 'Valentina'; estado.usuario.apellido = 'Secreta'; estado.usuario.peso = 61.5;
    estado.rutinas.push({ nombre: 'RUTINA PRIVADA', objetivo: 'X', ejercicios: [{ grupo: 'G', nombre: 'SENTADILLA BULGARA', series: 3, objetivo: '10' }] }); return guardar(); });
  const almacenado = await p.evaluate(() => Object.keys(localStorage).map((k) => k + '=' + localStorage.getItem(k)).join('\n'));
  ok('Nada legible en el navegador: ni correo, ni nombre, ni peso, ni rutinas, ni contraseña',
    !/privado\.total|Valentina|Secreta2026x|SENTADILLA|RUTINA PRIVADA|61\.5/.test(almacenado));
  ok('Los datos quedan como texto cifrado (AES-256-GCM)', /"cifrado":"mr1:[zn]:/.test(almacenado));
  ok('El perfil se identifica con un hash', /"h:[0-9a-f]{64}"/.test(almacenado) && !/correo:/.test(almacenado));

  // 3. Al cerrar sesión y volver, no se listan perfiles; escribiendo el correo se entra y se descifra bien
  await p.evaluate(() => cerrarSesion()); await p.reload();
  const pantalla = await p.textContent('.acceso');
  ok('La pantalla de inicio no muestra los perfiles guardados', !(await p.$('.perfil-btn, .perfiles')) && !pantalla.includes('p•••@correo.cl') && !pantalla.includes('privado.total') && !pantalla.includes('Perfiles en este dispositivo'));
  await entrarCon(p, 'privado.total@correo.cl');
  await p.fill('#clave', 'Secreta2026x'); await p.click('#formEntrar button[type=submit]'); await p.waitForFunction(() => estado !== null); await p.click('.aviso-sesion #mSi');
  ok('Con la contraseña se recuperan los datos', await p.evaluate(() => estado.usuario.nombre === 'Valentina' && estado.rutinas.length === 1));

  // 4. Recuperar con el código mantiene los datos
  await p.evaluate(() => cerrarSesion()); await entrarCon(p, 'privado.total@correo.cl');
  await p.click('[data-action=olvide-clave]');
  await p.fill('#codigoRec', codigo); await p.fill('#clave', 'NuevaLlave77'); await p.fill('#clave2', 'NuevaLlave77');
  await p.click('#formRecuperar button[type=submit]'); await p.waitForSelector('#codigoMostrado');
  await p.click('[data-action=codigo-listo]'); await p.waitForFunction(() => estado !== null); await p.click('.aviso-sesion #mSi');
  ok('Con el código de recuperación también se recuperan los datos', await p.evaluate(() => estado.usuario.peso === 61.5));

  // 5. La CSP bloquea código inyectado
  await p.evaluate(() => { window.__inyectado = 0; const s = document.createElement('script'); s.textContent = 'window.__inyectado = 1'; document.body.appendChild(s);
    const d = document.createElement('div'); d.innerHTML = '<img src="x" onerror="window.__inyectado = 2">'; document.body.appendChild(d); });
  await p.waitForTimeout(400);
  ok('La CSP bloquea scripts y eventos inyectados', await p.evaluate(() => window.__inyectado === 0));
  ok('Las estadísticas de visitas no se cargan fuera del sitio publicado', await p.evaluate(() => !document.querySelector('script[src*="cloudflareinsights"]')));
  ok('La CSP solo autoriza el dominio de estadísticas de Cloudflare', await p.evaluate(() => { const c = document.querySelector('meta[http-equiv="Content-Security-Policy"]').content;
    return c.includes("connect-src 'self' https://cloudflareinsights.com;") && c.includes(' https://static.cloudflareinsights.com;'); }));
  const salida = await p.evaluate(async () => { try { await fetch('https://example.com/robar?d=1'); return 'enviado'; } catch (e) { return 'bloqueado'; } });
  ok('La CSP bloquea enviar datos a otros servidores', salida === 'bloqueado');

  // 6. La sesión queda abierta aunque se cierre la app, hasta tocar «Cerrar sesión»
  await p.reload(); await p.waitForFunction(() => estado !== null, null, { timeout: 8000 }).catch(() => {});
  ok('Al volver a abrir la app, la sesión sigue abierta (sin pedir contraseña)', await p.evaluate(() => estado !== null && !document.getElementById('acceso')));
  ok('Al reabrir no repite el aviso de seguridad', !(await p.$('.aviso-sesion')));
  ok('La llave recordada no se puede exportar ni leer', await p.evaluate(async () => {
    const db = await new Promise((r) => { const q = indexedDB.open('mirutina-sesion', 1); q.onsuccess = () => r(q.result); });
    const g = await new Promise((r) => { const q = db.transaction('sesion').objectStore('sesion').get('actual-navegador'); q.onsuccess = () => r(q.result); }); db.close();
    if (!g || !(g.llave instanceof CryptoKey) || g.llave.extractable) return false;
    try { await crypto.subtle.exportKey('raw', g.llave); return false; } catch (e) { return true; } }));
  ok('Lo guardado en el navegador sigue cifrado', await p.evaluate(() => { const t = Object.keys(localStorage).map((k) => localStorage.getItem(k)).join(' '); return !t.includes('privado.total') && !t.includes('SENTADILLA'); }));
  ok('Ya no se cierra sola por inactividad', await p.evaluate(() => typeof bloquearPorInactividad === 'undefined' && typeof INACTIVIDAD_MS === 'undefined'));
  const hoja = await p.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); return estado !== null; });
  ok('Pasar a segundo plano no cierra la sesión', hoja);

  // El navegador y la app instalada (mismo almacenamiento en Android) tienen cada uno su sesión
  const app = await p.context().newPage();
  await app.addInitScript(() => { const orig = window.matchMedia.bind(window); window.matchMedia = (q) => (/standalone/.test(q) ? { matches: true, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} } : orig(q)); });
  await app.goto(BASE + '/'); await app.waitForSelector('#vista > *'); await app.waitForTimeout(400);
  ok('La app instalada no hereda la sesión del navegador (pide su propia entrada)', await app.isVisible('#acceso') && await app.evaluate(() => estado === null));
  await entrarCon(app, 'privado.total@correo.cl'); await app.fill('#clave', 'NuevaLlave77'); await app.click('#formEntrar button[type=submit]');
  await app.waitForFunction(() => estado !== null); await app.locator('.aviso-sesion #mSi').click({ timeout: 3000 }).catch(() => {});

  // «Cerrar sesión» sí la cierra y olvida la llave
  await p.locator('[data-action=salir]').first().click(); await p.click('#mSi'); await p.waitForFunction(() => estado === null);
  await app.reload(); await app.waitForFunction(() => estado !== null, null, { timeout: 8000 }).catch(() => {});
  ok('Cerrar sesión en el navegador no cierra la app instalada', await app.evaluate(() => estado !== null && !document.getElementById('acceso')));
  await p.reload(); await p.waitForTimeout(500);
  ok('Tras «Cerrar sesión», al reabrir pide correo y contraseña', await p.isVisible('#acceso') && await p.evaluate(() => estado === null));
  ok('Al cerrar sesión se borra la llave recordada', await p.evaluate(async () => {
    const db = await new Promise((r) => { const q = indexedDB.open('mirutina-sesion', 1); q.onsuccess = () => r(q.result); });
    const g = await new Promise((r) => { const q = db.transaction('sesion').objectStore('sesion').get('actual-navegador'); q.onsuccess = () => r(q.result); }); db.close(); return g === undefined; }));

  await app.locator('[data-action=salir]').first().click(); await app.click('#mSi'); await app.waitForFunction(() => estado === null);
  await p.reload(); await p.waitForTimeout(300);
  ok('Y cerrar sesión en la app no cambia el navegador', await p.isVisible('#acceso'));
  // Sesión de una versión anterior (una sola para los dos): al abrir, cada uno queda con la suya
  await app.evaluate(async () => {
    const db = await new Promise((r) => { const q = indexedDB.open('mirutina-sesion', 1); q.onsuccess = () => r(q.result); });
    await new Promise((r) => { const tx = db.transaction('sesion', 'readwrite'); tx.objectStore('sesion').put({ id: 'x', llave: null, desde: 1 }, 'actual'); tx.oncomplete = r; }); db.close();
  });
  ok('Una sesión de la versión anterior se reparte entre navegador y app', await app.evaluate(async () => {
    await new Promise((r) => setTimeout(r, 50));
    const db = await new Promise((r) => { const q = indexedDB.open('mirutina-sesion', 1); q.onsuccess = () => r(q.result); });
    const leer = (k) => new Promise((r) => { const q = db.transaction('sesion').objectStore('sesion').get(k); q.onsuccess = () => r(q.result); });
    await Seguridad.restaurar();
    const [a, n, v] = [await leer('actual-app'), await leer('actual-navegador'), await leer('actual')]; db.close();
    return a && n && a.id === 'x' && n.id === 'x' && v === undefined;
  }));
  await app.evaluate(() => Seguridad.salir()); await app.close();
  await p.evaluate(async () => { await Seguridad.salir(); });

  // Aviso de seguridad al iniciar sesión
  await entrarCon(p, 'privado.total@correo.cl'); await p.fill('#clave', 'NuevaLlave77'); await p.click('#formEntrar button[type=submit]');

  await p.waitForSelector('.aviso-sesion');
  const textoAviso = await p.textContent('.aviso-sesion');
  ok('Al iniciar sesión muestra el aviso de seguridad', textoAviso.includes('Tu sesión queda abierta') && textoAviso.includes('bloqueo de pantalla') && textoAviso.includes('Cerrar sesión'));
  ok('El aviso deja el foco en «Entendido»', await p.evaluate(() => document.activeElement.id === 'mSi'));
  await p.screenshot({ path: FOTOS + '/70-aviso-sesion.png' });
  await p.keyboard.press('Enter');
  ok('«Entendido» cierra el aviso y deja la app lista', !(await p.$('.aviso-sesion')) && await p.evaluate(() => estado !== null));
  ok('Sin errores de JavaScript', !errores.length, errores.join(' | '));

  // 7. Migración de datos de la versión anterior (sin cifrar y con el correo a la vista)
  const vieja = await b.newContext(); const pv = await vieja.newPage();
  await pv.goto(BASE + '/'); await pv.waitForSelector('#vista > *');
  await pv.evaluate(async () => {
    const sal = crypto.getRandomValues(new Uint8Array(16));
    const k = await crypto.subtle.importKey('raw', new TextEncoder().encode('Antigua2026'), 'PBKDF2', false, ['deriveBits']);
    const h = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: 210000 }, k, 256));
    const b64 = (u) => btoa(String.fromCharCode(...u));
    localStorage.setItem('mirutina-credenciales', JSON.stringify({ 'correo:antiguo@correo.cl': { sal: b64(sal), hash: b64(h), fallidos: 0 } }));
    localStorage.setItem('mirutina-web-v3', JSON.stringify({ perfiles: { 'correo:antiguo@correo.cl': { tipo: 'correo', valor: 'antiguo@correo.cl', creado: '2026-11-01',
      consentimiento: { version: TERMINOS_VERSION, fecha: '2026-11-01', mayorDeEdad: true, datosSalud: true },
      datos: { usuario: { correo: 'antiguo@correo.cl', nombre: 'Rodrigo', peso: 80 }, rutinas: [{ nombre: 'PIERNA VIEJA', objetivo: 'X', ejercicios: [] }], historial: [] } } }, activo: null, ultimo: 'antiguo@correo.cl' }));
  });
  await pv.reload();
  await pv.fill('#acceso', 'antiguo@correo.cl'); await pv.click('#formAcceso button[type=submit]');
  await pv.waitForSelector('#formEntrar'); await pv.fill('#clave', 'Antigua2026'); await pv.click('#formEntrar button[type=submit]');
  await pv.waitForSelector('#codigoMostrado');
  ok('Perfil antiguo: al entrar recibe un código de recuperación nuevo', /^[A-Z2-9]{4}-/.test(await pv.textContent('#codigoMostrado')));
  await pv.click('[data-action=codigo-listo]'); await pv.waitForFunction(() => estado !== null); await pv.click('.aviso-sesion #mSi');
  await pv.evaluate(() => colaGuardado); // espera el primer guardado cifrado
  const despues = await pv.evaluate(() => Object.values(localStorage).join('\n'));
  ok('Perfil antiguo: sus datos se conservan', await pv.evaluate(() => estado.usuario.nombre === 'Rodrigo' && estado.rutinas[0].nombre === 'PIERNA VIEJA'));
  ok('Perfil antiguo: queda cifrado y sin el correo a la vista', !/antiguo@correo|Rodrigo|PIERNA VIEJA/.test(despues) && /mr1:/.test(despues), despues.length + ' caracteres');

  await b.close();
  console.log(r.join('\n'));
  return r.filter((x) => x.startsWith('FALLA')).length;
};
