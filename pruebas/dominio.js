// Dominio propio mirutinaapp.cl: la dirección antigua manda a la nueva a quien no tiene datos,
// avisa a quien sí tiene datos (para llevarlos con su respaldo) y www lleva al dominio sin www.
// Las tres direcciones se simulan sirviendo los archivos locales (sin salir a internet).
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const RAIZ = path.join(__dirname, '..');
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.webmanifest': 'application/manifest+json', '.png': 'image/png',
  '.woff2': 'font/woff2', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json' };

module.exports = async (_BASE, FOTOS) => {
  const r = [];
  const ok = (n, c, d) => r.push((c ? 'OK    ' : 'FALLA ') + n + (d !== undefined ? '  [' + d + ']' : ''));
  const b = await chromium.launch(); const errores = [];
  const contexto = async () => {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
    await ctx.route(/^https:\/\/(mirutina-at5\.pages\.dev|mirutinaapp\.cl|www\.mirutinaapp\.cl)\//, (rt) => {
      const u = new URL(rt.request().url());
      if (u.pathname.startsWith('/api/')) return rt.fulfill({ status: 200, contentType: 'application/json', body: '{"plus":false}' });
      let ruta = u.pathname.endsWith('/') ? u.pathname + 'index.html' : u.pathname;
      const archivo = path.join(RAIZ, path.normalize(ruta));
      if (!archivo.startsWith(RAIZ) || !fs.existsSync(archivo)) return rt.fulfill({ status: 404, body: '' });
      rt.fulfill({ status: 200, contentType: TIPOS[path.extname(archivo)] || 'application/octet-stream', body: fs.readFileSync(archivo) });
    });
    await ctx.route(/cloudflareinsights\.com/, (rt) => rt.fulfill({ status: 204, body: '' }));
    return ctx;
  };

  // 1) Visita nueva a la dirección antigua: se va directo al dominio propio (con su sección)
  let ctx = await contexto(), p = await ctx.newPage(); p.on('pageerror', (e) => errores.push(e.message));
  await p.goto('https://mirutina-at5.pages.dev/#rutinas'); await p.waitForURL(/^https:\/\/mirutinaapp\.cl\//); await p.waitForSelector('#vista > *');
  ok('Sin datos guardados, la dirección antigua lleva a mirutinaapp.cl', p.url().startsWith('https://mirutinaapp.cl/') && p.url().endsWith('#rutinas'), p.url());
  ok('En mirutinaapp.cl no aparece el aviso de mudanza', await p.evaluate(() => !document.querySelector('.aviso-mudanza')));
  ok('En mirutinaapp.cl la app no carga una segunda etiqueta de estadísticas (la pone Cloudflare)', await p.evaluate(() => !document.querySelector('script[src*="cloudflareinsights"]')));
  await ctx.close();

  // 2) www lleva al dominio sin www
  ctx = await contexto(); p = await ctx.newPage(); p.on('pageerror', (e) => errores.push(e.message));
  await p.goto('https://www.mirutinaapp.cl/'); await p.waitForURL(/^https:\/\/mirutinaapp\.cl\//);
  ok('www.mirutinaapp.cl lleva a mirutinaapp.cl', p.url() === 'https://mirutinaapp.cl/', p.url());
  await ctx.close();

  // 3) Quien ya tiene datos en la dirección antigua se queda ahí y ve cómo llevarlos
  ctx = await contexto();
  await ctx.addInitScript(() => {
    if (location.hostname === 'mirutina-at5.pages.dev' && !localStorage.getItem('mirutina-web-v3'))
      localStorage.setItem('mirutina-web-v3', JSON.stringify({ perfiles: { 'h:x': { tipo: 'correo', mascara: 'u***@correo.cl', creado: '2026-11-01' } } }));
  });
  p = await ctx.newPage(); p.on('pageerror', (e) => errores.push(e.message));
  await p.goto('https://mirutina-at5.pages.dev/'); await p.waitForSelector('#vista > *'); await p.waitForTimeout(500);
  ok('Con datos guardados, la dirección antigua no redirige (no se pierden los datos)', p.url().startsWith('https://mirutina-at5.pages.dev/'), p.url());
  const aviso = await p.locator('.aviso-mudanza').innerText().catch(() => '');
  ok('Muestra el aviso con los pasos: respaldo → mirutinaapp.cl → restaurar', /mirutinaapp\.cl/.test(aviso) && /respaldo/i.test(aviso) && /restaura/i.test(aviso), aviso.slice(0, 120));
  ok('En celular el aviso no desborda', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await p.screenshot({ path: FOTOS + '/dominio-aviso.png' });
  await Promise.all([p.waitForURL(/^https:\/\/mirutinaapp\.cl\//), p.click('[data-action=mudanza-abrir]')]);
  ok('El botón del aviso abre mirutinaapp.cl', p.url() === 'https://mirutinaapp.cl/');
  await ctx.close();

  ok('Sin errores de JavaScript', !errores.length, errores.join(' | '));
  await b.close();
  console.log(r.join('\n'));
  return r.filter((x) => x.startsWith('FALLA')).length;
};
