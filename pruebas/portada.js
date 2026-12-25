// Pruebas de la portada: presentación, tutorial interactivo, íconos propios (sin emoticones), Bootstrap local y diseño en celular.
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

  ok('La portada presenta la app con el lema nuevo', (await p.textContent('#tituloPortada')).trim() === 'Nunca es tarde para comenzar a entrenar. ¡No te rindas!');
  ok('Los lemas antiguos ya no aparecen en ningún archivo', !/nuevo entrenamiento|t[uú] puedes/i.test(['index.html', 'manifest.webmanifest'].map((f) => require('fs').readFileSync(require('path').join(__dirname, '..', f), 'utf8')).join('')));
  ok('Presenta las funciones actuales', await p.evaluate(() => { const t = document.querySelector('.portada').textContent; return ['temporizador', 'racha', 'récords', '1RM', 'historias', 'Mi Coach', 'Claude', 'Peso corporal', 'Recordatorio', 'PDF y Excel'].every((x) => t.includes(x)); }));
  ok('Ya no dice que los datos no pasan por un servidor', !(await p.content()).includes('no en un servidor'));
  ok('Muestra el precio y la prueba de Plus según la app', await p.evaluate(() => { const t = document.querySelector('#masPlus').textContent; return t.includes(Plus.precioTexto('mensual')) && t.includes(Plus.precioTexto('anual')) && t.includes(Plus.DIAS_PRUEBA + ' días gratis'); }));
  // Identidad: íconos propios, sin emoticones
  const fs = require('fs'), path = require('path'), EMO = /[\u{1F000}-\u{1FAFF}\u2600-\u26FF\u2705\u274C\u23E9-\u23FA\u2B50\u231A\u231B\uFE0F]/u;
  const conEmo = ['index.html', 'manifest.webmanifest', 'privacidad.html', 'terminos.html', 'eliminar-datos.html', 'sw.js', 'functions/api/[[ruta]].js'].filter((f) => EMO.test(fs.readFileSync(path.join(__dirname, '..', f), 'utf8')));
  ok('No queda ningún emoticón en la app', !conEmo.length, conEmo.join(', '));
  ok('Todos los íconos que se piden existen', await p.evaluate(() => !/undefined/.test(document.querySelector('.portada').innerHTML) && Object.keys(IC_FIERRO).every((k) => FIERRO[IC_FIERRO[k]]) && SECCIONES.every(([k]) => FIERRO[NAV[k]])));
  ok('La barra se carga con los discos exactos en todo el rango', await p.evaluate(() => { for (let k = 20; k <= 200; k += 2.5) { const s = discosPorLado(k).reduce((a, d) => a + d[0], 0); if (Math.abs(20 + 2 * s - k) > 1e-9) return false; } return true; }));
  // Juego del 1RM
  await p.fill('#juegoKg', '52.5'); await p.fill('#juegoReps', '12');
  ok('El juego calcula el 1RM con la fórmula de los récords', await p.evaluate(() => /73,5 kg/.test(document.querySelector('#juegoRes').textContent) && document.querySelector('#juegoKgTxt').textContent === '52,5 kg'), await p.textContent('#juegoRes b'));
  ok('Dibuja la barra con los discos y lo explica', /Barra de 20 kg y, por lado: 15 \+ 1,25 kg/.test(await p.textContent('#juegoRes')) && await p.locator('#juegoRes .carga rect').count() === 4);
  await p.fill('#juegoReps', '1');
  ok('Con una repetición dice que ese es tu máximo', /Tu máximo es52,5 kg/.test(await p.textContent('#juegoRes')));
  ok('El juego cubre todo el rango sin errores', await p.evaluate(() => { const k = document.querySelector('#juegoKg'), n = document.querySelector('#juegoReps'); return [[5, 1], [5, 12], [200, 1], [200, 12]].every(([a, b]) => { k.value = a; n.value = b; Portada.juego(); return /kg/.test(document.querySelector('#juegoRes b').textContent); }); }));
  await p.fill('#juegoKg', '12.5'); ok('Bajo 20 kg dibuja una mancuerna', /Una mancuerna de 12,5 kg/.test(await p.textContent('#juegoRes')));
  await p.fill('#juegoKg', '80'); await p.fill('#juegoReps', '8');
  // Preguntas frecuentes
  await p.click('.preguntas summary >> nth=0');
  ok('Las preguntas frecuentes se abren', await p.isVisible('.preguntas details[open] p') && await p.locator('.preguntas details').count() === 5);
  ok('La presentación habla de autonomía y de Mi Coach', await p.evaluate(() => { const t = document.querySelector('.bajada').textContent; return t.includes('total autonomía') && t.includes('Mi Coach') && !t.includes('libreta'); }));
  ok('El formulario de acceso está junto a la presentación', await p.isVisible('#formAcceso'));
  ok('Solo se ofrece la descarga para Android (no hay versión para Windows)', await p.locator('a[href*="Windows"], a[href$=".zip"]').count() === 0 && (await p.textContent('body')).includes('Android'));
  ok('Bootstrap (local) aplica la rejilla', await p.evaluate(() => getComputedStyle(document.querySelector('.portada .row')).display === 'flex'));
  ok('Bootstrap no altera los botones de la app', await p.evaluate(() => getComputedStyle(document.querySelector('#formAcceso .primario')).backgroundColor === 'rgb(255, 212, 0)'));

  // Tutorial: clic en un paso, botones y teclado
  await p.fill('#acceso', 'escribiendo@correo.cl');
  await p.click('#pasoTab3');
  ok('Tocar un paso lo muestra', (await p.textContent('#panelPaso')).includes('Mira cómo avanzas') && await p.getAttribute('#pasoTab3', 'aria-selected') === 'true');
  ok('La barra de avance se mueve', await p.getAttribute('#tutorialProgreso', 'aria-valuenow') === '4');
  await p.click('[data-action=tutorial-siguiente]');
  ok('«Siguiente» avanza al último paso', (await p.textContent('#panelPaso')).includes('Da el siguiente paso') && await p.isVisible('[data-action=tutorial-fin]'));
  await p.focus('#pasoTab4'); await p.keyboard.press('ArrowLeft'); await p.keyboard.press('ArrowLeft');
  ok('Las flechas del teclado recorren los pasos', await p.getAttribute('#pasoTab2', 'aria-selected') === 'true' && await p.evaluate(() => document.activeElement.id) === 'pasoTab2');
  ok('Los pasos vistos quedan marcados', await p.evaluate(() => document.querySelectorAll('.paso-tab.visto').length) >= 4);
  ok('Usar el tutorial no borra lo que escribiste en el acceso', await p.inputValue('#acceso') === 'escribiendo@correo.cl');

  // Tarjetas y energía
  await p.click('.funcion[data-k="1"]');
  ok('Son ocho tarjetas de funciones', await p.locator('.funcion').count() === 8);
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
  const c0 = await m.evaluate(() => document.querySelector('#juegoKg').getBoundingClientRect().width);
  ok('Celular: los controles del juego caben y son cómodos', c0 > 250 && await m.evaluate(() => document.querySelector('#juegoKg').getBoundingClientRect().height >= 30));
  await m.click('#pasoTab2');
  ok('Celular: los pasos del tutorial responden al toque', (await m.textContent('#panelPaso')).includes('Entrena y anota'));
  await m.screenshot({ path: FOTOS + '/41-portada-celular.png', fullPage: true });

  // Al entrar a un perfil la portada no estorba
  await p.fill('#acceso', 'nuevo@correo.cl'); await p.click('#formAcceso button[type=submit]');
  ok('Después de «Continuar» se muestra solo el paso de contraseña', await p.isVisible('#formCrear') && !(await p.$('.portada')));

  await b.close();
  r.forEach((x) => console.log(x));
  return r.filter((x) => x.startsWith('FALLA')).length;
};
