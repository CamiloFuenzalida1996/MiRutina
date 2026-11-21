// Editar lo registrado: ejercicios del entrenamiento en curso (libre y rutina) y entrenamientos del historial.
const { chromium } = require('playwright');

module.exports = async (BASE, FOTOS) => {
  const r = [];
  const ok = (n, c, d) => r.push((c ? 'OK    ' : 'FALLA ') + n + (d !== undefined ? '  [' + d + ']' : ''));
  const b = await chromium.launch(); const errores = [];
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
  p.on('pageerror', (e) => errores.push(e.message));
  await p.goto(BASE + '/'); await p.waitForSelector('#vista > *');
  await p.fill('#acceso', 'editar@correo.cl'); await p.click('#formAcceso button[type=submit]');
  await p.fill('#clave', 'Corrige2026Xyz'); await p.fill('#clave2', 'Corrige2026Xyz');
  for (const c of ['#cEdad', '#cTerminos', '#cSalud']) await p.check(c);
  await p.click('#formCrear button[type=submit]'); await p.waitForSelector('#codigoMostrado');
  await p.click('[data-action=codigo-listo]'); await p.locator('.aviso-sesion #mSi').click({ timeout: 4000 }).catch(() => {});
  await p.click('[data-tour=saltar]');
  const filas = (i) => p.locator('#formEditarReg .ed-serie').nth(i);
  const sinDesborde = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

  // --- Entrenamiento libre: registrar y editar
  await p.evaluate(() => { location.hash = 'entrenar'; render(); }); await p.click('#formInicioSesion button[type=submit]'); await p.waitForSelector('#formEjercicio');
  await p.fill('#libreGrupo', 'Piernas'); await p.fill('#libreNombre', 'Prensa'); await p.fill('#pesoUnico', '65');
  for (const i of [0, 1, 2]) await p.locator('[data-reps]').nth(i).fill('13');
  await p.click('#formEjercicio button[type=submit]'); await p.waitForFunction(() => estado.borrador.registros.length === 1);
  await p.fill('#libreGrupo', 'Piernas'); await p.fill('#libreNombre', 'Hip adductor'); await p.fill('#pesoUnico', '45');
  for (const i of [0, 1, 2]) await p.locator('[data-reps]').nth(i).fill('12');
  await p.click('#formEjercicio button[type=submit]'); await p.waitForFunction(() => estado.borrador.registros.length === 2);
  ok('Cada ejercicio del entrenamiento libre tiene Editar junto a Quitar', await p.evaluate(() => [...document.querySelectorAll('#libreCard .lista-ej li')].every((li) => li.querySelector('[data-action=editar-registro]') && li.querySelector('[data-action=rehacer]'))));
  await p.screenshot({ path: FOTOS + '/editar-1-libre.png' });

  await p.click('#libreCard [data-action=editar-registro][data-i="0"]'); await p.waitForSelector('#formEditarReg');
  ok('El editor trae los datos registrados', await p.evaluate(() => document.querySelector('#edNombre').value === 'Prensa' && document.querySelector('#edGrupo').value === 'Piernas' && document.querySelector('#edSeries').textContent === '3'
    && [...document.querySelectorAll('#formEditarReg [data-ek]')].every((x) => x.value === '65')));
  await p.click('#edMas'); await filas(3).locator('[data-er]').fill('10'); await filas(3).locator('[data-ek]').fill('70');
  ok('Al agregar una serie se conservan las anteriores', await filas(0).locator('[data-er]').inputValue() === '13');
  await p.screenshot({ path: FOTOS + '/editar-2-ventana.png' });
  await p.click('#formEditarReg button[type=submit]'); await p.waitForFunction(() => !document.querySelector('#formEditarReg'));
  const reg = await p.evaluate(() => estado.borrador.registros[0]);
  ok('Guarda series, repeticiones y kilos corregidos', reg.series === 4 && reg.reps === '13,13,13,10' && reg.pesos === '65,65,65,70' && reg.ej.series === 4, JSON.stringify(reg));
  ok('La lista muestra el dato nuevo', /4 series \| reps: 13\/13\/13\/10 \| kg: 65\/65\/65\/70/.test(await p.textContent('#libreCard')));

  await p.click('#libreCard [data-action=editar-registro][data-i="1"]'); await p.waitForSelector('#formEditarReg');
  await p.fill('#edNombre', 'prensa'); await p.click('#formEditarReg button[type=submit]');
  ok('No deja renombrarlo igual que otro ejercicio del entrenamiento', /Ya hay un "prensa"/.test(await p.textContent('#errEd')));
  await p.fill('#edNombre', 'Hip abductor'); await p.check('#edPorRep');
  for (const [i, v] of [[0, '45-45-45-45-45-45-45-45-45-45-40-40'], [1, '45'], [2, '45']]) await filas(i).locator('[data-ek]').fill(v);
  await p.click('#formEditarReg button[type=submit]');
  ok('Con peso por repetición avisa si faltan kilos', /Serie 2: ingresa el peso de cada repetición/.test(await p.textContent('#errEd')));
  for (const i of [1, 2]) await filas(i).locator('[data-ek]').fill(Array(12).fill('50').join('-'));
  await p.click('#formEditarReg button[type=submit]'); await p.waitForFunction(() => !document.querySelector('#formEditarReg'));
  ok('Edita el nombre y el peso por repetición', await p.evaluate(() => { const x = estado.borrador.registros[1]; return x.ej.nombre === 'Hip abductor' && x.pesosRep.split(',')[0].endsWith('/40/40') && x.pesos.split(',')[1] === '50'; }));

  await p.click('#libreCard [data-action=editar-registro][data-i="0"]'); await p.waitForSelector('#formEditarReg');
  await p.click('#mNo'); ok('Cancelar cierra sin cambiar nada', await p.evaluate(() => !document.querySelector('#formEditarReg') && estado.borrador.registros[0].series === 4));

  // --- Nombre del entrenamiento libre
  await p.click('#libreCard [data-action=nombre-libre]'); await p.waitForSelector('#formNombreLibre');
  await p.fill('#nlNombre', 'Piernas del jueves'); await p.click('#formNombreLibre button[type=submit]');
  await p.waitForFunction(() => !document.querySelector('#formNombreLibre'));
  ok('Se puede cambiar el nombre del entrenamiento libre', await p.evaluate(() => estado.borrador.nombreLibre === 'Piernas del jueves' && document.querySelector('#tituloLibre').textContent === 'Piernas del jueves'));
  await p.locator('#libreCard .card-head').screenshot({ path: FOTOS + '/editar-5-nombre.png' });
  ok('La tabla de Mi entrenamiento usa el nombre nuevo', /MiRutina: Piernas del jueves/.test(await p.textContent('#vista')));
  // --- Ejercicio de una rutina en curso
  await p.evaluate(() => { estado.rutinas = [{ nombre: 'PIERNA', objetivo: 'FUERZA', ejercicios: [{ grupo: 'PIERNAS', nombre: 'SENTADILLA', series: 3, objetivo: '8' }, { tipo: 'cardio', grupo: 'Cardio', nombre: 'TROTADORA', series: 0, objetivo: '-', minutos: 15 }] }]; ui.rutinaActiva = 'PIERNA'; guardar(); render(); });
  await p.fill('#pesoUnico', '80'); await p.click('#formEjercicio button[type=submit]'); await p.waitForFunction(() => estado.borrador.registros.length === 3);
  ok('En la rutina en curso cada ejercicio hecho tiene Editar junto a Rehacer', await p.evaluate(() => { const li = document.querySelector('.lista-ej li'); return !!li.querySelector('[data-action=editar-registro]') && !!li.querySelector('[data-action=rehacer]'); }));
  await p.click('.lista-ej li [data-action=editar-registro]'); await p.waitForSelector('#formEditarReg');
  ok('En un ejercicio de rutina no se cambia el nombre', await p.evaluate(() => !document.querySelector('#edNombre')));
  for (let k = 0; k < 3; k++) await p.click('#edMenos');
  await p.click('#formEditarReg button[type=submit]'); await p.waitForFunction(() => !document.querySelector('#formEditarReg'));
  ok('Con 0 series queda como no realizado', await p.evaluate(() => { const x = estado.borrador.registros[2]; return x.series === 0 && x.reps === '-' && !Reg.hecho(x); }));
  await p.click('[data-action=no-hecho]'); await p.waitForFunction(() => estado.borrador.registros.length === 4);

  await p.click('[data-action=finalizar]'); await p.click('#mSi'); await p.waitForFunction(() => location.hash === '#historial'); await p.waitForSelector('.sesion-detalle .barra-sesion');

  // --- Historial
  ok('El historial muestra el nombre elegido', await p.evaluate(() => /Piernas del jueves/.test(document.querySelector('.sesion-item .chips').textContent)));
  ok('El archivo del entrenamiento usa el nombre elegido', await p.evaluate(() => { const x = textoArchivo(estado.historial[0]); return /MIRUTINA: Piernas del jueves/.test(x) && !/ENTRENAMIENTO LIBRE/.test(x); }));
  ok('Guardar como rutina propone ese nombre', await p.evaluate(() => { const b = document.querySelector('[data-action=guardar-como-rutina]'); acciones['guardar-como-rutina'](b); const n = ui.nuevaRutina.nombre; acciones['cancelar-rutina'](); location.hash = 'historial'; render(); return n === 'PIERNAS DEL JUEVES'; }));
  await p.waitForSelector('.sesion-detalle .barra-sesion');
  ok('Cada tarjeta del historial tiene Editar', await p.evaluate(() => [...document.querySelectorAll('.sesion-item')].every((c) => c.querySelector('.sesion-fila [data-action=editar-sesion]'))));
  ok('El detalle abierto también tiene Editar', await p.evaluate(() => !!document.querySelector('.sesion-detalle .barra-sesion [data-action=editar-sesion]')));
  ok('En celular la tarjeta con Editar no desborda', await sinDesborde());
  await p.screenshot({ path: FOTOS + '/editar-3-historial.png' });
  const id = await p.evaluate(() => estado.historial[0].id);
  await p.click('.sesion-fila [data-action=editar-sesion]'); await p.waitForSelector('#formFechaSesion');
  ok('El modo edición lista todos los ejercicios con Editar y Quitar', await p.evaluate(() => document.querySelectorAll('.edicion-sesion .lista-ej li').length === 4 && document.querySelectorAll('.edicion-sesion [data-action=quitar-registro]').length === 4));
  await p.screenshot({ path: FOTOS + '/editar-4-modo-edicion.png' });

  await p.click('.edicion-sesion [data-action=editar-registro][data-i="3"]'); await p.waitForSelector('#formEditarReg');
  await p.fill('#edMin', '22'); await p.fill('#edKm', '3,5'); await p.selectOption('#edInt', 'Alta');
  await p.click('#formEditarReg button[type=submit]'); await p.waitForFunction(() => !document.querySelector('#formEditarReg'));
  ok('Edita el cardio de un entrenamiento guardado', await p.evaluate(() => { const c = estado.historial[0].registros[3].cardio; return c.min === 22 && c.km === 3.5 && c.int === 'Alta'; }));

  await p.click('.edicion-sesion [data-action=editar-registro][data-i="2"]'); await p.waitForSelector('#formEditarReg');
  ok('Un ejercicio no realizado abre con las series de su plan', await p.textContent('#edSeries') === '3');
  await p.click('#edMenos'); await filas(0).locator('[data-er]').fill('8'); await filas(1).locator('[data-er]').fill('6');
  await filas(0).locator('[data-ek]').fill('80'); await filas(1).locator('[data-ek]').fill('85');
  await p.click('#formEditarReg button[type=submit]'); await p.waitForFunction(() => !document.querySelector('#formEditarReg'));
  ok('Un ejercicio no realizado se puede corregir a realizado', await p.evaluate(() => { const x = estado.historial[0].registros[2]; return x.series === 2 && x.pesos === '80,85' && Reg.volumen(x) === 1150; }));

  await p.click('.edicion-sesion [data-action=quitar-registro][data-i="1"]');
  await p.click('#mSi');

  await p.waitForFunction(() => estado.historial[0].registros.length === 3);
  ok('Quitar pide confirmación y borra el ejercicio', await p.evaluate(() => !estado.historial[0].registros.some((x) => x.ej.nombre === 'Hip abductor')));

  await p.click('.edicion-sesion [data-action=nombre-libre]'); await p.waitForSelector('#formNombreLibre');
  await p.fill('#nlNombre', 'pierna'); await p.click('#formNombreLibre button[type=submit]');
  ok('No acepta el nombre de una rutina existente', /Ya tienes una rutina llamada/.test(await p.textContent('#errNl')));
  await p.fill('#nlNombre', 'Tren inferior'); await p.click('#formNombreLibre button[type=submit]'); await p.waitForFunction(() => !document.querySelector('#formNombreLibre'));
  ok('Desde el historial también se cambia el nombre', await p.evaluate(() => estado.historial[0].nombreLibre === 'Tren inferior' && /Tren inferior/.test(document.querySelector('.nombre-libre-ses').textContent)));
  ok('El respaldo conserva el nombre', await p.evaluate(() => Respaldo.sanear(JSON.parse(JSON.stringify(estado))).historial[0].nombreLibre === 'Tren inferior'));
  await p.fill('#edFecha', '2027-01-01'); await p.click('#formFechaSesion button[type=submit]');
  ok('No acepta una fecha futura', /no puede ser futura/.test(await p.textContent('#errFechaSes')));
  await p.evaluate(() => { const s = { id: 'otra', fecha: '2026-11-10', archivo: 'entrenamiento_2026-11-10.txt', registros: [{ rutina: LIBRE, ej: { grupo: 'Pecho', nombre: 'Press', series: 1, objetivo: '10' }, series: 1, reps: '10', pesos: '40' }] }; estado.historial.push(s); guardar(); render(); });
  await p.fill('#edFecha', '2026-11-10'); await p.click('#formFechaSesion button[type=submit]');
  await p.waitForFunction((i) => estado.historial.find((s) => s.id === i).fecha === '2026-11-10', id);
  ok('Cambia la fecha y el archivo no choca con otro del mismo día', await p.evaluate((i) => estado.historial.find((s) => s.id === i).archivo === 'entrenamiento_2026-11-10_2.txt', id));
  ok('Sigue en modo edición tras cambiar la fecha', await p.evaluate(() => !!document.querySelector('#formFechaSesion')));
  await p.click('[data-action=terminar-edicion]');
  ok('Listo vuelve al detalle con los datos nuevos', await p.evaluate(() => !document.querySelector('#formFechaSesion') && /22 min · 3.5 km · intensidad alta/.test(document.querySelector('#vista').innerText)));

  await p.evaluate(() => { ui.abiertos.add('otra'); ui.editandoSesion = 'otra'; render(); });
  await p.evaluate(() => { ui.editandoSesion = estado.historial[0].id; render(); });
  await p.click('.edicion-sesion [data-action=nombre-libre]'); await p.fill('#nlNombre', ''); await p.click('#formNombreLibre button[type=submit]');
  await p.waitForFunction(() => !document.querySelector('#formNombreLibre'));
  ok('Vacío vuelve a «Entrenamiento libre»', await p.evaluate(() => !('nombreLibre' in estado.historial[0]) && /ENTRENAMIENTO LIBRE/.test(textoArchivo(estado.historial[0]))));
  await p.evaluate(() => { ui.abiertos.add('otra'); ui.editandoSesion = 'otra'; render(); });
  ok('Con un solo ejercicio no se puede quitar (se elimina el entrenamiento)', await p.evaluate(() => document.querySelector('#s-otra [data-action=quitar-registro]').disabled));
  ok('El respaldo acepta los datos editados', await p.evaluate(() => Respaldo.sanear(JSON.parse(JSON.stringify(estado))).historial.length === 2));
  ok('En celular el modo edición no desborda', await sinDesborde());
  ok('Sin errores de JavaScript', !errores.length, errores.join(' | '));
  await b.close();
  console.log(r.join('\n'));
  return r.filter((x) => x.startsWith('FALLA')).length;
};
