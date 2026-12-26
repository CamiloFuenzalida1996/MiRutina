// Pruebas de publicación (Google Play y sitio web): páginas legales públicas, manifiesto, material de la ficha,
// cabeceras de seguridad, service worker y la migración de contraseñas a 600.000 vueltas de PBKDF2.
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const RAIZ = path.join(__dirname, '..');

module.exports = async (BASE) => {
  const r = [];
  const ok = (n, c, d) => r.push((c ? 'OK    ' : 'FALLA ') + n + (d !== undefined ? '  [' + d + ']' : ''));
  const leer = (f) => fs.readFileSync(path.join(RAIZ, f), 'utf8');

  // 0. Archivos internos y cabeceras
  const redir = fs.existsSync(path.join(RAIZ, '_redirects')) ? leer('_redirects') : '';
  ok('Los archivos internos (pruebas, herramientas, package.json, README) no se publican', ['/pruebas/*', '/herramientas/*', '/package.json', '/package-lock.json', '/README.md', '/.gitignore'].every((x) => new RegExp('^' + x.replace(/[.*]/g, '\\$&') + ' / 301$', 'm').test(redir)));
  ok('Ninguna regla de _redirects reenvía a otro sitio', !/https?:\/\//.test(redir.replace(/^#.*$/gm, '')));
  const cab = leer('_headers');
  ok('Las páginas no permiten lecturas desde otros sitios (sin Access-Control-Allow-Origin: *)', /\/\*\n[\s\S]*?  ! Access-Control-Allow-Origin/.test(cab));
  const servidor = leer('functions/api/[[ruta]].js');
  ok('Las respuestas de la API llevan cabeceras de seguridad', ["default-src 'none'; frame-ancestors 'none'", 'X-Frame-Options', 'Strict-Transport-Security', 'no-store', 'nosniff'].every((t) => servidor.includes(t)));

  // 1. Páginas legales públicas
  const { salidas } = require('../herramientas/generar-legales.js');
  for (const [nombre, contenido] of Object.entries(salidas)) {
    ok(nombre + ' está al día (si falla: npm run legales)', fs.existsSync(path.join(RAIZ, nombre)) && leer(nombre) === contenido);
    ok(nombre + ' no ejecuta scripts ni carga nada externo', !/<script|https?:\/\//i.test(contenido));
  }
  ok('La política pública cubre la app de Android y la eliminación de datos', /Google Play/.test(salidas['privacidad.html']) && /eliminar-datos\.html/.test(salidas['privacidad.html']));
  ok('La página de eliminación explica los pasos, qué se borra y qué se conserva', ['Eliminar mi perfil', 'Qué datos se eliminan', 'Qué datos se conservan'].every((t) => salidas['eliminar-datos.html'].includes(t)));

  // 2. Manifiesto y material de la ficha
  const m = JSON.parse(leer('manifest.webmanifest'));
  const png = (f) => { const b = fs.readFileSync(path.join(RAIZ, f)); return b.readUInt32BE(16) + 'x' + b.readUInt32BE(20); };
  ok('Manifiesto: nombre, pantalla completa, colores e inicio', m.name === 'Mi Rutina' && m.display === 'standalone' && m.start_url && m.theme_color && m.background_color);
  ok('Manifiesto: íconos 192, 512 y adaptable con su tamaño real', m.icons.every((i) => png(i.src) === i.sizes) && m.icons.some((i) => i.purpose === 'maskable') && m.icons.some((i) => i.sizes === '512x512'));
  ok('Manifiesto: capturas de 1080x1920', m.screenshots.length >= 2 && m.screenshots.every((s) => png(s.src) === '1080x1920'));
  ok('Ficha de Play: gráfico de funciones 1024x500 e ícono 512x512', png('tienda/grafico-funciones.png') === '1024x500' && png('tienda/icono-512.png') === '512x512');

  // 3. Cabeceras y service worker
  const h = leer('_headers');
  ok('Cabeceras: HSTS de 2 años con subdominios', /Strict-Transport-Security: max-age=63072000; includeSubDomains/.test(h));
  ok('Cabeceras: aislamiento de origen y de recursos', /Cross-Origin-Opener-Policy: same-origin/.test(h) && /Cross-Origin-Resource-Policy: same-origin/.test(h) && /X-Permitted-Cross-Domain-Policies: none/.test(h));
  ok('CSP: fuerza HTTPS y prohíbe marcos, formularios externos y <base>', ['upgrade-insecure-requests', "frame-ancestors 'none'", "form-action 'none'", "base-uri 'none'", "object-src 'none'"].every((d) => h.includes(d)));
  ok('El vínculo con Android se sirve como JSON', /\/\.well-known\/assetlinks\.json\n  Content-Type: application\/json/.test(h));
  const enlace = path.join(RAIZ, '.well-known', 'assetlinks.json');
  if (fs.existsSync(enlace)) {
    const a = JSON.parse(fs.readFileSync(enlace, 'utf8'));
    ok('assetlinks.json es válido', Array.isArray(a) && a.every((x) => x.target.package_name && x.target.sha256_cert_fingerprints.every((f) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(f))));
  }

  const b = await chromium.launch(); const errores = [];
  const ctx = await b.newContext({ viewport: { width: 400, height: 800 } }); const p = await ctx.newPage();
  p.on('pageerror', (e) => errores.push(e.message));

  // 4. Las páginas legales se ven y no rompen la copia sin conexión de la app
  await p.goto(BASE + '/'); await p.waitForSelector('#vista > *');
  await p.evaluate(() => navigator.serviceWorker.ready); await p.reload(); await p.waitForSelector('#vista > *');
  await p.goto(BASE + '/privacidad.html');
  ok('La política de privacidad abre como página propia', (await p.textContent('h1')).includes('Política de privacidad') && await p.isVisible('nav a[href="eliminar-datos.html"]'));
  ok('En celular no hay desplazamiento horizontal', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await p.goto(BASE + '/eliminar-datos.html');
  ok('La página «Eliminar mis datos» abre', (await p.textContent('h1')).includes('Eliminar mis datos'));
  await p.goto(BASE + '/ver/'); await p.waitForFunction(() => /incompleto/i.test(document.querySelector('h1')?.textContent));
  ok('La página de los enlaces abre y pide la versión actual de sus archivos', await p.evaluate((v) => [...document.querySelectorAll('link[rel=stylesheet],script')].every((x) => (x.href || x.src).endsWith('?v=' + v)), JSON.parse(leer('package.json')).version));
  await ctx.setOffline(true);
  await p.goto(BASE + '/'); await p.waitForSelector('#vista > *');
  ok('Sin conexión la app sigue abriendo (ni una página legal ni un enlace reemplazaron su copia)', await p.isVisible('#acceso'));
  await ctx.setOffline(false);

  // 5. Contraseña creada con 210.000 vueltas: al entrar sube a 600.000 y el código de recuperación sigue sirviendo
  await p.goto(BASE + '/'); await p.waitForSelector('#vista > *');
  await p.fill('#acceso', 'vueltas@correo.cl'); await p.click('#formAcceso button[type=submit]');
  await p.fill('#clave', 'Pesas2026Iter'); await p.fill('#clave2', 'Pesas2026Iter');
  for (const c of ['#cEdad', '#cTerminos', '#cSalud']) await p.check(c);
  await p.click('#formCrear button[type=submit]'); await p.waitForSelector('#codigoMostrado');
  const codigo = (await p.textContent('#codigoMostrado')).trim();
  await p.click('[data-action=codigo-listo]'); await p.locator('.aviso-sesion #mSi').click({ timeout: 4000 }).catch(() => {});
  await p.click('[data-tour=saltar]');
  await p.evaluate(() => { estado.usuario.nombre = 'Iteraciones'; return guardar(); });
  ok('Los perfiles nuevos usan 600.000 vueltas', await p.evaluate(() => { const c = Object.values(JSON.parse(localStorage.getItem('mirutina-credenciales')))[0]; return c.it === 600000 && c.itCod === 600000; }));
  await p.evaluate(() => cerrarSesion());
  // Rehace las credenciales tal como las dejaba la versión anterior (210.000 vueltas, sin itCod)
  await p.evaluate(async ({ clave, codigo }) => {
    const t = (s) => new TextEncoder().encode(s), b64 = (u) => btoa(String.fromCharCode(...u)), de = (s) => Uint8Array.from(atob(s), (x) => x.charCodeAt(0));
    const deriva = async (txt, sal, it) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: it }, await crypto.subtle.importKey('raw', t(txt), 'PBKDF2', false, ['deriveBits']), 256));
    const hmac = async (k, e) => new Uint8Array(await crypto.subtle.sign('HMAC', await crypto.subtle.importKey('raw', k, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), t(e)));
    const aes = async (h, u) => crypto.subtle.importKey('raw', await hmac(h, 'mirutina-llave'), 'AES-GCM', false, u);
    const todas = JSON.parse(localStorage.getItem('mirutina-credenciales')), c = Object.values(todas)[0];
    const [iv, ct] = c.llaveClave.split(':');
    const llave = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: de(iv) }, await aes(await deriva(clave, de(c.sal), 600000), ['decrypt']), de(ct)));
    const envuelve = async (h) => { const v = crypto.getRandomValues(new Uint8Array(12)); return b64(v) + ':' + b64(new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: v }, await aes(h, ['encrypt']), llave))); };
    const h1 = await deriva(clave, de(c.sal), 210000), h2 = await deriva(codigo.replace(/[^A-Z0-9]/g, ''), de(c.salCod), 210000);
    Object.assign(c, { it: 210000, hash: b64(await hmac(h1, 'mirutina-verificar')), llaveClave: await envuelve(h1), hashCod: b64(await hmac(h2, 'mirutina-verificar')), llaveCodigo: await envuelve(h2) });
    delete c.itCod; localStorage.setItem('mirutina-credenciales', JSON.stringify(todas));
  }, { clave: 'Pesas2026Iter', codigo });
  await p.reload(); await p.waitForSelector('#vista > *');
  await p.fill('#acceso', 'vueltas@correo.cl'); await p.click('#formAcceso button[type=submit]');
  await p.waitForSelector('#formEntrar'); await p.fill('#clave', 'Pesas2026Iter'); await p.click('#formEntrar button[type=submit]');
  await p.waitForFunction(() => estado !== null); await p.locator('.aviso-sesion #mSi').click({ timeout: 4000 }).catch(() => {});
  ok('Perfil de 210.000 vueltas: entra y conserva sus datos', await p.evaluate(() => estado.usuario.nombre === 'Iteraciones'));
  ok('Al entrar, la contraseña pasa a 600.000 vueltas y el código conserva las suyas', await p.evaluate(() => { const c = Object.values(JSON.parse(localStorage.getItem('mirutina-credenciales')))[0]; return c.it === 600000 && c.itCod === 210000; }));
  await p.evaluate(() => cerrarSesion());
  await p.fill('#acceso', 'vueltas@correo.cl'); await p.click('#formAcceso button[type=submit]'); await p.waitForSelector('#formEntrar');
  await p.click('[data-action=olvide-clave]');
  await p.fill('#codigoRec', codigo); await p.fill('#clave', 'OtraLlave2026'); await p.fill('#clave2', 'OtraLlave2026');
  await p.click('#formRecuperar button[type=submit]'); await p.waitForSelector('#codigoMostrado');
  await p.click('[data-action=codigo-listo]'); await p.waitForFunction(() => estado !== null);
  ok('El código de recuperación antiguo sigue abriendo los datos', await p.evaluate(() => estado.usuario.nombre === 'Iteraciones'));
  ok('Tras recuperar, todo queda en 600.000 vueltas', await p.evaluate(() => { const c = Object.values(JSON.parse(localStorage.getItem('mirutina-credenciales')))[0]; return c.it === 600000 && c.itCod === 600000; }));
  ok('Sin errores de JavaScript', !errores.length, errores.join(' | '));

  await b.close();
  console.log(r.join('\n'));
  return r.filter((x) => x.startsWith('FALLA')).length;
};
