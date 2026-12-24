// Inicio: resumen por músculo (series, repeticiones, kg promedio), cardio aparte, y guardar la semana o el mes en el Historial.
const { chromium } = require('playwright');

module.exports = async (BASE) => {
  const r = [];
  const ok = (n, c, d) => r.push((c ? 'OK    ' : 'FALLA ') + n + (d !== undefined ? '  [' + d + ']' : ''));
  const b = await chromium.launch(); const errores = [];
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }); const p = await ctx.newPage();
  p.on('pageerror', (e) => errores.push(e.message));
  await p.goto(BASE + '/'); await p.waitForSelector('#vista > *');
  await p.fill('#acceso', 'resumen@correo.cl'); await p.click('#formAcceso button[type=submit]');
  await p.fill('#clave', 'Musculo2026Gym'); await p.fill('#clave2', 'Musculo2026Gym');
  for (const c of ['#cEdad', '#cTerminos', '#cSalud']) await p.check(c);
  await p.click('#formCrear button[type=submit]'); await p.waitForSelector('#codigoMostrado');
  await p.click('[data-action=codigo-listo]'); await p.locator('.aviso-sesion #mSi').click({ timeout: 4000 }).catch(() => {});
  await p.click('[data-tour=saltar]');
  const inicio = () => p.evaluate(() => { location.hash = 'inicio'; render(); });
  const filas = () => p.evaluate(() => [...document.querySelectorAll('#resumenInicio > .musculos li:not(.cab)')].map((li) => [...li.querySelectorAll('.nom, .dato')].map((x) => x.childNodes[0].textContent.trim()).join('|')));

  await inicio();
  ok('Perfil nuevo: el resumen explica cómo empezar y cuenta 0 entrenamientos', await p.evaluate(() => /Crea una rutina o registra/.test(document.querySelector('#resumenInicio').innerText) && document.querySelector('#resumenEntrenamientos b').textContent === '0'));
  ok('Ya no aparecen las cifras generales antiguas', await p.evaluate(() => !/Kg levantados/i.test(document.querySelector('#vista').innerText) && !document.querySelector('#vista .cifras')));
  ok('Sin entrenamientos no se ofrecen los botones de guardar', !(await p.isVisible('[data-action=guardar-resumen]')));

  // Datos: semana actual (2 sesiones), mes anterior lejano (1 sesión hace 40 días)
  await p.evaluate(() => {
    const ej = (g, n, s, o) => ({ grupo: g, nombre: n, series: s, objetivo: o }), ca = (n, m) => ({ tipo: 'cardio', grupo: 'Cardio', nombre: n, series: 0, objetivo: '-', minutos: m });
    estado.rutinas = [{ nombre: 'TORSO', objetivo: 'X', ejercicios: [ej('Pecho', 'PRESS BANCA', 3, '8'), ej('ESPALDA', 'REMO', 3, '8'), ej('HOMBROS', 'PRESS MILITAR', 3, '10'), ca('TROTADORA', 15)] }];
    const E = estado.rutinas[0].ejercicios, lunes = Progreso.lunes(new Date()), f = (d) => Progreso.iso(d);
    const viejo = new Date(lunes); viejo.setDate(viejo.getDate() - 40);
    window.__lunes = f(lunes);
    estado.historial = [
      { id: 'a', fecha: f(new Date()), archivo: 'x', registros: [
        { rutina: 'TORSO', ej: E[0], series: 3, reps: '10,10,10', pesos: '40,50,60' },            // pecho: 30 reps, 1500 kg → 50 prom
        { rutina: 'TORSO', ej: E[1], series: 2, reps: '8,8', pesos: '30' },                        // espalda: 16 reps → 30 prom
        { rutina: 'TORSO', ej: E[2], series: 0, reps: '-', pesos: '-' },                            // hombros: no realizado
        { rutina: 'TORSO', ej: E[3], series: 0, reps: '-', pesos: '-', cardio: { min: 15, km: 2.5, int: 'Media' } }] },
      { id: 'b', fecha: f(new Date()), archivo: 'x', registros: [
        { rutina: 'ENTRENAMIENTO LIBRE', ej: ej('PECHO', 'APERTURAS', 2, '12'), series: 2, reps: '12,12', pesos: '10' }, // pecho +24 reps, +240 kg
        { rutina: 'ENTRENAMIENTO LIBRE', ej: ca('BICICLETA', 20), series: 0, reps: '-', pesos: '-', cardio: { min: 20 } }] },
      { id: 'c', fecha: f(viejo), archivo: 'x', registros: [
        { rutina: 'TORSO', ej: E[1], series: 5, reps: '10,10,10,10,10', pesos: '20' },
        { rutina: 'TORSO', ej: E[3], series: 0, reps: '-', pesos: '-', cardio: { min: 30, km: 5 } }] }];
    estado.periodoResumen = 'semana';
    // los periodos ya terminados se dan por revisados, para probar aparte el guardado automático
    const d = (t) => { const x = new Date(Resumen.rango(t).desde + 'T12:00:00'); x.setDate(x.getDate() - 1); return Resumen.rango(t, x).clave; };
    estado.autoResumen = { semana: d('semana'), mes: d('mes') }; return guardar();
  });
  await inicio();
  const sem = await filas();
  ok('Semana: pecho suma rutina + entrenamiento libre (5 series, 54 reps, 32,22 kg prom.)', sem[0] === 'PECHO|5|54|32.2', sem[0]);
  ok('Semana: espalda 2 series, 16 reps, 30 kg prom.', sem[1] === 'ESPALDA|2|16|30', sem[1]);
  ok('Semana: un músculo de la rutina sin entrenar aparece en cero y atenuado', sem[2] === 'HOMBROS|0|0|–' && await p.evaluate(() => document.querySelectorAll('#resumenInicio > .musculos li.sin-datos').length === 1), sem[2]);
  ok('Semana: marca el más y el menos trabajado', await p.evaluate(() => { const t = [...document.querySelectorAll('#resumenInicio > .musculos li')].map((x) => x.innerText); return /El más trabajado/i.test(t[1]) && /El menos trabajado/i.test(t[3]); }));
  ok('Semana: cuenta 2 entrenamientos e indica el total', await p.evaluate(() => document.querySelector('#resumenEntrenamientos b').textContent === '2' && /3 en total/.test(document.querySelector('#resumenEntrenamientos').innerText)));
  ok('Cardio aparte, con sus propios datos: 2 entrenamientos, 35 min, 2,5 km', await p.evaluate(() => { const t = document.querySelector('#resumenCardio').innerText; return /2 entrenamiento\(s\) con cardio · 35 min · 2\.5 km/.test(t.replace(/\s+/g, ' ')) && /BICICLETA/.test(t) && /TROTADORA/.test(t); }));
  ok('El cardio no altera series ni repeticiones de los músculos', !sem.some((x) => /CARDIO|TROTADORA|BICICLETA/.test(x)));

  await p.click('[data-action=periodo-resumen][data-p=todo]');
  const todo = await filas();
  ok('Todo: espalda pasa a ser la más trabajada (7 series, 66 reps)', todo[0].startsWith('ESPALDA|7|66|') && todo[1].startsWith('PECHO|5|54|'), todo.join(' / '));
  ok('Todo: 3 entrenamientos y 65 min de cardio', await p.evaluate(() => document.querySelector('#resumenEntrenamientos b').textContent === '3' && /65 min/.test(document.querySelector('#resumenCardio').innerText)));
  ok('Las tarjetas de semana y mes siguen diciendo cuál se trabajó más', await p.evaluate(() => { const t = document.querySelector('#resumenInicio .resumen-top').innerText.replace(/\s+/g, ' '); return /Esta semana PECHO el más trabajado · el menos: HOMBROS/i.test(t) && /Este mes/i.test(t); }));
  await p.evaluate(() => colaGuardado); await p.reload(); await p.waitForSelector('#resumenInicio');
  ok('El periodo elegido queda guardado al reabrir la app', await p.evaluate(() => document.querySelector('[data-action=periodo-resumen][aria-pressed=true]').dataset.p === 'todo'));

  // Guardar semana y mes en el Historial
  await p.click('[data-action=guardar-resumen][data-p=semana]'); await p.waitForFunction(() => estado.resumenes.length === 1);
  await p.click('[data-action=guardar-resumen][data-p=semana]'); await p.waitForFunction(() => /actualizado/.test(document.body.innerText));
  ok('Guardar la misma semana dos veces la actualiza, no la duplica', await p.evaluate(() => estado.resumenes.length === 1 && estado.resumenes[0].tipo === 'semana' && estado.resumenes[0].clave === Progreso.iso(Progreso.lunes(new Date()))));
  await p.click('[data-action=guardar-resumen][data-p=mes]'); await p.waitForFunction(() => estado.resumenes.length === 2);
  await p.evaluate(() => { location.hash = 'historial'; render(); });
  ok('El Historial muestra «Resumen de mis entrenamientos» con ambos', await p.evaluate(() => /Resumen de mis entrenamientos/i.test(document.querySelector('#resumenesGuardados').innerText) && document.querySelectorAll('#resumenesGuardados .resumen-guardado').length === 2));
  const idSem = await p.evaluate(() => estado.resumenes.find((x) => x.tipo === 'semana').id);
  await p.click(`#r-${idSem} .sesion-cab`);
  ok('Al abrirlo se ven los músculos y el cardio de esa semana', await p.evaluate((id) => { const t = document.querySelector('#r-' + id).innerText.replace(/\s+/g, ' '); return /PECHO.*5 54 32\.2/.test(t) && /TROTADORA/.test(t) && /35 min/.test(t); }, idSem));
  // El resumen guardado es una foto: no cambia si después se borra un entrenamiento
  await p.evaluate(() => { estado.historial = estado.historial.filter((s) => s.id !== 'b'); return guardar(); });
  await p.evaluate(() => { location.hash = 'historial'; render(); });
  ok('El resumen guardado no cambia aunque después se borre un entrenamiento', await p.evaluate((id) => estado.resumenes.find((x) => x.id === id).grupos[0].series === 5, idSem));
  await p.click(`#r-${idSem} [data-action=borrar-resumen]`); await p.click('#mSi'); await p.waitForFunction(() => estado.resumenes.length === 1);
  ok('Se puede eliminar un resumen sin tocar los entrenamientos', await p.evaluate(() => estado.historial.length === 2));
  await p.evaluate(() => colaGuardado); await p.reload(); await p.waitForSelector('#vista > *'); await p.waitForFunction(() => typeof estado !== 'undefined' && estado !== null);
  ok('Los resúmenes guardados persisten al reabrir', await p.evaluate(() => estado.resumenes.length === 1 && estado.resumenes[0].tipo === 'mes'));

  // Sin entrenamientos en el periodo no se guarda nada
  await p.evaluate(() => { const v = new Date(); v.setDate(v.getDate() - 70); estado.historial.forEach((s) => { s.fecha = Progreso.iso(v); }); return guardar(); });
  await inicio(); await p.click('[data-action=guardar-resumen][data-p=semana]');
  await p.waitForFunction(() => /Aún no tienes entrenamientos esta semana/.test(document.body.innerText));
  ok('Una semana sin entrenamientos no se guarda', await p.evaluate(() => estado.resumenes.length === 1));
  ok('En celular el resumen no desborda la pantalla', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

  // Guardado automático al terminar la semana o el mes (si no lo guardaste)
  const auto = await p.evaluate(() => {
    const D = (t) => new Date(t + 'T12:00:00'), ses = (id, fecha) => ({ id, fecha, archivo: 'x', registros: [{ rutina: 'TORSO', ej: estado.rutinas[0].ejercicios[1], series: 3, reps: '10,10,10', pesos: '20' }] });
    const res = {}, vista = () => estado.resumenes.map((x) => x.tipo + ':' + x.clave + ':' + x.entrenamientos + (x.auto ? ':auto' : '')).sort().join(' ');
    estado.resumenes = []; estado.autoResumen = {};
    estado.historial = [ses('m1', '2026-03-03'), ses('m2', '2026-03-10'), ses('m3', '2026-03-25')];
    Resumen.autoGuardar(D('2026-04-08')); res.primera = vista();
    estado.historial.push(ses('a1', '2026-04-14'));
    Resumen.autoGuardar(D('2026-04-22')); res.semanas = vista();
    res.repetir = Resumen.autoGuardar(D('2026-04-23')) || vista() !== res.semanas;
    estado.resumenes = estado.resumenes.filter((x) => x.tipo !== 'mes'); Resumen.autoGuardar(D('2026-04-24')); res.borrado = vista();
    estado.historial.push(ses('a2', '2026-04-20'));
    estado.resumenes.push(Resumen.limpio({ ...Resumen.calcular('semana', D('2026-04-21')), id: 'manual1', creado: '2026-04-21' }));
    estado.historial.push(ses('a3', '2026-04-25'));
    Resumen.autoGuardar(D('2026-04-28')); const m = estado.resumenes.find((x) => x.id === 'manual1'); res.manual = m && m.entrenamientos + ':' + m.auto;
    res.nManual = estado.resumenes.filter((x) => x.tipo === 'semana' && x.clave === '2026-04-20').length;
    Resumen.autoGuardar(D('2026-05-02')); res.abril = (estado.resumenes.find((x) => x.tipo === 'mes' && x.clave === '2026-04') || {}).entrenamientos;
    return res;
  });
  ok('Al empezar el mes guarda solo el mes que terminó (con entrenamientos)', auto.primera === 'mes:2026-03:3:auto', auto.primera);
  ok('Si la app estuvo cerrada, guarda cada semana pasada que tuvo entrenamientos', auto.semanas === 'mes:2026-03:3:auto semana:2026-04-13:1:auto', auto.semanas);
  ok('Revisar de nuevo no duplica nada', !auto.repetir);
  ok('Un resumen automático que eliminas no se vuelve a crear', auto.borrado === 'semana:2026-04-13:1:auto', auto.borrado);
  ok('Lo que guardaste a mitad de semana se completa al cerrarla, sin duplicarlo', auto.manual === '2:false' && auto.nManual === 1, auto.manual + ' / ' + auto.nManual);
  ok('El mes siguiente también se guarda solo', auto.abril === 3, auto.abril);
  await p.evaluate(() => { location.hash = 'historial'; render(); });
  ok('El Historial indica qué resúmenes se guardaron automáticamente', await p.evaluate(() => /guardado automáticamente/.test(document.querySelector('#resumenesGuardados').innerText)));
  ok('La ayuda del inicio avisa que se guarda solo', await p.evaluate(() => { location.hash = 'inicio'; render(); return /se guarda solo al terminar/.test(document.querySelector('#resumenInicio').innerText); }));

  // Nombres con código no se ejecutan
  await p.evaluate(() => { estado.rutinas[0].ejercicios[0].grupo = '<img src=x onerror=window.__xss=1>'; estado.periodoResumen = 'todo'; return guardar(); });
  await inicio(); await p.waitForTimeout(200);
  ok('Un nombre de músculo con código se muestra como texto', await p.evaluate(() => !window.__xss && !document.querySelector('#resumenInicio img')));
  ok('Sin errores de JavaScript', !errores.length, errores.join(' | '));
  await b.close();
  console.log(r.join('\n'));
  return r.filter((x) => x.startsWith('FALLA')).length;
};
