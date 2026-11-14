// Peso distinto en cada repetición: registro, validación, cálculo y presentación.
const { chromium } = require('playwright');

module.exports = async (BASE) => {
  const r = [];
  const ok = (n, c, d) => r.push((c ? 'OK    ' : 'FALLA ') + n + (d !== undefined ? '  [' + d + ']' : ''));
  const b = await chromium.launch(); const errores = [];
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
  p.on('pageerror', (e) => errores.push(e.message));
  await p.goto(BASE + '/'); await p.waitForSelector('#vista > *');
  await p.fill('#acceso', 'porrep@correo.cl'); await p.click('#formAcceso button[type=submit]');
  await p.fill('#clave', 'Repeticion2026A'); await p.fill('#clave2', 'Repeticion2026A');
  for (const c of ['#cEdad', '#cTerminos', '#cSalud']) await p.check(c);
  await p.click('#formCrear button[type=submit]'); await p.waitForSelector('#codigoMostrado');
  await p.click('[data-action=codigo-listo]'); await p.locator('.aviso-sesion #mSi').click({ timeout: 4000 }).catch(() => {});
  await p.click('[data-tour=saltar]');
  const kilos = async (serie, valores) => { const k = p.locator('.serie').nth(serie).locator('[data-peso-rep]'); for (let i = 0; i < valores.length; i++) await k.nth(i).fill(valores[i]); };

  // --- Entrenamiento libre
  await p.evaluate(() => { location.hash = 'entrenar'; render(); }); await p.click('#formInicioSesion button[type=submit]'); await p.waitForSelector('#formEjercicio');
  ok('La opción está debajo de «Peso distinto en cada serie»', await p.evaluate(() => { const a = document.querySelector('#porSerie').closest('label'), b = a.nextElementSibling; return b.textContent.trim() === 'Peso distinto en cada repetición' && !!b.querySelector('#porRep'); }));
  await p.check('#porSerie'); await p.check('#porRep');
  ok('Las dos opciones son excluyentes y se oculta el peso único', await p.evaluate(() => !document.querySelector('#porSerie').checked && document.querySelector('#porRep').checked && document.querySelector('#campoPesoUnico').hidden && !document.querySelector('[data-peso]')));
  await p.fill('#libreGrupo', 'Pecho'); await p.fill('#libreNombre', 'Press descendente');
  await p.click('[data-action=series-menos]'); // 2 series
  const reps = p.locator('[data-reps]'); await reps.nth(0).fill('3');
  ok('Al escribir 3 repeticiones aparecen 3 casilleros de kilos', await p.locator('.serie').nth(0).locator('[data-peso-rep]').count() === 3);
  await kilos(0, ['50', '47,5', '45']);
  await reps.nth(0).fill('4');
  ok('Al subir a 4 repeticiones se conserva lo escrito y se agrega un casillero', await p.evaluate(() => [...document.querySelectorAll('.serie')[0].querySelectorAll('[data-peso-rep]')].map((x) => x.value).join('|') === '50|47,5|45|'));
  await reps.nth(0).fill('3'); await reps.nth(1).fill('2');
  await p.click('#formEjercicio button[type=submit]');
  ok('Si falta el peso de una repetición, avisa cuál serie', /Serie 2: ingresa el peso de la repetición 1/.test(await p.textContent('#errEjercicio')));
  await kilos(1, ['60', '1500']); await p.click('#formEjercicio button[type=submit]');
  ok('Un peso fuera de rango se rechaza', /Serie 2: cada peso debe estar entre 0 y 1000/.test(await p.textContent('#errEjercicio')));
  await kilos(1, ['60', '55']); await p.click('#formEjercicio button[type=submit]');
  await p.waitForFunction(() => estado.borrador && estado.borrador.registros.length === 1);
  const reg = await p.evaluate(() => estado.borrador.registros[0]);
  ok('Guarda el peso de cada repetición y el promedio por serie', reg.reps === '3,2' && reg.pesosRep === '50/47.5/45,60/55' && reg.pesos === '47.5,57.5', JSON.stringify(reg));
  ok('Kilos levantados = suma de cada repetición (257,5) y peso máximo 60', await p.evaluate(() => Reg.volumen(estado.borrador.registros[0]) === 257.5 && Reg.pesoMax(estado.borrador.registros[0]) === 60));
  ok('El texto del registro muestra los kilos de cada repetición', await p.evaluate(() => Reg.esfuerzo(estado.borrador.registros[0]) === '2 series | reps: 3/2 | kg: 50-47.5-45/60-55'));

  // Un ejercicio normal después sigue igual (sin pesosRep)
  await p.uncheck('#porRep');
  await p.fill('#libreNombre', 'Press normal'); await p.fill('#pesoUnico', '40'); for (const i of [0, 1, 2]) await p.locator('[data-reps]').nth(i).fill('8');
  await p.click('#formEjercicio button[type=submit]'); await p.waitForFunction(() => estado.borrador.registros.length === 2);
  ok('Sin la opción marcada el registro queda como siempre', await p.evaluate(() => { const x = estado.borrador.registros[1]; return x.pesos === '40,40,40' && !('pesosRep' in x) && Reg.volumen(x) === 960; }));

  await p.click('[data-action=finalizar]'); await p.click('#mSi'); await p.waitForFunction(() => location.hash === '#historial');
  ok('El historial muestra los kilos por repetición', await p.evaluate(() => /50-47\.5-45 \/ 60-55 kg/.test(document.querySelector('#vista').innerText.replace(/\s+/g, ' '))));
  await p.evaluate(() => { estado.periodoResumen = 'todo'; location.hash = 'inicio'; render(); });
  ok('El resumen de Inicio promedia bien: pecho 5 series, 29 reps, 41,98 kg prom.', await p.evaluate(() => { const g = Resumen.calcular('todo').grupos[0]; return g.grupo === 'PECHO' && g.series === 5 && g.reps === 29 && g.prom === 42; }), await p.evaluate(() => JSON.stringify(Resumen.calcular('todo').grupos[0])));

  // --- Ejercicio de una rutina
  await p.evaluate(() => { estado.rutinas = [{ nombre: 'BRAZOS', objetivo: 'X', ejercicios: [{ grupo: 'BÍCEPS', nombre: 'CURL', series: 2, objetivo: '3' }] }]; return guardar(); });
  await p.evaluate(() => { const v = new Date(); v.setDate(v.getDate() - 1); ui.rutinaActiva = 'BRAZOS'; estado.borrador = { id: 'pr2', fecha: Progreso.iso(v), archivo: null, registros: [] }; ui.porRep = true; ui.porSerie = false; location.hash = 'entrenar'; render(); });
  await p.waitForSelector('#formEjercicio[data-rutina]');
  ok('En una rutina, el objetivo (3 reps) ya trae sus 3 casilleros por serie', await p.locator('[data-peso-rep]').count() === 6);
  await kilos(0, ['10', '10', '8']); await kilos(1, ['0', '0', '0']);
  await p.click('#formEjercicio button[type=submit]'); await p.waitForFunction(() => estado.borrador.registros.length === 1);
  ok('También se guarda por repetición en ejercicios de rutina (0 = peso corporal)', await p.evaluate(() => { const x = estado.borrador.registros[0]; return x.pesosRep === '10/10/8,0/0/0' && x.pesos === '9.33,0' && Reg.volumen(x) === 28; }));

  // --- Respaldo: conserva el detalle válido y descarta el que no calza
  ok('El respaldo conserva el peso por repetición', await p.evaluate(() => Respaldo.sanear(JSON.parse(JSON.stringify(estado))).historial[0].registros[0].pesosRep === '50/47.5/45,60/55'));
  ok('Un detalle que no calza con las repeticiones, o con código, se descarta', await p.evaluate(() => { const d = JSON.parse(JSON.stringify(estado)); d.historial[0].registros[0].pesosRep = '50/47.5,60/55'; d.historial[0].registros[1].pesosRep = '<img src=x>'; const h = Respaldo.sanear(d).historial[0].registros; return !('pesosRep' in h[0]) && !('pesosRep' in h[1]) && h[0].pesos === '47.5,57.5'; }));
  ok('En celular los casilleros no desbordan la pantalla', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  ok('Sin errores de JavaScript', !errores.length, errores.join(' | '));
  await b.close();
  console.log(r.join('\n'));
  return r.filter((x) => x.startsWith('FALLA')).length;
};
