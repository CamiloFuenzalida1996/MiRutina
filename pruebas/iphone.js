// iPhone: instalación guiada desde Safari (y otros navegadores o apps), pantallas de iPhone sin desbordes y uso completo.
// Se emula el iPhone (agente de usuario, pantalla y toque) sobre Chromium: el motor WebKit no está disponible aquí.
const { chromium, devices } = require('playwright');

module.exports = async (BASE, FOTOS) => {
  const r = [];
  const ok = (n, c, d) => r.push((c ? 'OK    ' : 'FALLA ') + n + (d !== undefined ? '  [' + d + ']' : ''));
  const b = await chromium.launch(); const errores = [];
  const UA_SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
  const pagina = async (opc = {}) => {
    const ctx = await b.newContext({ ...devices['iPhone 13'], userAgent: opc.ua || UA_SAFARI, ...(opc.vista ? { viewport: opc.vista } : {}) });
    if (opc.instalada) await ctx.addInitScript(() => Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true }));
    const p = await ctx.newPage(); p.on('pageerror', (e) => errores.push(e.message));
    await p.goto(BASE + '/'); await p.waitForSelector('#vista > *'); return p;
  };
  const sinDesborde = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  const entrar = async (p, correo) => {
    await p.fill('#acceso', correo); await p.click('#formAcceso button[type=submit]');
    await p.fill('#clave', 'Gimnasio2026Qrs'); await p.fill('#clave2', 'Gimnasio2026Qrs');
    for (const c of ['#cEdad', '#cTerminos', '#cSalud']) await p.check(c);
    await p.click('#formCrear button[type=submit]'); await p.waitForSelector('#codigoMostrado');
    await p.click('[data-action=codigo-listo]'); await p.locator('.aviso-sesion #mSi').click({ timeout: 4000 }).catch(() => {});
    await p.locator('[data-tour=saltar]').click({ timeout: 4000 }).catch(() => {});
  };

  // --- Safari en iPhone
  let p = await pagina();
  ok('En la portada de iPhone se ofrece instalar en iPhone (no Android)', await p.evaluate(() => /Instala Mi Rutina en tu iPhone/.test(document.body.innerText) && !/para Android/.test(document.body.innerText)));
  ok('La portada en iPhone no desborda', await sinDesborde(p));
  await p.screenshot({ path: FOTOS + '/iphone-1-portada.png' });
  await entrar(p, 'manzana@correo.cl');
  ok('Al entrar, la tarjeta de Inicio tiene el botón Instalar en iPhone', await p.locator('.card.instalar [data-action=instalar-app]').first().textContent().then((x) => /Instalar en iPhone/.test(x)));
  await p.click('.card.instalar [data-action=instalar-app]'); await p.waitForSelector('#instTit');
  const pasos = await p.textContent('#capaModal');
  ok('Los pasos son los de iPhone: Compartir → Agregar a pantalla de inicio → Agregar', /Compartir/.test(pasos) && /Agregar a pantalla de inicio/.test(pasos) && /Agregar<\/b>|Agregar\./.test(await p.innerHTML('#capaModal')) && !/Chrome/.test(pasos));
  ok('Avisa que Safari y la app instalada guardan los datos por separado (respaldo)', /respaldo/.test(pasos));
  await p.screenshot({ path: FOTOS + '/iphone-2-pasos.png' });
  await p.click('#mCerrar');
  ok('El botón Descargar de arriba también abre los pasos de iPhone', await (async () => {
    const d = p.locator('#descargaMovil'); if (!(await d.isVisible())) return false;
    await d.click(); await p.waitForSelector('#instTit'); const t = await p.textContent('#instTit'); await p.click('#mCerrar'); return /iPhone/.test(t);
  })());

  // --- Uso completo en iPhone: registrar, terminar, historial y editar
  await p.evaluate(() => { location.hash = 'entrenar'; render(); }); await p.click('#formInicioSesion button[type=submit]'); await p.waitForSelector('#formEjercicio');
  await p.fill('#libreGrupo', 'Pecho'); await p.fill('#libreNombre', 'Press banca'); await p.fill('#pesoUnico', '47,5');
  for (const i of [0, 1, 2]) await p.locator('[data-reps]').nth(i).fill('10');
  await p.click('#formEjercicio button[type=submit]'); await p.waitForFunction(() => estado.borrador && estado.borrador.registros.length === 1);
  ok('Acepta kilos con coma decimal (teclado del iPhone en español)', await p.evaluate(() => estado.borrador.registros[0].pesos === '47.5,47.5,47.5'));
  ok('Entrenar en iPhone no desborda', await sinDesborde(p));
  await p.click('[data-action=finalizar]'); await p.click('#mSi'); await p.waitForFunction(() => location.hash === '#historial'); await p.waitForSelector('.sesion-detalle');
  ok('Historial en iPhone no desborda', await sinDesborde(p));
  await p.click('.sesion-fila [data-action=editar-sesion]'); await p.waitForSelector('#formFechaSesion');
  ok('La fecha del historial se puede editar en iPhone', await p.evaluate(() => document.querySelector('#edFecha').type === 'date' && document.querySelector('#edFecha').getBoundingClientRect().height >= 40));
  await p.screenshot({ path: FOTOS + '/iphone-3-historial.png' });
  for (const s of ['inicio', 'rutinas', 'mejoras', 'perfil']) { await p.evaluate((x) => { location.hash = x; render(); }, s); await p.waitForTimeout(150); ok('Sección ' + s + ' sin desbordes en iPhone', await sinDesborde(p)); }
  ok('Los respaldos se pueden crear en iPhone (cifrado del navegador)', await p.evaluate(async () => { const t = await Respaldo.crear('Gimnasio2026Qrs', estado); return JSON.parse(t).tipo === 'respaldo'; }));
  await p.context().close();

  // --- Ya instalada en la pantalla de inicio: no vuelve a ofrecer instalar
  p = await pagina({ instalada: true });
  ok('Instalada en el iPhone no muestra la invitación a instalar', await p.evaluate(() => !document.querySelector('.card.instalar') && document.querySelector('#descargaMovil').hidden));
  await p.context().close();

  // --- Abierta desde Instagram o WhatsApp
  p = await pagina({ ua: UA_SAFARI.replace('Safari/604.1', 'Instagram 312.0.0.0 (iPhone14,5)') });
  await p.click('.card.instalar [data-action=instalar-app]'); await p.waitForSelector('#instTit');
  ok('Desde otra app pide abrir el enlace en Safari y ofrece copiarlo', await p.evaluate(() => /dentro de otra app/.test(document.querySelector('#capaModal').innerText) && !!document.querySelector('#capaModal [data-action=copiar-enlace]')));
  await p.context().close();

  // --- Chrome en iPhone
  p = await pagina({ ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1' });
  await p.click('.card.instalar [data-action=instalar-app]'); await p.waitForSelector('#instTit');
  ok('En Chrome de iPhone explica dónde está Compartir y sugiere Safari', /Chrome/.test(await p.textContent('#capaModal')) && /Safari/.test(await p.textContent('#capaModal')));
  await p.context().close();

  // --- iPhone pequeño (SE) e iPhone grande (Pro Max)
  for (const [n, vista] of [['iPhone SE', { width: 375, height: 667 }], ['iPhone Pro Max', { width: 430, height: 932 }]]) {
    p = await pagina({ vista }); ok('Portada sin desbordes en ' + n, await sinDesborde(p)); await p.context().close();
  }

  // --- Computador: el enlace sirve para Android y para iPhone
  const pc = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  await pc.goto(BASE + '/'); await pc.waitForSelector('#vista > *');
  ok('En el computador explica cómo abrirla en Android y en iPhone', await pc.evaluate(() => { const t = document.querySelector('.card.instalar'); return !!t && /Android/.test(t.innerText) && /iPhone/.test(t.innerText); }));

  // --- Estilos propios de Safari en iPhone
  ok('Los campos usan letra de 16px en iPhone (Safari no hace zoom al escribir)', await pc.evaluate(() => [...document.styleSheets].some((s) => { try { return [...s.cssRules].some((x) => x.conditionText && /-webkit-touch-callout/.test(x.conditionText) && /font-size: 16px/.test(x.cssText)); } catch (e) { return false; } })));
  ok('El contenido respeta la muesca y la barra de estado (área segura superior)', await pc.evaluate(() => [...document.styleSheets].some((s) => { try { return [...s.cssRules].some((x) => /safe-area-inset-top/.test(x.cssText) && /main/.test(x.cssText)); } catch (e) { return false; } })));
  ok('Tiene ícono y título para la pantalla de inicio del iPhone', await pc.evaluate(() => !!document.querySelector('link[rel=apple-touch-icon]') && document.querySelector('meta[name=apple-mobile-web-app-title]').content === 'Mi Rutina'));
  ok('Sin errores de JavaScript', !errores.length, errores.join(' | '));
  await b.close();
  console.log(r.join('\n'));
  return r.filter((x) => x.startsWith('FALLA')).length;
};
