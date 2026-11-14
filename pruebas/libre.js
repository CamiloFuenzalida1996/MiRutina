// Pruebas del entrenamiento libre: empezar sin rutinas, registrar ejercicios a medida que se hacen,
// guardarlo en el historial como cualquier entrenamiento y convertirlo en una rutina.
const { chromium, devices } = require('playwright');

module.exports = async (BASE, FOTOS) => {
  const r = [];
  const ok = (n, c, d) => r.push((c ? 'OK    ' : 'FALLA ') + n + (d !== undefined ? '  [' + d + ']' : ''));
  const b = await chromium.launch(); const errores = [];
  const crear = async (p, contacto) => {
    await p.goto(BASE + '/'); await p.waitForSelector('#vista > *');
    await p.fill('#acceso', contacto); await p.click('#formAcceso button[type=submit]');
    await p.fill('#clave', 'Pesas2026Lib'); await p.fill('#clave2', 'Pesas2026Lib');
    for (const c of ['#cEdad', '#cTerminos', '#cSalud']) await p.check(c);
    await p.click('#formCrear button[type=submit]'); await p.waitForSelector('#codigoMostrado');
    await p.click('[data-action=codigo-listo]');
    await p.locator('.aviso-sesion #mSi').click({ timeout: 4000 }).catch(() => {});
    await p.click('[data-tour=saltar]');
  };
  const registrar = async (p, grupo, nombre, series, reps, peso) => {
    await p.fill('#libreGrupo', grupo); await p.fill('#libreNombre', nombre);
    const actual = Number(await p.textContent('#seriesOut'));
    for (let i = actual; i < series; i++) await p.click('[data-action=series-mas]');
    for (let i = actual; i > series; i--) await p.click('[data-action=series-menos]');
    const campos = await p.$$('#series [data-reps]');
    for (let i = 0; i < campos.length; i++) await campos[i].fill(String(reps[i]));
    await p.fill('#pesoUnico', String(peso));
    await p.click('#formEjercicio button[type=submit]');
  };

  const p = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  p.on('pageerror', (e) => errores.push(e.message));
  await crear(p, 'libre@correo.cl');

  // Sin rutinas: Entrenar ofrece el entrenamiento libre
  await p.evaluate(() => { location.hash = 'entrenar'; }); await p.waitForSelector('#formInicioSesion');
  ok('Entrenar muestra solo «Comenzar entrenamiento» (el libre va dentro)', (await p.$$('#formInicioSesion button')).length === 1 && !(await p.$('[data-action=iniciar-libre]')));
  await p.click('#formInicioSesion button[type=submit]'); await p.waitForSelector('#libreGrupo');
  ok('Sin rutinas, entra directo al entrenamiento libre con el primer ejercicio listo', await p.evaluate(() => estado.borrador !== null && document.activeElement.id === 'libreGrupo'));
  ok('Pregunta «¿Qué ejercicio estás haciendo?»', (await p.textContent('#formEjercicio h2')).includes('¿Qué ejercicio estás haciendo?'));

  // Registrar a medida que se hacen
  await registrar(p, 'Pecho', 'Press banca plano', 3, [12, 12, 10], 50);
  await p.waitForSelector('#libreCard .lista-ej');
  ok('El ejercicio queda registrado y numerado (1)', (await p.textContent('#libreCard .lista-ej')).includes('Press banca plano') && (await p.textContent('#libreCard .lista-ej .marca')).trim() === '1');
  ok('El grupo muscular se recuerda para el siguiente', await p.inputValue('#libreGrupo') === 'Pecho' && await p.evaluate(() => document.activeElement.id === 'libreNombre'));
  ok('El siguiente formulario dice «Ejercicio 2»', (await p.textContent('#formEjercicio .eyebrow')).includes('Ejercicio 2'));
  await registrar(p, 'Espalda', 'Remo con barra', 4, [10, 10, 10, 10], 40);
  await registrar(p, 'Pecho', 'Press banca plano', 3, [8, 8, 8], 55);
  ok('No deja registrar dos veces el mismo ejercicio', (await p.textContent('#errEjercicio')).includes('Ya registraste'));
  await p.fill('#libreNombre', ''); await p.click('#formEjercicio button[type=submit]');
  ok('Pide el nombre del ejercicio', (await p.textContent('#errEjercicio')).includes('El nombre del ejercicio') && await p.getAttribute('#libreNombre', 'aria-invalid') === 'true');
  await registrar(p, 'Brazos', 'Curl martillo', 3, [12, 10, 8], 12);
  ok('Se pueden registrar varios: 3 ejercicios', await p.evaluate(() => estado.borrador.registros.length === 3));
  await p.click('#libreCard [data-action=rehacer] >> nth=2');
  ok('Se puede quitar un ejercicio de la lista', await p.evaluate(() => estado.borrador.registros.length === 2));
  await registrar(p, 'Brazos', 'Curl martillo', 3, [12, 10, 8], 12);
  await p.screenshot({ path: FOTOS + '/90-entrenamiento-libre.png', fullPage: true });

  // Pausar y retomar: lo registrado no se pierde
  await p.click('[data-action=pausar]'); await p.evaluate(() => { location.hash = 'entrenar'; }); await p.waitForSelector('.opcion-rutina.libre');
  ok('Al retomar, el libre muestra cuántos llevas', (await p.textContent('.opcion-rutina.libre')).includes('3 registrado'));
  await p.click('.opcion-rutina.libre'); await p.waitForSelector('#libreCard');

  // Guardar en el historial como cualquier entrenamiento
  await p.click('[data-action=finalizar]'); await p.waitForSelector('#mSi');
  ok('Al finalizar un libre sin rutina aparece la advertencia', (await p.textContent('.modal')).includes('¿Está seguro(a) que quiere guardar este entrenamiento libre en su historial sin que sea una rutina?'));
  await p.click('#mNo');
  ok('Si cancela la advertencia, el entrenamiento sigue en curso', await p.evaluate(() => estado.borrador !== null && estado.historial.length === 0));
  await p.click('[data-action=finalizar]'); await p.click('#mSi'); await p.waitForFunction(() => location.hash === '#historial');
  const ses = await p.evaluate(() => estado.historial[0]);
  ok('Se guarda en el historial como cualquier entrenamiento', ses && ses.registros.length === 3 && ses.archivo && ses.registros.every((x) => x.rutina === 'ENTRENAMIENTO LIBRE'));
  ok('Cuenta en las estadísticas (series y kilos)', await p.evaluate(() => Ses.series(estado.historial[0]) === 10 && Ses.vol(estado.historial[0]) === 34 * 50 + 40 * 40 + 30 * 12));
  ok('En el historial aparece como «ENTRENAMIENTO LIBRE»', (await p.textContent('.sesion-item')).includes('ENTRENAMIENTO LIBRE'));

  // Guardarlo como rutina desde el historial
  await p.click('.sesion-item [data-action=guardar-como-rutina]'); await p.waitForSelector('#formRutina');
  ok('«Guardar como rutina» abre el formulario con los ejercicios', await p.evaluate(() => location.hash === '#rutinas') && await p.inputValue('#en0') === 'Press banca plano' && await p.inputValue('#en2') === 'Curl martillo');
  ok('Usa las series y repeticiones que hiciste (3 × 10-12, 4 × 10)', await p.inputValue('#es0') === '3' && await p.inputValue('#eo0') === '10-12' && await p.inputValue('#es1') === '4' && await p.inputValue('#eo1') === '10');
  ok('Explica de dónde salió la rutina', (await p.textContent('#formRutina')).includes('entrenamiento libre'));
  await p.fill('#rNombre', 'Entrenamiento libre'); await p.fill('#rObjetivo', 'HIPERTROFIA'); await p.click('#formRutina button[type=submit]');
  ok('«Entrenamiento libre» es un nombre reservado', (await p.textContent('#errRutina')).includes('reservado'));
  await p.fill('#rNombre', 'TORSO LIBRE'); await p.click('#formRutina button[type=submit]'); await p.waitForSelector('#rutina-0');
  ok('Queda guardada como rutina para usarla en el futuro', await p.evaluate(() => estado.rutinas[0].nombre === 'TORSO LIBRE' && estado.rutinas[0].ejercicios.length === 3));

  // Usar la rutina nueva + mezclar con ejercicios libres en la misma sesión
  await p.evaluate(() => { location.hash = 'entrenar'; }); await p.waitForSelector('#formInicioSesion');
  await p.click('#formInicioSesion button[type=submit]'); await p.waitForSelector('.lista-ej');
  ok('Dentro de «Comenzar entrenamiento» están tus rutinas y el entrenamiento libre', await p.isVisible('[data-action=elegir-rutina][data-n="TORSO LIBRE"]') && await p.isVisible('.opcion-rutina.libre'));
  ok('La rutina creada desde el libre se puede entrenar', (await p.textContent('.lista-ej')).includes('Press banca plano'));
  await p.click('.opcion-rutina.libre'); await p.waitForSelector('#libreGrupo');
  ok('En la misma sesión se puede agregar un ejercicio libre', await p.isVisible('#libreNombre'));

  // Mi Coach sugiere con lo que hiciste antes
  await p.evaluate(() => { estado.agente = true; guardar(); render(); });
  await p.fill('#libreGrupo', 'Espalda'); await p.fill('#libreNombre', 'Remo con barra');
  ok('Mi Coach recuerda la última vez de un ejercicio libre', (await p.textContent('#consejoLibre')).includes('Última vez'));

  // Celular
  const m = await (await b.newContext({ ...devices['Pixel 7'] })).newPage(); m.on('pageerror', (e) => errores.push('celular: ' + e.message));
  await crear(m, 'libre-cel@correo.cl');
  await m.evaluate(() => { location.hash = 'entrenar'; }); await m.waitForSelector('#formInicioSesion');
  await m.click('#formInicioSesion button[type=submit]'); await m.waitForSelector('#libreGrupo');
  await registrar(m, 'Piernas', 'Sentadilla', 4, [8, 8, 8, 8], 70);
  await m.waitForSelector('#libreCard .lista-ej');
  ok('Celular: nada se sale de la pantalla', await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await m.screenshot({ path: FOTOS + '/91-libre-celular.png', fullPage: true });

  // La advertencia no aparece si el libre ya se guardó como rutina, ni en un entrenamiento con rutina
  await p.evaluate(() => { estado.borrador = { id: 'adv1', fecha: hoy(), archivo: null, registros: [{ rutina: LIBRE, ej: { grupo: 'BRAZOS', nombre: 'CURL ADVERTENCIA', series: 3, objetivo: '10' }, series: 3, reps: '10,10,10', pesos: '12' }] }; ui.rutinaActiva = LIBRE; return guardar(); });
  await p.evaluate(() => { location.hash = 'entrenar'; render(); }); await p.waitForSelector('[data-action=guardar-como-rutina][data-id=borrador]');
  await p.click('[data-action=guardar-como-rutina][data-id=borrador]'); await p.waitForSelector('#formRutina');
  await p.fill('#rNombre', 'BRAZOS ADVERTENCIA'); await p.fill('#rObjetivo', 'FUERZA'); await p.click('#formRutina button[type=submit]'); await p.waitForFunction(() => estado.rutinas.some((x) => x.nombre === 'BRAZOS ADVERTENCIA'));
  await p.evaluate(() => { location.hash = 'entrenar'; render(); }); await p.waitForSelector('[data-action=finalizar]');
  await p.click('[data-action=finalizar]'); await p.waitForSelector('#mSi');
  ok('Si el libre ya se guardó como rutina, no se advierte', (await p.textContent('.modal')).includes('¿Guardar y finalizar?') && !(await p.textContent('.modal')).includes('sin que sea una rutina'));
  await p.click('#mNo');
  await p.evaluate(() => { estado.borrador.registros.push({ rutina: LIBRE, ej: { grupo: 'BRAZOS', nombre: 'OTRO NUEVO', series: 2, objetivo: '10' }, series: 2, reps: '10,10', pesos: '8' }); return guardar(); });
  await p.click('[data-action=finalizar]'); await p.waitForSelector('#mSi');
  ok('Si después agrega otro ejercicio libre, vuelve a advertir', (await p.textContent('.modal')).includes('sin que sea una rutina'));
  await p.click('#mSi'); await p.waitForFunction(() => location.hash === '#historial');
  ok('El entrenamiento guardado no arrastra marcas internas', await p.evaluate(() => estado.historial.every((x) => !('comoRutina' in x))));
  await p.evaluate(() => { const ru = estado.rutinas.find((x) => x.nombre === 'BRAZOS ADVERTENCIA'); estado.borrador = { id: 'adv2', fecha: hoy(), archivo: null, registros: [{ rutina: ru.nombre, ej: ru.ejercicios[0], series: 3, reps: '10,10,10', pesos: '12' }] }; ui.rutinaActiva = ru.nombre; return guardar(); });
  await p.evaluate(() => { location.hash = 'entrenar'; render(); }); await p.waitForSelector('[data-action=finalizar]');
  await p.click('[data-action=finalizar]'); await p.waitForSelector('#mSi');
  ok('Un entrenamiento hecho con una rutina no muestra la advertencia', !(await p.textContent('.modal')).includes('sin que sea una rutina'));
  await p.click('#mNo');

  ok('Sin errores de JavaScript', errores.length === 0, errores.join(' | '));
  await b.close();
  r.forEach((x) => console.log(x));
  return r.filter((x) => x.startsWith('FALLA')).length;
};
