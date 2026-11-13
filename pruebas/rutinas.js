// Pruebas de rutinas: crear, editar (datos y ejercicios), numeración automática 1, 2, 3…,
// mover y quitar ejercicios, validaciones y diseño en celular.
const { chromium, devices } = require('playwright');

module.exports = async (BASE, FOTOS) => {
  const r = [];
  const ok = (n, c, d) => r.push((c ? 'OK    ' : 'FALLA ') + n + (d !== undefined ? '  [' + d + ']' : ''));
  const b = await chromium.launch(); const errores = [];
  const crear = async (p, contacto) => {
    await p.goto(BASE + '/'); await p.waitForSelector('#vista > *');
    await p.fill('#acceso', contacto); await p.click('#formAcceso button[type=submit]');
    await p.fill('#clave', 'Pesas2026Rut'); await p.fill('#clave2', 'Pesas2026Rut');
    for (const c of ['#cEdad', '#cTerminos', '#cSalud']) await p.check(c);
    await p.click('#formCrear button[type=submit]'); await p.waitForSelector('#codigoMostrado');
    await p.click('[data-action=codigo-listo]');
    await p.locator('.aviso-sesion #mSi').click({ timeout: 4000 }).catch(() => {}); // el aviso solo existe en la versión web
    await p.click('[data-tour=saltar]');
    await p.evaluate(() => { location.hash = 'rutinas'; }); await p.waitForSelector('[data-action=nueva-rutina]');
  };
  const llenar = async (p, i, g, n, s, o) => { await p.fill('#eg' + i, g); await p.fill('#en' + i, n); await p.fill('#es' + i, s); await p.fill('#eo' + i, o); };
  const numeros = (p, sel) => p.$$eval(sel, (l) => l.map((x) => x.textContent.trim()).join(','));

  const p = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  p.on('pageerror', (e) => errores.push(e.message));
  await crear(p, 'rutinas@correo.cl');

  // Crear con numeración automática
  await p.click('[data-action=nueva-rutina]');
  await p.fill('#rNombre', 'TORSO A'); await p.fill('#rObjetivo', 'HIPERTROFIA');
  await llenar(p, 0, 'Pecho', 'Press banca plano', '3', '12');
  await p.click('[data-action=agregar-ej]'); await llenar(p, 1, 'Espalda', 'Remo', '4', '10');
  await p.click('[data-action=agregar-ej]'); await llenar(p, 2, 'Brazos', 'Curl bíceps', '3', '12');
  ok('Al agregar ejercicios se numeran solos (1, 2, 3)', await numeros(p, '#formRutina .num-ej') === '1,2,3');
  ok('El botón dice cuál es el siguiente («Agregar ejercicio 4»)', (await p.textContent('[data-action=agregar-ej]')).includes('Agregar ejercicio 4'));
  await p.click('#formRutina button[type=submit]'); await p.waitForSelector('#rutina-0');
  ok('La rutina guardada muestra los ejercicios numerados', await numeros(p, '#rutina-0 .num-ej') === '1,2,3');

  // Editar: datos de la rutina y de un ejercicio, agregar uno, moverlo y quitar otro
  await p.click('#rutina-0 [data-action=editar-rutina]'); await p.waitForSelector('#formRutina');
  ok('«Editar» abre el formulario con todo cargado', await p.inputValue('#rNombre') === 'TORSO A' && await p.inputValue('#en1') === 'Remo' && (await p.textContent('#formRutina h2')).includes('Editar rutina'));
  ok('Mientras editas no se puede abrir otra rutina nueva', !(await p.$('[data-action=nueva-rutina]')));
  await p.fill('#rNombre', 'TORSO A (FUERZA)'); await p.fill('#rObjetivo', 'FUERZA'); await p.fill('#es1', '5'); await p.fill('#eo1', '5');
  await p.click('[data-action=agregar-ej]'); await llenar(p, 3, 'Hombros', 'Press militar', '3', '8');
  ok('Al agregar en una rutina existente sigue la numeración (4)', await numeros(p, '#formRutina .num-ej') === '1,2,3,4');
  await p.click('#ejFila3 [data-action=mover-ej][data-d="-1"]');
  ok('Subir un ejercicio lo reordena y se renumera', await p.inputValue('#en2') === 'Press militar' && await p.inputValue('#en3') === 'Curl bíceps');
  await p.click('#ejFila0 [data-action=quitar-ej]');
  ok('Al quitar uno, los demás se renumeran desde 1', await numeros(p, '#formRutina .num-ej') === '1,2,3' && await p.inputValue('#en0') === 'Remo');
  await p.screenshot({ path: FOTOS + '/80-editar-rutina.png', fullPage: true });
  await p.click('#formRutina button[type=submit]'); await p.waitForSelector('#rutina-0');
  const guardada = await p.evaluate(() => estado.rutinas[0]);
  ok('Los cambios quedan guardados', guardada.nombre === 'TORSO A (FUERZA)' && guardada.objetivo === 'FUERZA' && guardada.ejercicios.map((e) => e.nombre).join('|') === 'Remo|Press militar|Curl bíceps' && guardada.ejercicios[0].series === 5 && guardada.ejercicios[0].objetivo === '5');
  ok('La tabla muestra el nuevo orden numerado', await numeros(p, '#rutina-0 .num-ej') === '1,2,3' && (await p.textContent('#rutina-0 tbody tr:first-child')).includes('Remo'));

  // Validaciones al editar
  await p.click('[data-action=nueva-rutina]'); await p.fill('#rNombre', 'PIERNAS'); await p.fill('#rObjetivo', 'FUERZA');
  await llenar(p, 0, 'Piernas', 'Sentadilla', '4', '6'); await p.click('#formRutina button[type=submit]'); await p.waitForSelector('#rutina-1');
  await p.click('#rutina-1 [data-action=editar-rutina]'); await p.fill('#rNombre', 'TORSO A (FUERZA)'); await p.click('#formRutina button[type=submit]');
  ok('No deja ponerle el nombre de otra rutina', (await p.textContent('#errRutina')).includes('Ya existe'));
  await p.fill('#rNombre', 'PIERNAS'); await p.fill('#es0', '0'); await p.click('#formRutina button[type=submit]');
  ok('Valida los datos del ejercicio al editar', (await p.textContent('#errRutina')).includes('Ejercicio 1'));
  await p.fill('#es0', '5'); await p.click('#formRutina button[type=submit]'); await p.waitForSelector('#rutina-1');
  ok('Guardar sin cambiar el nombre funciona (no choca consigo misma)', await p.evaluate(() => estado.rutinas[1].ejercicios[0].series === 5));
  await p.click('#rutina-1 [data-action=editar-rutina]'); await p.fill('#rNombre', 'CAMBIO QUE NO VA'); await p.click('[data-action=cancelar-rutina]');
  ok('«Cancelar» deja la rutina como estaba', await p.evaluate(() => estado.rutinas[1].nombre === 'PIERNAS') && !(await p.$('#formRutina')));

  // El historial no cambia al editar una rutina ya entrenada
  await p.evaluate(() => { estado.historial.push({ id: 'h1', fecha: '2026-11-01', archivo: 'x.txt', registros: [{ rutina: 'PIERNAS', ej: { grupo: 'Piernas', nombre: 'Sentadilla', series: 4, objetivo: '6' }, series: 4, reps: '6,6,6,6', pesos: '80' }] }); guardar(); });
  await p.click('#rutina-1 [data-action=editar-rutina]'); await p.fill('#en0', 'Sentadilla búlgara'); await p.click('#formRutina button[type=submit]'); await p.waitForSelector('#rutina-1');
  ok('Editar una rutina no altera tus entrenamientos ya guardados', await p.evaluate(() => estado.historial[0].registros[0].ej.nombre === 'Sentadilla'));

  // Entrenar: la lista de ejercicios también va numerada
  await p.evaluate(() => { location.hash = 'entrenar'; }); await p.waitForSelector('#vista');
  const enEntrenar = await p.evaluate(async () => {
    const f = document.querySelector('#formInicioSesion'); if (f) { f.requestSubmit(); await new Promise((r) => setTimeout(r, 300)); }
    document.querySelector('[data-action=elegir-rutina]')?.click(); await new Promise((r) => setTimeout(r, 300));
    return [...document.querySelectorAll('.lista-ej .marca')].map((m) => m.textContent.trim()).join(',');
  });
  ok('Al entrenar, los ejercicios de la rutina aparecen numerados', enEntrenar === '1,2,3', enEntrenar);

  // Celular: la tabla cabe sin cortar las series
  const m = await (await b.newContext({ ...devices['Pixel 7'] })).newPage(); m.on('pageerror', (e) => errores.push('celular: ' + e.message));
  await crear(m, 'rutinas-cel@correo.cl');
  await m.evaluate(() => { estado.rutinas.push({ nombre: 'TORSO A', objetivo: 'HIPERTROFIA', ejercicios: [
    ['Pecho', 'Press banca plano', 3, '12'], ['Pecho', 'Peck Deck', 3, '12'], ['Espalda', 'Jalon al pecho', 4, '12'], ['Espalda', 'Remo', 3, '12'],
    ['Hombros', 'Press militar', 3, '12'], ['Hombros', 'Aperturas', 3, 'FALLO'], ['Brazos', 'Curl bíceps', 3, '12'], ['Brazos', 'Extensión de tríceps', 3, '12']]
    .map(([grupo, nombre, series, objetivo]) => ({ grupo, nombre, series, objetivo })) }); guardar(); render(); });
  await m.waitForSelector('#rutina-0');
  ok('Celular: la tabla de la rutina cabe sin desplazarse de lado', await m.evaluate(() => { const w = document.querySelector('#rutina-0 .tabla-wrap'); return w.scrollWidth <= w.clientWidth + 1; }));
  ok('Celular: el grupo muscular aparece bajo el nombre', await m.isVisible('#rutina-0 .grupo-movil'));
  await m.locator('#rutina-0').screenshot({ path: FOTOS + '/81-rutina-celular.png' });
  await m.click('#rutina-0 [data-action=editar-rutina]');
  ok('Celular: el formulario de edición cabe en la pantalla', await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await m.locator('#formRutina').screenshot({ path: FOTOS + '/82-editar-celular.png' });

  ok('Sin errores de JavaScript', errores.length === 0, errores.join(' | '));
  await b.close();
  r.forEach((x) => console.log(x));
  return r.filter((x) => x.startsWith('FALLA')).length;
};
