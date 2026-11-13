// Pruebas de cardio: en rutinas (crear, editar), al entrenar con rutina, en el entrenamiento libre,
// en el historial y las estadísticas, y al guardar un entrenamiento libre como rutina.
const { chromium, devices } = require('playwright');

module.exports = async (BASE, FOTOS) => {
  const r = [];
  const ok = (n, c, d) => r.push((c ? 'OK    ' : 'FALLA ') + n + (d !== undefined ? '  [' + d + ']' : ''));
  const b = await chromium.launch(); const errores = [];
  const crear = async (p, contacto) => {
    await p.goto(BASE + '/'); await p.waitForSelector('#vista > *');
    await p.fill('#acceso', contacto); await p.click('#formAcceso button[type=submit]');
    await p.fill('#clave', 'Pesas2026Car'); await p.fill('#clave2', 'Pesas2026Car');
    for (const c of ['#cEdad', '#cTerminos', '#cSalud']) await p.check(c);
    await p.click('#formCrear button[type=submit]'); await p.waitForSelector('#codigoMostrado');
    await p.click('[data-action=codigo-listo]');
    await p.locator('.aviso-sesion #mSi').click({ timeout: 4000 }).catch(() => {});
    await p.click('[data-tour=saltar]');
  };
  const p = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  p.on('pageerror', (e) => errores.push(e.message));
  await crear(p, 'cardio@correo.cl');

  // Rutina con fuerza + cardio
  await p.evaluate(() => { location.hash = 'rutinas'; }); await p.click('[data-action=nueva-rutina]');
  await p.fill('#rNombre', 'FULL BODY'); await p.fill('#rObjetivo', 'RESISTENCIA');
  await p.fill('#eg0', 'Piernas'); await p.fill('#en0', 'Sentadilla'); await p.fill('#es0', '3'); await p.fill('#eo0', '10');
  await p.click('[data-action=agregar-ej]');
  ok('Cada ejercicio de la rutina permite elegir Fuerza o Cardio', (await p.$$('#ejFila1 [data-action=tipo-ej]')).length === 2);
  await p.click('#ejFila1 [data-action=tipo-ej][data-t=cardio]');
  ok('En Cardio se piden nombre y minutos (sin series ni repeticiones)', await p.isVisible('#em1') && !(await p.$('#es1')) && !(await p.$('#eg1')));
  await p.fill('#en1', 'Trotadora'); await p.fill('#em1', '0'); await p.click('#formRutina button[type=submit]');
  ok('Valida los minutos', (await p.textContent('#errRutina')).includes('Ejercicio 2') && (await p.textContent('#errRutina')).includes('minutos'));
  await p.fill('#em1', '20'); await p.click('#formRutina button[type=submit]'); await p.waitForSelector('#rutina-0');
  ok('La rutina guarda el cardio con su plan de minutos', await p.evaluate(() => { const e = estado.rutinas[0].ejercicios[1]; return e.tipo === 'cardio' && e.minutos === 20 && e.grupo === 'Cardio'; }));
  ok('La tabla muestra «20 MIN» y el resumen suma el cardio', (await p.textContent('#rutina-0')).includes('20 MIN') && (await p.textContent('#rutina-0 .ayuda')).includes('3 series y 20 min de cardio'));

  // Editar: cambia minutos y convierte otro ejercicio
  await p.click('#rutina-0 [data-action=editar-rutina]');
  ok('Al editar, el cardio vuelve con sus datos', await p.inputValue('#en1') === 'Trotadora' && await p.inputValue('#em1') === '20');
  await p.fill('#em1', '25'); await p.click('#formRutina button[type=submit]'); await p.waitForSelector('#rutina-0');
  ok('Se pueden editar los minutos', await p.evaluate(() => estado.rutinas[0].ejercicios[1].minutos === 25));

  // Entrenar con la rutina
  await p.evaluate(() => { location.hash = 'entrenar'; }); await p.click('#formInicioSesion button[type=submit]'); await p.waitForSelector('#formEjercicio');
  await p.fill('#pesoUnico', '60'); await p.click('#formEjercicio button[type=submit]');
  await p.waitForSelector('#formEjercicio[data-cardio]');
  ok('Al entrenar, el cardio pide minutos, distancia e intensidad', await p.inputValue('#cardioMin') === '25' && await p.isVisible('#cardioKm') && await p.isVisible('#cardioInt') && !(await p.$('#seriesOut')));
  await p.fill('#cardioMin', ''); await p.click('#formEjercicio button[type=submit]');
  ok('Pide los minutos si faltan', (await p.textContent('#errEjercicio')).includes('minutos') && await p.getAttribute('#cardioMin', 'aria-invalid') === 'true');
  await p.fill('#cardioMin', '22,5'); await p.fill('#cardioKm', '3,8'); await p.selectOption('#cardioInt', 'Media'); await p.click('#formEjercicio button[type=submit]');
  await p.waitForFunction(() => estado.borrador.registros.length === 2);
  const reg = await p.evaluate(() => estado.borrador.registros[1]);
  ok('Guarda minutos, kilómetros e intensidad', reg.cardio.min === 22.5 && reg.cardio.km === 3.8 && reg.cardio.int === 'Media' && reg.series === 0);
  ok('La rutina queda completa (2 de 2)', (await p.textContent('#vista')).includes('completa'));
  ok('El cardio no altera series, repeticiones ni kilos', await p.evaluate(() => Ses.series(estado.borrador) === 3 && Ses.reps(estado.borrador) === 30 && Ses.vol(estado.borrador) === 1800 && Ses.cardio(estado.borrador) === 22.5));

  // Entrenamiento libre con cardio, en la misma sesión
  await p.click('.opcion-rutina.libre'); await p.waitForSelector('#libreCard');
  await p.click('[data-action=tipo-libre][data-t=cardio]'); await p.waitForSelector('#formEjercicio[data-cardio][data-libre]');
  ok('El entrenamiento libre permite elegir Cardio', await p.isVisible('#cardioMin') && !(await p.$('#libreGrupo')));
  await p.fill('#libreNombre', 'Bicicleta estática'); await p.fill('#cardioMin', '15'); await p.click('#formEjercicio button[type=submit]');
  await p.waitForSelector('#libreCard .lista-ej');
  ok('El cardio libre queda en la lista con su tiempo', (await p.textContent('#libreCard .lista-ej')).includes('Bicicleta estática') && (await p.textContent('#libreCard .lista-ej')).includes('15 min'));
  await p.click('[data-action=tipo-libre][data-t=fuerza]');
  ok('Se puede volver a Fuerza en el mismo entrenamiento libre', await p.isVisible('#libreGrupo') && await p.isVisible('#seriesOut'));
  await p.screenshot({ path: FOTOS + '/95-cardio-libre.png', fullPage: true });

  // Historial
  await p.click('[data-action=finalizar]'); await p.click('#mSi'); await p.waitForFunction(() => location.hash === '#historial');
  const item = await p.textContent('.sesion-item');
  ok('El historial muestra los minutos de cardio de la sesión', item.includes('37.5 min de cardio'));
  ok('El detalle muestra tiempo, distancia e intensidad', item.includes('22.5 min · 3.8 km · intensidad media') && item.includes('Cardio (min)'));
  ok('El archivo de texto incluye el cardio', await p.evaluate(() => { const t = textoSesion(estado.historial[0]); return t.includes('Cardio: 22.5 min') && t.includes('CARDIO (MIN)'); }));
  ok('El progreso por periodo suma el cardio', (await p.textContent('#progresoPeriodo')).includes('min cardio'));

  // Guardar el libre como rutina conserva el cardio
  await p.click('.sesion-item [data-action=guardar-como-rutina]'); await p.waitForSelector('#formRutina');
  ok('«Guardar como rutina» conserva el cardio con sus minutos', await p.inputValue('#en0') === 'Bicicleta estática' && await p.inputValue('#em0') === '15');
  await p.fill('#rNombre', 'CARDIO CORTO'); await p.fill('#rObjetivo', 'RESISTENCIA'); await p.click('#formRutina button[type=submit]'); await p.waitForSelector('#rutina-1');
  ok('Se puede tener una rutina solo de cardio', await p.evaluate(() => estado.rutinas[1].ejercicios.length === 1 && estado.rutinas[1].ejercicios[0].tipo === 'cardio'));

  // Mi Coach
  ok('Mi Coach sugiere según el último cardio', await p.evaluate(() => { const s = sugerencia(estado.rutinas[0].ejercicios[1]); return s.ultimo.includes('22.5 min') && s.accion.includes('22.5 de 25 min'); }));
  ok('El informe de Mi Coach incluye el cardio sin errores', await p.evaluate(() => { const t = informeSesiones(estado.historial) + informeRutinas(estado.rutinas); return t.includes('Trotadora') && t.includes('Cardio: 25 min') && !t.includes('undefined') && !t.includes('NaN'); }));

  // «No lo hice» en cardio
  await p.evaluate(() => { location.hash = 'entrenar'; }); await p.click('#formInicioSesion button[type=submit]');
  await p.click('[data-action=elegir-rutina][data-n="CARDIO CORTO"]'); await p.waitForSelector('#formEjercicio[data-cardio]');
  await p.click('[data-action=no-hecho]'); await p.waitForFunction(() => estado.borrador.registros.length === 1);
  ok('«No lo hice» también funciona en cardio', await p.evaluate(() => !Reg.hecho(estado.borrador.registros[0]) && Reg.esfuerzo(estado.borrador.registros[0]) === 'NO REALIZADO'));

  // Los datos guardados sobreviven a recargar (cifrados)
  await p.reload(); await p.waitForFunction(() => estado !== null);
  ok('El cardio se conserva al recargar', await p.evaluate(() => estado.historial[0].registros.some((x) => x.cardio && x.cardio.km === 3.8)));

  // Celular
  const m = await (await b.newContext({ ...devices['Pixel 7'] })).newPage(); m.on('pageerror', (e) => errores.push('celular: ' + e.message));
  await crear(m, 'cardio-cel@correo.cl');
  await m.evaluate(() => { location.hash = 'entrenar'; }); await m.click('#formInicioSesion button[type=submit]'); await m.waitForSelector('#libreCard');
  await m.click('[data-action=tipo-libre][data-t=cardio]'); await m.fill('#libreNombre', 'Elíptica'); await m.fill('#cardioMin', '30'); await m.fill('#cardioKm', '5');
  ok('Celular: el formulario de cardio cabe en la pantalla', await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await m.locator('#formEjercicio').screenshot({ path: FOTOS + '/96-cardio-celular.png' });

  ok('Sin errores de JavaScript', errores.length === 0, errores.join(' | '));
  await b.close();
  r.forEach((x) => console.log(x));
  return r.filter((x) => x.startsWith('FALLA')).length;
};
