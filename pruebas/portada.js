// Pruebas de la portada: presentación, tutorial interactivo con emojis, Bootstrap local y diseño en celular.
const { chromium, devices } = require('playwright');

module.exports = async (BASE, FOTOS) => {
  const r = [];
  const ok = (n, c, d) => r.push((c ? 'OK    ' : 'FALLA ') + n + (d !== undefined ? '  [' + d + ']' : ''));
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1366, height: 860 } });
  const p = await ctx.newPage(); const errores = [];
  p.on('pageerror', (e) => errores.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errores.push(m.text()); });
  await p.goto(BASE + '/'); await p.waitForSelector('#vista > *');

  ok('La portada presenta la app con el lema nuevo', (await p.textContent('#tituloPortada')).trim() === 'Nunca es tarde para comenzar a entrenar. ¡Tú puedes!');
  ok('El lema antiguo ya no aparece', !(await p.content()).includes('nuevo entrenamiento'));
  ok('La presentación habla de autonomía y de Mi Coach', await p.evaluate(() => { const t = document.querySelector('.bajada').textContent; return t.includes('total autonomía') && t.includes('Mi Coach') && !t.includes('libreta'); }));
  ok('El formulario de acceso está junto a la presentación', await p.isVisible('#formAcceso'));
  ok('Solo se ofrece la descarga para Android (no hay versión para Windows)', await p.locator('a[href*="Windows"], a[href$=".zip"]').count() === 0 && (await p.textContent('body')).includes('Android'));
  ok('Bootstrap (local) aplica la rejilla', await p.evaluate(() => getComputedStyle(document.querySelector('.portada .row')).display === 'flex'));
  ok('Bootstrap no altera los botones de la app', await p.evaluate(() => getComputedStyle(document.querySelector('#formAcceso .primario')).backgroundColor === 'rgb(255, 212, 0)'));

  // Tutorial: clic en un emoji, botones y teclado
  await p.fill('#acceso', 'escribiendo@correo.cl');
  await p.click('#pasoTab3');
  ok('Tocar un emoji muestra su paso', (await p.textContent('#panelPaso')).includes('Revisa tu historial') && await p.getAttribute('#pasoTab3', 'aria-selected') === 'true');
  ok('La barra de avance se mueve', await p.getAttribute('#tutorialProgreso', 'aria-valuenow') === '4');
  await p.click('[data-action=tutorial-siguiente]');
  ok('«Siguiente» avanza al último paso', (await p.textContent('#panelPaso')).includes('Aplica las mejoras') && await p.isVisible('[data-action=tutorial-fin]'));
  await p.focus('#pasoTab4'); await p.keyboard.press('ArrowLeft'); await p.keyboard.press('ArrowLeft');
  ok('Las flechas del teclado recorren los pasos', await p.getAttribute('#pasoTab2', 'aria-selected') === 'true' && await p.evaluate(() => document.activeElement.id) === 'pasoTab2');
  ok('Los pasos vistos quedan marcados', await p.evaluate(() => document.querySelectorAll('.paso-tab.visto').length) >= 4);
  ok('Usar el tutorial no borra lo que escribiste en el acceso', await p.inputValue('#acceso') === 'escribiendo@correo.cl');

  // Tarjetas y energía
  await p.click('.funcion[data-k="1"]');
  ok('Las tarjetas se abren para saber más', await p.getAttribute('.funcion[data-k="1"]', 'aria-expanded') === 'true' && await p.isVisible('.funcion[data-k="1"] .extra'));
  await p.click('[data-action=energia][data-k="3"]');
  ok('Elegir tu energía muestra un consejo', (await p.textContent('#respuestaEnergia')).length > 20);

  // Terminar el tutorial lleva al formulario
  await p.click('#pasoTab4'); await p.click('[data-action=tutorial-fin]'); await p.waitForTimeout(300);
  ok('Terminar el tutorial celebra y lleva al acceso', await p.evaluate(() => document.activeElement.id === 'acceso') && await p.evaluate(() => !!document.querySelector('.confeti')));
  await p.screenshot({ path: FOTOS + '/40-portada-escritorio.png', fullPage: true });
  ok('Sin errores de JavaScript ni bloqueos de la CSP', errores.length === 0, errores.join(' | '));

  // Celular
  const cel = await b.newContext({ ...devices['Pixel 7'] }); const m = await cel.newPage(); await m.goto(BASE + '/'); await m.waitForSelector('#vista > *');
  ok('Celular: nada se sale de la pantalla', await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  ok('Celular: el acceso aparece antes del tutorial', await m.evaluate(() => document.querySelector('#formAcceso').getBoundingClientRect().top < document.querySelector('#tutorial').getBoundingClientRect().top));
  await m.click('#pasoTab2');
  ok('Celular: los emojis del tutorial responden al toque', (await m.textContent('#panelPaso')).includes('Entrena y anota'));
  await m.screenshot({ path: FOTOS + '/41-portada-celular.png', fullPage: true });

  // Al entrar a un perfil la portada no estorba
  await p.fill('#acceso', 'nuevo@correo.cl'); await p.click('#formAcceso button[type=submit]');
  ok('Después de «Continuar» se muestra solo el paso de contraseña', await p.isVisible('#formCrear') && !(await p.$('.portada')));

  await b.close();
  r.forEach((x) => console.log(x));
  return r.filter((x) => x.startsWith('FALLA')).length;
};
